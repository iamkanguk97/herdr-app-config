// No herdr import: tests run this file under plain Node.
// `now` is { day, minute } as localNow gives it, and `rows` are open to-dos as rowsOf gives them.

import { DAY, rangeText, lengthText, dateText } from "./when.js";

const FROM = 8 * 60;
const TO = 21 * 60;
const HOUR = 60;
const TICK = 3 * HOUR;

export const startOf = (at) => at.day * DAY + at.start;
export const endOf = (at) => at.day * DAY + at.end;
const minuteOf = (now) => now.day * DAY + now.minute;

export function stateOf(at, now) {
  return minuteOf(now) < startOf(at) ? "later" : minuteOf(now) < endOf(at) ? "now" : "late";
}

export function tailOf(at, now) {
  const state = stateOf(at, now);
  return state === "late" ? "late" : state === "now" ? `${lengthText(endOf(at) - minuteOf(now))} left` : lengthText(at.end - at.start);
}

export function timeOf(at, now) {
  return at.day < now.day && stateOf(at, now) === "late" ? dateText(at.day) : rangeText(at);
}

const byStart = (a, b) => startOf(a.at) - startOf(b.at) || endOf(a.at) - endOf(b.at);

export function sectionsOf(rows, now) {
  const timed = rows.filter((row) => row.at !== null).sort(byStart);
  const upcoming = [];
  for (const row of timed.filter((r) => r.at.day > now.day)) {
    if (upcoming.at(-1)?.day !== row.at.day) upcoming.push({ day: row.at.day, rows: [] });
    upcoming.at(-1).rows.push(row);
  }
  return { today: timed.filter((row) => row.at.day <= now.day), upcoming, anytime: rows.filter((row) => row.at === null) };
}

export function groupsOf(anytime) {
  const groups = new Map();
  for (const row of anytime) {
    const id = row.key ?? row.path;
    if (!groups.has(id)) groups.set(id, { key: row.key, name: row.name, rows: [] });
    groups.get(id).rows.push(row);
  }
  return [...groups.values()];
}

// The minutes of `day` that a to-do covers, or null.
export function partOn(at, day) {
  const from = Math.max(0, startOf(at) - day * DAY);
  const to = Math.min(DAY, endOf(at) - day * DAY);
  return from < to ? { from, to } : null;
}

export function rangeOf(parts, minute = null) {
  const starts = [...parts.map((part) => part.from), ...(minute === null ? [] : [minute])];
  const ends = [...parts.map((part) => part.to), ...(minute === null ? [] : [minute])];
  return {
    from: Math.min(FROM, ...starts.map((m) => Math.floor(m / HOUR) * HOUR)),
    to: Math.max(TO, ...ends.map((m) => Math.ceil(m / HOUR) * HOUR)),
  };
}

export function ticksOf({ from, to }) {
  const ticks = [];
  for (let m = Math.ceil(from / TICK) * TICK; m <= to; m += TICK) ticks.push(m);
  return ticks;
}

// Cuts the day at every start and end, then joins neighbors: the same single to-do, or overlaps that share one.
function blocksOf(parts) {
  const cuts = [...new Set(parts.flatMap((part) => [part.from, part.to]))].sort((a, b) => a - b);
  const blocks = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [from, to] = [cuts[i], cuts[i + 1]];
    const over = parts.filter((part) => part.from < to && part.to > from);
    if (over.length === 0) continue;
    const kind = over.length > 1 ? "overlap" : over[0].kind;
    const last = blocks.at(-1);
    if (last?.to === from && (last.over.length > 1) === (over.length > 1) && over.some((part) => last.over.includes(part))) {
      last.to = to;
      last.over = over;
      for (const part of over) last.all.add(part);
    } else blocks.push({ from, to, kind, over, all: new Set(over) });
  }
  return blocks;
}

export function stripOf(rows, now) {
  const parts = rows.flatMap((row) => {
    const part = row.at && partOn(row.at, now.day);
    return part ? [{ ...part, kind: stateOf(row.at, now) }] : [];
  });
  if (parts.length === 0) return null;
  const range = rangeOf(parts, now.minute);
  const blocks = blocksOf(parts);
  return {
    ...range,
    ticks: ticksOf(range),
    blocks: blocks.map(({ from, to, kind }) => ({ from, to, kind })),
    now: now.minute,
    planned: blocks.reduce((sum, { from, to }) => sum + to - from, 0),
    overlaps: blocks.filter((block) => block.kind === "overlap").map(({ from, to, all }) => ({ from, to, count: all.size })),
  };
}

export function overlapText(overlaps) {
  if (overlaps.length === 0) return null;
  const [{ from, to, count }] = overlaps;
  const range = rangeText({ start: from, end: to });
  return overlaps.length === 1 ? `${count} to-dos overlap ${range}` : `Overlaps at ${range} and ${overlaps.length - 1} more`;
}
