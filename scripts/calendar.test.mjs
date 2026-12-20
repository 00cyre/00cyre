import test from "node:test";
import assert from "node:assert/strict";
import {parseCalendar, updateStreakUrl} from "./calendar.mjs";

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

test("counts all days for the stats card, even when supplied out of order", () => {
  for (const [first, count] of [["2025-12-21", 365], ["2023-12-30", 366]]) {
    const days = parseCalendar(fixture(first, count));
    assert.equal(days.length, count);
    assert.equal(days[0].date, first);
    assert.equal(days[8].count, 1345);
    assert.equal(days.filter(d => d.count === 1345).length, 40);
  }
});

test("incomplete or duplicated dates never overwrite the profile", () => {
  assert.throws(() => parseCalendar(fixture().replace('for="day-2"', 'for="missing"')));
  assert.throws(() => parseCalendar(fixture().replace("2025-12-22", "2025-12-21")));
  assert.throws(() => parseCalendar(fixture("2025-01-01", 364)));
});

test("refresh preserves the three cards and other text without generating a second grid", () => {
  const original = [
    '<img src="assets/stats.svg" />',
    '<img src="assets/langs.svg" />',
    '<img src="https://streak-stats.demolab.com?user=00cyre&v=2026-12-19" />',
    'Other profile text',
  ].join("\n");
  const next = updateStreakUrl(original, "2026-12-20", 7254);
  assert.equal(next, original.replace("2026-12-19", "2026-12-20-7254"));
  assert.equal(updateStreakUrl(next, "2026-12-20", 7254), next);
  assert.equal(updateStreakUrl(next, "2026-12-20", 7255), next.replace("7254", "7255"));
  assert.equal(updateStreakUrl("Just text", "2026-12-20", 7254), "Just text");
});
