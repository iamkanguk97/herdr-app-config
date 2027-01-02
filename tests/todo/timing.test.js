import { test } from "node:test";
import assert from "node:assert/strict";
import {
  firstFree, setStart, setEnd, stepStart, stepEnd, setLength, setDay, dragTo, clashOf, barOf, monthOf, weeksOf, shiftMonth, monthText,
} from "../../mods/todo/timing.js";
import { dayOf, partsOf } from "../../mods/todo/when.js";

const TODAY = dayOf(2026, 12, 30);
const h = (hours, minutes = 0) => hours * 60 + minutes;
const at = (start, end, day = TODAY) => ({ day, start, end });
const row = (text, when) => ({ text, at: when });
const now = (hours, minutes = 0) => ({ day: TODAY, minute: h(hours, minutes) });
const BOARD = [row("PR 리뷰 답하기", at(h(10), h(11))), row("할 일 패널 디자인", at(h(14), h(15, 30))), row("README 다듬기", at(h(16), h(17))), row("내일 할 일 정리", at(h(20), h(20, 30)))];

test("the first time offered is the first free hour from the next full hour on", () => {
  assert.deepEqual(firstFree(BOARD, now(14, 32)), at(h(17), h(18)));
  assert.deepEqual(firstFree([], now(14, 32)), at(h(15), h(16)));
  assert.deepEqual(firstFree([], now(15)), at(h(16), h(17)));
  assert.deepEqual(firstFree([row("untimed", null), row("tomorrow", at(h(15), h(16), TODAY + 1))], now(14, 32)), at(h(15), h(16)));
});

test("a free hour begins on a quarter", () => {
  assert.deepEqual(firstFree([row("odd", at(h(15), h(16, 20)))], now(14, 32)), at(h(16, 30), h(17, 30)));
});

test("with no free hour left the next full hour is offered, and after 23:00 tomorrow's first", () => {
  assert.deepEqual(firstFree([row("all evening", at(h(18), h(25)))], now(18, 5)), at(h(19), h(20)));
  assert.deepEqual(firstFree([], now(22, 59)), at(h(23), h(24)));
  assert.deepEqual(firstFree([], now(23, 10)), at(0, h(1), TODAY + 1));
});

test("a typed start keeps the length, over midnight too", () => {
  assert.deepEqual(setStart(at(h(17), h(18, 30)), "9:30"), { at: at(h(9, 30), h(11)) });
  assert.deepEqual(setStart(at(h(17), h(19)), "2330"), { at: at(h(23, 30), h(25, 30)) });
});

test("a typed end changes the length, and one before the start is the next day", () => {
  assert.deepEqual(setEnd(at(h(17), h(18)), "19"), { at: at(h(17), h(19)) });
  assert.deepEqual(setEnd(at(h(22), h(23)), "1:30"), { at: at(h(22), h(25, 30)) });
  assert.deepEqual(setEnd(at(h(22), h(23)), "24"), { at: at(h(22), h(24)) });
  assert.deepEqual(setEnd(at(h(22), h(23)), "0"), { at: at(h(22), h(24)) });
});

test("a field that holds no time says what to type", () => {
  for (const text of ["", "25", "24", "noon"]) assert.deepEqual(setStart(at(h(17), h(18)), text), { error: "Start: type a time like 9:30 or 14" }, text);
  for (const text of ["", "25", "noon"]) assert.deepEqual(setEnd(at(h(17), h(18)), text), { error: "End: type a time like 15:30" }, text);
  assert.deepEqual(setEnd(at(h(17), h(18)), "17:00"), { error: "Start and end are the same" });
  assert.deepEqual(setEnd(at(0, h(1)), "0"), { error: "Start and end are the same" });
  assert.deepEqual(setEnd(at(0, h(1)), "24"), { error: "A to-do must be shorter than a day" });
});

test("steps of the start keep the length and stay in the day", () => {
  assert.deepEqual(stepStart(at(h(17), h(18)), 15), at(h(17, 15), h(18, 15)));
  assert.deepEqual(stepStart(at(h(0, 10), h(1)), -15), at(0, h(0, 50)));
  assert.deepEqual(stepStart(at(h(23, 45), h(25)), 15), at(h(23, 45), h(25)));
});

test("steps of the end stop at 15 minutes and at 23h 45m", () => {
  assert.deepEqual(stepEnd(at(h(17), h(18)), 15), at(h(17), h(18, 15)));
  assert.deepEqual(stepEnd(at(h(17), h(17, 15)), -15), at(h(17), h(17, 15)));
  assert.deepEqual(stepEnd(at(h(17), h(17, 5)), -15), at(h(17), h(17, 5)));
  assert.deepEqual(stepEnd(at(h(17), h(40, 45)), 15), at(h(17), h(40, 45)));
  assert.deepEqual(stepEnd(at(h(23), h(24)), 15), at(h(23), h(24, 15)));
});

test("a length moves the end, and a day moves the to-do", () => {
  assert.deepEqual(setLength(at(h(23), h(24)), 90), at(h(23), h(24, 30)));
  assert.deepEqual(setDay(at(h(9), h(10)), TODAY + 1), at(h(9), h(10), TODAY + 1));
});

test("a handle moves one end by quarters, inside the day and at least 15 minutes from the other", () => {
  const when = at(h(17), h(18));
  assert.deepEqual(dragTo(when, "start", h(16, 8)), at(h(16, 15), h(18)));
  assert.deepEqual(dragTo(when, "start", h(19)), at(h(17, 45), h(18)));
  assert.deepEqual(dragTo(when, "start", -40), at(0, h(18)));
  assert.deepEqual(dragTo(when, "end", h(18, 52)), at(h(17), h(18, 45)));
  assert.deepEqual(dragTo(when, "end", h(12)), at(h(17), h(17, 15)));
  assert.deepEqual(dragTo(when, "end", h(26)), at(h(17), h(24)));
});

test("a handle of a to-do over midnight keeps it shorter than a day", () => {
  const night = at(h(22), h(33));
  assert.deepEqual(dragTo(night, "start", h(5)), at(h(9, 15), h(33)));
  assert.deepEqual(dragTo(night, "start", h(24)), at(h(23, 45), h(33)));
  assert.deepEqual(dragTo(night, "end", h(23)), at(h(22), h(23)));
});

test("an overlap names the one to-do, or counts them", () => {
  assert.equal(clashOf(at(h(17), h(18)), BOARD), null);
  assert.deepEqual(clashOf(at(h(16, 30), h(18)), BOARD), { text: "Overlaps README 다듬기 16:00–17:00", areas: [{ from: h(16, 30), to: h(17) }] });
  assert.deepEqual(clashOf(at(h(15), h(16, 30)), BOARD), { text: "Overlaps 2 to-dos", areas: [{ from: h(15), to: h(15, 30) }, { from: h(16), to: h(16, 30) }] });
  assert.equal(clashOf(at(h(16), h(17), TODAY + 1), BOARD), null);
});

test("an overlap after midnight is told, with nothing to draw on the start's day", () => {
  assert.deepEqual(clashOf(at(h(22), h(25, 30)), [row("early", at(h(1), h(2), TODAY + 1))]), { text: "Overlaps early 01:00–02:00", areas: [] });
});

test("the bar holds the to-do and the day's others, as wide as they need", () => {
  assert.deepEqual(barOf(at(h(22), h(25, 30)), [...BOARD, row("untimed", null), row("tomorrow", at(h(6), h(7), TODAY + 1))]), {
    from: h(8), to: h(24), ticks: [9, 12, 15, 18, 21, 24].map((n) => h(n)), own: { from: h(22), to: h(24) },
    others: [{ from: h(10), to: h(11) }, { from: h(14), to: h(15, 30) }, { from: h(16), to: h(17) }, { from: h(20), to: h(20, 30) }],
  });
  assert.equal(barOf(at(h(9), h(10)), [row("dawn", at(h(6), h(7)))]).from, h(6));
});

test("a month is weeks of seven days from Sunday", () => {
  assert.deepEqual(monthOf(TODAY), { year: 2026, month: 12 });
  const january = weeksOf({ year: 2027, month: 1 });
  assert.deepEqual([january.length, january[0][0], january.at(-1)[6]], [6, dayOf(2026, 12, 27), dayOf(2027, 2, 6)]);
  const february = weeksOf({ year: 2027, month: 2 });
  assert.deepEqual([february.length, february[0][0], february.at(-1)[6]], [5, dayOf(2027, 1, 31), dayOf(2027, 3, 6)]);
  for (const week of [...january, ...february]) assert.deepEqual([week.length, partsOf(week[0]).weekday], [7, 0]);
});

test("months turn over the year", () => {
  assert.deepEqual(shiftMonth({ year: 2026, month: 12 }, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth({ year: 2027, month: 1 }, -1), { year: 2026, month: 12 });
  assert.equal(monthText({ year: 2027, month: 1 }), "Jan 2027");
});

test("the two handles pulled to both ends of the day stop short of a whole day", () => {
  assert.deepEqual(dragTo(at(0, h(18)), "end", h(24)), at(0, h(23, 45)));
  assert.deepEqual(dragTo(at(h(1), h(24)), "start", 0), at(h(0, 15), h(24)));
});

test("a handle with no quarter to go to stays where it is", () => {
  const long = at(h(23, 58), h(47, 47));
  assert.deepEqual(dragTo(long, "start", h(12)), long);
  assert.deepEqual(dragTo(at(h(23, 50), h(23, 55)), "end", h(20)), at(h(23, 50), h(23, 55)));
});

test("whatever the controls do, a to-do starts inside its day and is shorter than one", () => {
  const good = ({ start, end }) => start >= 0 && start < 1440 && end > start && end - start < 1440;
  for (let start = 0; start < 1440; start += 37) {
    for (let length = 1; length < 1440; length += 53) {
      const when = at(start, start + length);
      const next = [
        ...[-15, 15].flatMap((by) => [stepStart(when, by), stepEnd(when, by)]),
        ...[30, 60, 90, 120].map((minutes) => setLength(when, minutes)),
        ...[-90, 0, 700, 1433, 1440, 1600].flatMap((minute) => [dragTo(when, "start", minute), dragTo(when, "end", minute)]),
        ...["0", "9:30", "2359", "24"].flatMap((text) => [setStart(when, text).at, setEnd(when, text).at]).filter(Boolean),
      ];
      for (const result of next) assert.equal(good(result), true, JSON.stringify([when, result]));
    }
  }
});
