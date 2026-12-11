import { test } from "node:test";
import assert from "node:assert/strict";
import { SEASONS, seasonFor } from "../mods/seasons/season.js";

// Local-time dates: the app reads the machine's clock, and so do these tests.
const day = (year, month, date, hour = 12) => new Date(year, month - 1, date, hour);

test("SEASONS lists the four seasons in calendar order from spring", () => {
  assert.deepEqual(SEASONS, ["spring", "summer", "autumn", "winter"]);
});

test("auto maps every month to its Korean season", () => {
  const expected = {
    1: "winter", 2: "winter", 3: "spring", 4: "spring", 5: "spring", 6: "summer",
    7: "summer", 8: "summer", 9: "autumn", 10: "autumn", 11: "autumn", 12: "winter",
  };
  for (const [month, season] of Object.entries(expected)) {
    assert.equal(seasonFor("auto", day(2026, Number(month), 15)), season, `month ${month}`);
  }
});

test("auto changes season exactly at the first minute of the month", () => {
  const edges = [
    [day(2026, 2, 28, 23), "winter", day(2026, 3, 1, 0), "spring"],
    [day(2028, 2, 29, 23), "winter", day(2028, 3, 1, 0), "spring"],
    [day(2026, 5, 31, 23), "spring", day(2026, 6, 1, 0), "summer"],
    [day(2026, 8, 31, 23), "summer", day(2026, 9, 1, 0), "autumn"],
    [day(2026, 11, 30, 23), "autumn", day(2026, 12, 1, 0), "winter"],
    [day(2026, 12, 31, 23), "winter", day(2027, 1, 1, 0), "winter"],
  ];
  for (const [before, was, after, is] of edges) {
    before.setMinutes(59, 59, 999);
    assert.equal(seasonFor("auto", before), was, before.toString());
    assert.equal(seasonFor("auto", after), is, after.toString());
  }
});

test("a chosen season wins over the date", () => {
  const december = day(2026, 12, 11);
  for (const season of SEASONS) {
    assert.equal(seasonFor(season, december), season);
  }
  assert.equal(seasonFor("winter", day(2026, 7, 1)), "winter");
});

test("an unknown or missing choice falls back to auto", () => {
  const july = day(2026, 7, 1);
  for (const choice of [undefined, null, "", "Spring", "monsoon", true, 3]) {
    assert.equal(seasonFor(choice, july), "summer", String(choice));
  }
});

test("the date defaults to now", () => {
  const now = seasonFor("auto");
  assert.ok(SEASONS.includes(now), `got ${now}`);
  assert.equal(now, seasonFor("auto", new Date()));
});
