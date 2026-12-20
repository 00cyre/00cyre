import test from "node:test";
import assert from "node:assert/strict";
import {parseCalendar, renderCalendar} from "./calendar.mjs";

function fixture(first = "2025-12-21", length = 365) {
  const counts = [0, 1, 3, 6, 11, 21, 50, 100, 1345];
  const cells = [], labels = [];
  for (let i = 0; i < length; i++) {
    const date = new Date(Date.parse(first) + i * 86400000).toISOString().slice(0, 10);
    const count = counts[i % counts.length];
    cells.push(`<td id="day-${i}" data-date="${date}"></td>`);
    labels.push(`<tool-tip for="day-${i}">${count ? count.toLocaleString("en-US") : "No"} contribution${count === 1 ? "" : "s"} on ${date}.</tool-tip>`);
  }
  return cells.reverse().join("") + labels.join("");
}

test("dates map to their own counts and links, even when supplied out of order", () => {
  const days = parseCalendar(fixture());
  assert.equal(days[8].count, 1345);
  const {markup, total} = renderCalendar(days);
  assert.equal(total, days.reduce((sum, d) => sum + d.count, 0));
  const links = [...markup.matchAll(/from=([\d-]+)&amp;to=([\d-]+)[^"]*" title="([^"]+)"><img src="assets\/days\/(\d).svg"/g)];
  assert.equal(links.length, 365);
  assert.equal(new Set(links.map(m => m[1])).size, 365);
  assert.ok(links.every(m => m[1] === m[2]));
  assert.match(links[0][3], /^0 contributions on December 21, 2025$/);
  assert.match(markup, /title="1 contribution on December 22, 2025"/);
  for (let i = 0; i < 8; i++) assert.equal(links.find(m => m[1] === days[i].date)[4], String(i));
});

test("incomplete or duplicated dates never overwrite the profile", () => {
  assert.throws(() => parseCalendar(fixture().replace('for="day-2"', 'for="missing"')));
  assert.throws(() => parseCalendar(fixture().replace("2025-12-22", "2025-12-21")));
  assert.throws(() => parseCalendar(fixture("2025-01-01", 364)));
});

test("partial weeks and leap years preserve seven equally sized rows", () => {
  for (const [first, count, columns] of [["2025-02-11",365,53], ["2023-12-30",366,54]]) {
    const {markup} = renderCalendar(parseCalendar(fixture(first, count)));
    const rows = markup.split("\n").filter(line => line.includes('width="') && line.includes("?tab=overview"));
    assert.equal(rows.length, 7);
    for (const row of rows) assert.equal((row.match(/<img /g) || []).length, columns + 1);
    assert.equal((markup.match(/\?tab=overview/g) || []).length, count);
    assert.equal((markup.match(/empty.svg/g) || []).length, columns * 7 - count);
  }
});
