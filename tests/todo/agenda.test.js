import { test } from "node:test";
import assert from "node:assert/strict";
import { stateOf, tailOf, timeOf, sectionsOf, groupsOf, stripOf, rangeOf, ticksOf, overlapText } from "../../mods/todo/agenda.js";
import { dayOf } from "../../mods/todo/when.js";

const TODAY = dayOf(2026, 12, 30);
const h = (hours, minutes = 0) => hours * 60 + minutes;
const at = (start, end, day = TODAY) => ({ day, start, end });
const row = (text, when = null, more = {}) => ({ text, at: when, key: "project:/r/app", path: "/lists/app.md", name: "app", ...more });
const now = (hours, minutes = 0, day = TODAY) => ({ day, minute: h(hours, minutes) });
const texts = (rows) => rows.map((r) => r.text);

const BOARD = () => [row("review", at(h(10), h(11))), row("panel", at(h(14), h(15, 30))), row("readme", at(h(16), h(17))), row("tidy", at(h(20), h(20, 30)))];
const NIGHT = at(h(22), h(25, 30));

test("a to-do is later before its start, now until its end, and late from its end on", () => {
  const when = at(h(14), h(15, 30));
  assert.deepEqual([now(13, 59), now(14), now(15, 29), now(15, 30)].map((n) => stateOf(when, n)), ["later", "now", "now", "late"]);
  assert.equal(stateOf(at(h(14), h(15), TODAY - 1), now(9)), "late");
  assert.equal(stateOf(at(h(8), h(9), TODAY + 1), now(23)), "later");
});

test("a to-do over midnight is still now the next morning, until its end", () => {
  assert.equal(stateOf(NIGHT, now(23)), "now");
  assert.equal(stateOf(NIGHT, now(0, 40, TODAY + 1)), "now");
  assert.equal(stateOf(NIGHT, now(1, 30, TODAY + 1)), "late");
});

test("the end of a row says the length, then the time left, then late", () => {
  const when = at(h(14), h(15, 30));
  assert.deepEqual([now(9), now(14), now(14, 32), now(16)].map((n) => tailOf(when, n)), ["1h 30m", "1h 30m left", "58m left", "late"]);
  assert.equal(tailOf(NIGHT, now(9)), "3h 30m");
  assert.equal(tailOf(NIGHT, now(0, 40, TODAY + 1)), "50m left");
});

test("a row shows both times, and only its date once it is late and its day is over", () => {
  assert.equal(timeOf(at(h(10), h(11)), now(14)), "10:00–11:00");
  assert.equal(timeOf(at(h(16), h(17), TODAY - 1), now(9)), "Dec 29");
  assert.equal(timeOf(NIGHT, now(0, 40, TODAY + 1)), "22:00–01:30");
  assert.equal(timeOf(NIGHT, now(2, 0, TODAY + 1)), "Dec 30");
});

test("Today holds what starts today or began before, Upcoming the later days, Anytime what has no time", () => {
  const rows = [row("untimed"), row("next week", at(h(9, 30), h(10), TODAY + 5)), row("today", at(h(10), h(11))), row("tomorrow", at(h(15), h(16), TODAY + 1)), row("left over", at(h(16), h(17), TODAY - 1)), row("untimed too")];
  const { today, upcoming, anytime } = sectionsOf(rows, now(9));
  assert.deepEqual(texts(today), ["left over", "today"]);
  assert.deepEqual(upcoming.map(({ day, rows: r }) => [day, texts(r)]), [[TODAY + 1, ["tomorrow"]], [TODAY + 5, ["next week"]]]);
  assert.deepEqual(texts(anytime), ["untimed", "untimed too"]);
  assert.deepEqual(sectionsOf([], now(9)), { today: [], upcoming: [], anytime: [] });
});

test("rows go by start, then by end, then in the order they came", () => {
  const rows = [row("long", at(h(14), h(16))), row("second", at(h(14), h(15))), row("third", at(h(14), h(15))), row("early", at(h(9), h(18)))];
  assert.deepEqual(texts(sectionsOf(rows, now(8)).today), ["early", "second", "third", "long"]);
  const later = rows.map((r) => ({ ...r, at: { ...r.at, day: TODAY + 1 } }));
  assert.deepEqual(texts(sectionsOf(later, now(8)).upcoming[0].rows), ["early", "second", "third", "long"]);
});

test("after midnight what is left from older days comes first, then the one still running, then today's", () => {
  const rows = [row("today's", at(h(10), h(11), TODAY + 1)), row("running", NIGHT), row("three days old", at(h(23), h(23, 30), TODAY - 2))];
  assert.deepEqual(texts(sectionsOf(rows, now(0, 40, TODAY + 1)).today), ["three days old", "running", "today's"]);
});

test("rows with no time are grouped by project in the order they came", () => {
  const rows = [row("a"), row("b", null, { key: "project:/r/api", path: "/lists/api.md", name: "api" }), row("c"), row("d", null, { key: null, path: "/lists/notes.md", name: "notes" })];
  assert.deepEqual(groupsOf(rows).map((g) => [g.key, g.name, texts(g.rows)]), [
    ["project:/r/app", "app", ["a", "c"]], ["project:/r/api", "api", ["b"]], [null, "notes", ["d"]],
  ]);
});

test("the strip shows 8 to 21 with a tick every three hours and a block for each to-do", () => {
  assert.deepEqual(stripOf(BOARD(), now(14, 32)), {
    from: h(8), to: h(21), ticks: [9, 12, 15, 18, 21].map((n) => h(n)),
    blocks: [
      { from: h(10), to: h(11), kind: "late" }, { from: h(14), to: h(15, 30), kind: "now" },
      { from: h(16), to: h(17), kind: "later" }, { from: h(20), to: h(20, 30), kind: "later" },
    ],
    now: h(14, 32), planned: h(4), overlaps: [],
  });
});

test("the strip widens by whole hours for a to-do outside it, and never past the day", () => {
  assert.deepEqual(rangeOf([{ from: h(6, 30), to: h(7) }]), { from: h(6), to: h(21) });
  assert.deepEqual(rangeOf([{ from: h(20), to: h(21, 15) }]), { from: h(8), to: h(22) });
  assert.deepEqual(rangeOf([{ from: h(23), to: h(24) }]), { from: h(8), to: h(24) });
  assert.deepEqual(rangeOf([]), { from: h(8), to: h(21) });
});

test("the strip widens for the time now, so its mark always shows", () => {
  assert.deepEqual(rangeOf([], h(22, 10)), { from: h(8), to: h(23) });
  assert.deepEqual(rangeOf([], h(23, 59)), { from: h(8), to: h(24) });
  assert.deepEqual(rangeOf([], h(5, 10)), { from: h(5), to: h(21) });
  assert.deepEqual(rangeOf([], h(21)), { from: h(8), to: h(21) });
});

test("a widened strip still has a tick every three hours", () => {
  assert.deepEqual(ticksOf({ from: 0, to: h(21) }).map((m) => m / 60), [0, 3, 6, 9, 12, 15, 18, 21]);
  assert.deepEqual(ticksOf({ from: h(8), to: h(24) }).map((m) => m / 60), [9, 12, 15, 18, 21, 24]);
  assert.deepEqual(ticksOf({ from: h(7), to: h(22) }).map((m) => m / 60), [9, 12, 15, 18, 21]);
});

test("a to-do over midnight is drawn and counted on each day by the part inside it", () => {
  const first = stripOf([row("night", NIGHT)], now(21, 30));
  assert.deepEqual([first.to, first.blocks, first.planned], [h(24), [{ from: h(22), to: h(24), kind: "later" }], h(2)]);
  const second = stripOf([row("night", NIGHT)], now(0, 40, TODAY + 1));
  assert.deepEqual([second.from, second.to, second.blocks, second.planned], [0, h(21), [{ from: 0, to: h(1, 30), kind: "now" }], h(1, 30)]);
  assert.deepEqual(stripOf([row("night", NIGHT)], now(9, 0, TODAY + 1)).blocks, [{ from: 0, to: h(1, 30), kind: "late" }]);
});

test("there is no strip when no to-do falls in today", () => {
  assert.equal(stripOf([], now(9)), null);
  assert.equal(stripOf([row("untimed"), row("old", at(h(9), h(10), TODAY - 1)), row("next", at(h(9), h(10), TODAY + 1)), row("until midnight", at(h(22), h(24), TODAY - 1))], now(9)), null);
});

test("an overlapped stretch is one block, told once and planned once", () => {
  const strip = stripOf([row("a", at(h(14), h(15))), row("b", at(h(14), h(15))), row("c", at(h(14), h(15, 30)))], now(11, 20));
  assert.deepEqual(strip.blocks, [{ from: h(14), to: h(15), kind: "overlap" }, { from: h(15), to: h(15, 30), kind: "later" }]);
  assert.equal(strip.planned, h(1, 30));
  assert.equal(overlapText(strip.overlaps), "3 to-dos overlap 14:00–15:00");
});

test("to-dos that overlap one after another are one stretch, and those that only touch are none", () => {
  const chain = stripOf([row("a", at(h(14), h(16))), row("b", at(h(15), h(18))), row("c", at(h(16), h(17)))], now(9));
  assert.deepEqual(chain.overlaps, [{ from: h(15), to: h(17), count: 3 }]);
  const touching = stripOf([row("a", at(h(16), h(17))), row("b", at(h(17), h(18)))], now(9));
  assert.deepEqual(touching.blocks, [{ from: h(16), to: h(17), kind: "later" }, { from: h(17), to: h(18), kind: "later" }]);
  assert.equal(overlapText(touching.overlaps), null);
});

test("two pairs that meet at one minute are two stretches", () => {
  const strip = stripOf([row("a", at(h(14), h(15))), row("b", at(h(14), h(15))), row("c", at(h(15), h(16))), row("d", at(h(15), h(16)))], now(9));
  assert.deepEqual(strip.overlaps, [{ from: h(14), to: h(15), count: 2 }, { from: h(15), to: h(16), count: 2 }]);
  assert.equal(overlapText(strip.overlaps), "Overlaps at 14:00–15:00 and 1 more");
});

test("a longer to-do is drawn on both sides of the one it holds", () => {
  const strip = stripOf([row("long", at(h(9), h(12))), row("short", at(h(10), h(11)))], now(9, 30));
  assert.deepEqual(strip.blocks, [{ from: h(9), to: h(10), kind: "now" }, { from: h(10), to: h(11), kind: "overlap" }, { from: h(11), to: h(12), kind: "now" }]);
});
