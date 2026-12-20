// Render only daily activity bands. Never log private repository names or API responses.
import { mkdir, writeFile } from "node:fs/promises";

const token = process.env.STATS_TOKEN || process.env.GH_TOKEN;
if (!token) throw new Error("Set STATS_TOKEN (or GH_TOKEN)");

const theme = { bg: "#1a1b27", title: "#70a5fd", text: "#38bdae", icon: "#bf91f3", track: "#2a2e42" };
const font = "'Segoe UI', Ubuntu, 'Helvetica Neue', sans-serif";

async function api(url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { authorization: `bearer ${token}`, "content-type": "application/json", "user-agent": "profile-stats", ...init.headers },
  });
  const json = await res.json().catch(() => ({}));
  // Only the status is reported: response bodies can name private repos or orgs.
  if (!res.ok || json.errors) throw new Error(`GitHub API request failed (HTTP ${res.status})`);
  return json;
}

const gql = async (query, variables) =>
  (await api("https://api.github.com/graphql", { method: "POST", body: JSON.stringify({ query, variables }) })).data;

function card(width, height, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none">
<style>
  .title { font: 600 18px ${font}; fill: ${theme.title}; }
  .label { font: 600 14px ${font}; fill: ${theme.text}; }
  .value { font: 700 14px ${font}; fill: ${theme.text}; }
  .small { font: 400 11px ${font}; fill: ${theme.text}; }
  .big { font: 800 24px ${font}; fill: ${theme.title}; }
  .row { opacity: 0; animation: fade .5s ease-in-out forwards; }
  @keyframes fade { to { opacity: 1; } }
</style>
<rect width="${width}" height="${height}" rx="16" fill="${theme.bg}"/>
${body}
</svg>
`;
}

// Absolute bands keep quiet days visible even when one day has hundreds of commits.
const bands = [0, 1, 3, 6, 11, 21, 50, 100];
const colors = ["#282d42", "#49487e", "#8764ce", "#587ffd", "#28b7ee", "#2ed8b2", "#a9e85d", "#ffcf57"];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function calendarCard(weeks) {
  const step = 15, top = 82, left = 57, width = left + weeks.length * step + 21;
  const days = weeks.flatMap(w => w.contributionDays);
  if (!days.length || days.some(d => !Number.isInteger(d.contributionCount) || d.contributionCount < 0))
    throw new Error("Missing contribution counts");
  const stamp = d => new Date(d.date).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
  const label = (x, y, text, anchor = "start") =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${font}" font-size="12" fill="#b9c5e8">${text}</text>`;
  const square = (x, y, level) =>
    `<rect x="${x}" y="${y}" width="12" height="12" rx="3" fill="${colors[level]}"/>`;
  const parts = [
    `<text class="title" x="22" y="33">Contribution activity</text>`,
    label(width - 24, 32, stamp(days[0]) + " – " + stamp(days.at(-1)), "end"),
    `<path d="M22 48 H${width - 22}" stroke="#32374e"/>`,
  ];
  for (const [index, week] of weeks.entries()) {
    const x = left + index * step;
    for (const day of week.contributionDays) {
      const date = new Date(day.date);
      if (date.getUTCDate() === 1) parts.push(label(x, top - 10, months[date.getUTCMonth()]));
      parts.push(square(x, top + day.weekday * step, bands.findLastIndex(n => day.contributionCount >= n)));
    }
  }
  for (const [row, name] of [[1, "Mon"], [3, "Wed"], [5, "Fri"]])
    parts.push(label(20, top + row * step + 10, name));
  parts.push(label(22, 216, "Contributions per day"));
  const legend = ["0", "1–2", "3–5", "6–10", "11–20", "21–49", "50–99", "100+"];
  legend.forEach((text, i) => {
    const x = width - 580 + i * 70;
    parts.push(square(x, 205, i), label(x + 18, 216, text));
  });
  return card(width, 236, parts.join("\n"));
}

const { viewer } = await gql(`{
  viewer {
    login
    contributionsCollection {
      contributionCalendar { weeks { contributionDays { date weekday contributionCount } } }
    }
  }
}`);
if (viewer.login !== '00cyre') throw new Error('Unexpected profile account');
const svg = calendarCard(viewer.contributionsCollection.contributionCalendar.weeks);
await mkdir(new URL("../assets/", import.meta.url), { recursive: true });
await writeFile(new URL("../assets/calendar.svg", import.meta.url), svg);
