import { readFile, writeFile } from "node:fs/promises";

const readme = new URL("../README.md", import.meta.url);

// The public calendar includes contributions that can be absent from a token's
// GraphQL result. Only read public aggregate counts, without sending credentials.
export function parseCalendar(html) {
  const tips = new Map();
  for (const [, id, count] of html.matchAll(/<tool-tip\b[^>]*\bfor="([^"]+)"[^>]*>\s*(No|[\d,]+) contributions? on /g)) {
    tips.set(id, count === "No" ? 0 : Number(count.replaceAll(",", "")));
  }
  const days = [];
  for (const [tag, date] of html.matchAll(/<td\b[^>]*\bdata-date="(\d{4}-\d{2}-\d{2})"[^>]*>/g)) {
    const id = tag.match(/\bid="([^"]+)"/)?.[1];
    const count = tips.get(id);
    const time = new Date(date);
    if (!Number.isSafeInteger(count) || time.toISOString().slice(0, 10) !== date)
      throw new Error("Missing calendar date or contribution count");
    days.push({date, count, time});
  }
  days.sort((a, b) => a.time - b.time);
  if (days.length < 365 || days.length > 366 || days.some((d, i) => i && d.time - days[i-1].time !== 86400000))
    throw new Error("Expected one continuous year of GitHub contributions");
  return days;
}

// Only refresh the streak image URL. The native GitHub chart lives outside the README.
export function updateStreakUrl(source, date, total) {
  return source.replace(
    /(src="https:\/\/streak-stats\.demolab\.com\?[^"]*?&v=)\d{4}-\d{2}-\d{2}(?:-\d+)?"/,
    (_, prefix) => prefix + date + "-" + total + '"',
  );
}

export async function refreshCalendar() {
  const response = await fetch("https://github.com/users/00cyre/contributions", {
    headers: {"user-agent": "00cyre-profile-stats", accept: "text/html"},
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Calendar request failed (HTTP ${response.status})`);
  const days = parseCalendar(await response.text());
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const source = await readFile(readme, "utf8");
  const updated = updateStreakUrl(source, days.at(-1).date, total);
  if (updated !== source) await writeFile(readme, updated);
  return total;
}
