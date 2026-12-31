// No herdr import: tests run this file under plain Node.
// What the time controls do to a to-do's time. `at` is as when.js describes it.

import { DAY, MONTHS, dayOf, partsOf, readField, spanOf, rangeText } from "./when.js";
import { startOf, endOf, partOn, rangeOf, ticksOf } from "./agenda.js";

const HOUR = 60;
export const STEP = 15;
const LAST_START = DAY - STEP;
const LONGEST = DAY - STEP;

const between = (value, low, high) => Math.max(low, Math.min(value, high));

export function firstFree(rows, now) {
  const next = (Math.floor(now.minute / HOUR) + 1) * HOUR;
  if (next >= DAY) return { day: now.day + 1, start: 0, end: HOUR };
  const taken = rows.flatMap((row) => (row.at && partOn(row.at, now.day)) || []);
  let start = next;
  for (;;) {
    const hit = taken.find((part) => part.from < start + HOUR && part.to > start);
    if (!hit) break;
    start = Math.ceil(hit.to / STEP) * STEP;
  }
  if (start + HOUR > DAY) start = next;
  return { day: now.day, start, end: start + HOUR };
}

export function setStart(at, text) {
  const start = readField(text);
  if (start === null || start >= DAY) return { error: "Start: type a time like 9:30 or 14" };
  return { at: { ...at, start, end: start + at.end - at.start } };
}

export function setEnd(at, text) {
  const end = readField(text);
  if (end === null) return { error: "End: type a time like 15:30" };
  if (end === at.start) return { error: "Start and end are the same" };
  const span = spanOf(at.start, end);
  return span ? { at: { ...at, ...span } } : { error: "A to-do must be shorter than a day" };
}

export function stepStart(at, by) {
  const start = between(at.start + by, 0, Math.max(at.start, LAST_START));
  return { ...at, start, end: start + at.end - at.start };
}

export function stepEnd(at, by) {
  return { ...at, end: between(at.end + by, Math.min(at.end, at.start + STEP), Math.max(at.end, at.start + LONGEST)) };
}

export function setLength(at, minutes) {
  return { ...at, end: at.start + minutes };
}

export function setDay(at, day) {
  return { ...at, day };
}

// A handle stays where it is when the other end leaves it no room.
export function dragTo(at, which, minute) {
  const [low, high] = which === "start"
    ? [Math.max(0, at.end - LONGEST), Math.min(at.end, DAY) - STEP]
    : [at.start + STEP, Math.min(at.start + LONGEST, DAY)];
  return low > high ? at : { ...at, [which]: between(Math.round(minute / STEP) * STEP, low, high) };
}

export function clashOf(at, others) {
  const hits = others.filter((row) => row.at && startOf(row.at) < endOf(at) && endOf(row.at) > startOf(at));
  if (hits.length === 0) return null;
  const own = partOn(at, at.day);
  return {
    text: hits.length === 1 ? `Overlaps ${hits[0].text} ${rangeText(hits[0].at)}` : `Overlaps ${hits.length} to-dos`,
    areas: hits.flatMap((row) => {
      const part = partOn(row.at, at.day);
      const from = part && Math.max(part.from, own.from);
      const to = part && Math.min(part.to, own.to);
      return part && from < to ? [{ from, to }] : [];
    }),
  };
}

export function barOf(at, others) {
  const own = partOn(at, at.day);
  const parts = others.flatMap((row) => (row.at && partOn(row.at, at.day)) || []);
  const range = rangeOf([own, ...parts]);
  return { ...range, ticks: ticksOf(range), own, others: parts };
}

export function monthOf(day) {
  const { year, month } = partsOf(day);
  return { year, month };
}

export function shiftMonth({ year, month }, by) {
  return monthOf(dayOf(year, month + by, 1));
}

export function weeksOf({ year, month }) {
  const first = dayOf(year, month, 1);
  const last = dayOf(year, month + 1, 0);
  const weeks = [];
  for (let day = first - partsOf(first).weekday; day <= last; day += 7) weeks.push(Array.from({ length: 7 }, (_, i) => day + i));
  return weeks;
}

export function monthText({ year, month }) {
  return `${MONTHS[month - 1]} ${year}`;
}
