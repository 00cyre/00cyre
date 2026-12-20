import { mkdir, readFile, writeFile } from "node:fs/promises";

const profile = "https://github.com/00cyre";
const directory = new URL("../assets/days/", import.meta.url);
const readme = new URL("../README.md", import.meta.url);
// Fixed thresholds keep quiet days distinct even with a few very large peaks.
const bands = [0, 1, 3, 6, 11, 21, 50, 100];
const colors = ["#282d42", "#49487e", "#8764ce", "#587ffd", "#28b7ee", "#2ed8b2", "#a9e85d", "#ffcf57"];
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const formatter = new Intl.DateTimeFormat("en-US", {dateStyle: "long", timeZone: "UTC"});
const month = new Intl.DateTimeFormat("en-US", {month: "short", timeZone: "UTC"});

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

function svg(width, height, body, fit = "xMidYMid meet") {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" preserveAspectRatio="${fit}">${body}</svg>\n`;
}

function label(x, y, text, size = 13, anchor = "start") {
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="system-ui,sans-serif" font-size="${size}" font-weight="500" fill="#8091ab">${text}</text>`;
}

function tile(level, x = 1, y = 1, height = 17) {
  return `<rect x="${x}" y="${y}" width="13" height="${height}" rx="3" fill="${colors[level]}"/>`;
}

export function renderCalendar(days) {
  const offset = days[0].time.getUTCDay();
  const columns = Math.ceil((offset + days.length) / 7);
  const width = 45 + columns * 15;
  const assets = new Map();
  const span = (units) => (99 * units / width).toFixed(3) + "%";
  const picture = (name, width, alt = "") => `<img src="assets/days/${name}.svg" width="${width}" alt="${alt}" />`;
  const header = [];
  days.forEach(({time}, i) => {
    const col = Math.floor((offset + i) / 7);
    if (time.getUTCDate() === 1 && col <= columns - 2)
      header.push(label(45 + col * 15, 16, month.format(time)));
  });
  assets.set("months", svg(width, 21, header.join("")));
  assets.set("empty", svg(15, 19, ""));
  const key = [label(0, 20, "Contributions per day")];
  const ranges = bands.map((min, i) => {
    const last = bands[i+1] - 1;
    return i === bands.length - 1 ? min + "+" : last === min ? String(min) : min + "–" + last;
  });
  bands.forEach((_, i) => {
    assets.set(i, svg(15, 19, tile(i), "none"));
    const x = width - 645 + i * 81;
    key.push(tile(i, x, 9, 13), label(x + 19, 20, ranges[i]));
  });
  assets.set("legend", svg(width, 30, key.join("")));

  // Adjacent anchors must have no whitespace between them or the grid wraps.
  const rows = weekdays.map((weekday, row) => {
    assets.set(weekday, svg(45, 19, label(0, 14, weekday)));
    const cells = [picture(weekday, span(45), weekday)];
    for (let col = 0; col < columns; col++) {
      const day = days[col * 7 + row - offset];
      if (!day) {
        cells.push(picture("empty", span(15)));
        continue;
      }
      const {date, count, time} = day;
      const title = `${count.toLocaleString("en-US")} contribution${count === 1 ? "" : "s"} on ${formatter.format(time)}`;
      const url = `${profile}?tab=overview&amp;from=${date}&amp;to=${date}#contribution-activity:~:text=Contribution%20activity`;
      const level = bands.findLastIndex(min => count >= min);
      cells.push(`<a href="${url}" title="${title}">${picture(level, span(15), title)}</a>`);
    }
    return cells.join("");
  });
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const markup = [
    "### Daily contributions",
    "",
    '<p align="center">',
    [picture("months", "99%"), ...rows, picture("legend", "99%", "Contributions per day, from violet to gold · " + ranges.join(" · "))].join("<br>\n"),
    "</p>",
    "",
    '<p align="center"><sub>Hover for the count · Select a day to see its activity on GitHub</sub></p>',
  ].join("\n");
  return {assets, markup, total};
}

export async function refreshCalendar() {
  const response = await fetch("https://github.com/users/00cyre/contributions", {
    headers: {"user-agent": "00cyre-profile-stats", accept: "text/html"},
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Calendar request failed (HTTP ${response.status})`);
  const days = parseCalendar(await response.text());
  const {assets, markup, total} = renderCalendar(days);
  // Give the streak card a dated URL so GitHub's image cache refreshes each day.
  const source = (await readFile(readme, "utf8")).replace(
    /(src="https:\/\/streak-stats\.demolab\.com\?[^"]*?&v=)\d{4}-\d{2}-\d{2}"/,
    (_, prefix) => prefix + days.at(-1).date + '"',
  );
  const start = "<!-- calendar:start -->", end = "<!-- calendar:end -->";
  const before = source.indexOf(start), after = source.indexOf(end);
  if (before < 0 || after < before || before !== source.lastIndexOf(start) || after !== source.lastIndexOf(end))
    throw new Error("Expected a single calendar section in README.md");
  await mkdir(directory, {recursive: true});
  for (const [name, content] of assets) await writeFile(new URL(name + ".svg", directory), content);
  await writeFile(readme, source.slice(0, before + start.length) + "\n" + markup + "\n" + source.slice(after));
  return total;
}
