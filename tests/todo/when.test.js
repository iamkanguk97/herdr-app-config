import { test } from "node:test";
import assert from "node:assert/strict";
import {
  localNow, dayOf, partsOf, readWord, readField, readAt, atNote, sameAt, clock, rangeText, lengthText, dateText, dayText, dayName,
} from "../../mods/todo/when.js";

const DEC30 = dayOf(2026, 12, 30);
const h = (hours, minutes = 0) => hours * 60 + minutes;

test("a moment is this computer's day and minute of the day", () => {
  assert.deepEqual(localNow(new Date(2026, 11, 30, 14, 32, 59).getTime()), { day: DEC30, minute: h(14, 32) });
  assert.deepEqual(localNow(new Date(2026, 11, 31, 0, 0, 0).getTime()), { day: DEC30 + 1, minute: 0 });
});

test("days are counted, so the day after Dec 31 is Jan 1", () => {
  assert.equal(dayOf(2027, 1, 1), dayOf(2026, 12, 31) + 1);
  assert.deepEqual(partsOf(DEC30), { year: 2026, month: 12, date: 30, weekday: 3 });
  assert.deepEqual(partsOf(DEC30 + 2), { year: 2027, month: 1, date: 1, weekday: 5 });
});

test("@start-end is read on the 24-hour clock", () => {
  assert.deepEqual(readWord("@9-13"), { start: h(9), end: h(13) });
  assert.deepEqual(readWord("@9:30-11"), { start: h(9, 30), end: h(11) });
  assert.deepEqual(readWord("@14-15:30"), { start: h(14), end: h(15, 30) });
  assert.deepEqual(readWord("@09-9:05"), { start: h(9), end: h(9, 5) });
});

test("an end before the start is the next day, and an end at midnight is 24:00", () => {
  assert.deepEqual(readWord("@22-1:30"), { start: h(22), end: h(25, 30) });
  assert.deepEqual(readWord("@22-24"), { start: h(22), end: h(24) });
  assert.deepEqual(readWord("@22-0"), { start: h(22), end: h(24) });
  assert.deepEqual(readWord("@9-5"), { start: h(9), end: h(29) });
});

test("a word that is no time is not read as one", () => {
  const words = ["@john", "@9", "@9-", "@-9", "@25-3", "@9:7-10", "@9:60-10", "@24:30-3", "@9-9", "@0-24", "@0-0", "@24-3", "9-13", "@9-13,", "@9-13-15", "@123-4", "@"];
  for (const word of words) assert.equal(readWord(word), null, word);
});

test("a time field takes 9, 9:30, 930 and 1430", () => {
  for (const [text, minutes] of [["9", h(9)], ["9:30", h(9, 30)], ["930", h(9, 30)], ["0930", h(9, 30)], ["1430", h(14, 30)], [" 14 ", h(14)], ["0", 0], ["24", h(24)], ["24:00", h(24)]]) {
    assert.equal(readField(text), minutes, text);
  }
  for (const text of ["", "abc", "25", "24:10", "9:60", "9:3", "9-10", "12345"]) assert.equal(readField(text), null, text);
});

test("the note in a list file holds the start's date and both times", () => {
  const at = { day: dayOf(2026, 12, 31), start: h(22), end: h(25, 30) };
  assert.equal(atNote(at), "<!-- at: 2026-12-31 22:00-01:30 -->");
  assert.deepEqual(readAt("2026-12-31 22:00-01:30"), at);
  assert.equal(atNote({ day: DEC30, start: h(22), end: h(24) }), "<!-- at: 2026-12-30 22:00-24:00 -->");
  assert.deepEqual(readAt("2026-12-30 22:00-24:00"), { day: DEC30, start: h(22), end: h(24) });
  assert.deepEqual(readAt("2026-12-30 22:00-00:00"), { day: DEC30, start: h(22), end: h(24) });
});

test("a note of another form is no time", () => {
  const notes = [
    "", "tomorrow", "2026-12-30", "2026-12-30 9:00-10:00", "2026-12-30 09:00", "2026-02-30 09:00-10:00", "2026-13-01 09:00-10:00",
    "2026-12-30 24:00-01:00", "2026-12-30 09:00-09:00", "2026-12-30 00:00-24:00", "2026-12-30 09:60-10:00", "2026-12-30 09:00-25:00", "2026-12-30 09:00–10:00",
  ];
  for (const note of notes) assert.equal(readAt(note), null, note);
});

test("two times are the same when the day, the start and the end are", () => {
  const at = { day: DEC30, start: 60, end: 120 };
  assert.equal(sameAt(at, { ...at }), true);
  assert.equal(sameAt(at, { ...at, day: DEC30 + 1 }), false);
  assert.equal(sameAt(at, { ...at, end: 121 }), false);
  assert.equal(sameAt(at, null), false);
  assert.equal(sameAt(null, null), true);
});

test("times, ranges and lengths are written for a narrow row", () => {
  assert.deepEqual([0, h(9, 5), h(24), h(25, 30)].map(clock), ["00:00", "09:05", "24:00", "01:30"]);
  assert.equal(rangeText({ start: h(22), end: h(25, 30) }), "22:00–01:30");
  assert.equal(rangeText({ start: h(22), end: h(24) }), "22:00–24:00");
  assert.deepEqual([30, 60, 90, h(3, 30)].map(lengthText), ["30m", "1h", "1h 30m", "3h 30m"]);
});

test("days are written in English without Intl", () => {
  assert.equal(dateText(DEC30 - 1), "Dec 29");
  assert.equal(dayText(DEC30), "Wed, Dec 30");
  assert.equal(dayText(dayOf(2027, 1, 4)), "Mon, Jan 4");
  assert.deepEqual([DEC30, DEC30 + 1, DEC30 + 5, DEC30 - 1].map((day) => dayName(day, DEC30)), ["Today", "Tomorrow", "Mon, Jan 4", "Tue, Dec 29"]);
});
