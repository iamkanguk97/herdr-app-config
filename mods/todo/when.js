// No herdr import: tests run this file under plain Node.
// A day is a whole number, the days since 1970-01-01. A to-do's time is { day, start, end }: the day it starts and
// two minutes of that day, where an end past 1440 is on the next day.

export const DAY = 1440;

const DAY_MS = 86400000;
// The mod's runtime has no Intl.
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const WORD = /^@(\d{1,2})(?::(\d{2}))?-(\d{1,2})(?::(\d{2}))?$/;
const FIELD = /^(\d{1,2})(?::?(\d{2}))?$/;
const NOTE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})-(\d{2}):(\d{2})$/;

const two = (n) => String(n).padStart(2, "0");

export function dayOf(year, month, date) {
  return Date.UTC(year, month - 1, date) / DAY_MS;
}

export function partsOf(day) {
  const at = new Date(day * DAY_MS);
  return { year: at.getUTCFullYear(), month: at.getUTCMonth() + 1, date: at.getUTCDate(), weekday: at.getUTCDay() };
}

export function localNow(ms) {
  const at = new Date(ms);
  return { day: dayOf(at.getFullYear(), at.getMonth() + 1, at.getDate()), minute: at.getHours() * 60 + at.getMinutes() };
}

function minutesOf(hours, minutes = "0") {
  const h = Number(hours);
  const m = Number(minutes);
  return m > 59 || h > 24 || (h === 24 && m > 0) ? null : h * 60 + m;
}

// null for a start at 24:00, for equal ends and for a whole day.
export function spanOf(start, end) {
  if (start === null || end === null || start >= DAY) return null;
  const until = end > start ? end : end + DAY;
  return until - start >= DAY ? null : { start, end: until };
}

export function readWord(word) {
  const m = WORD.exec(word);
  return m && spanOf(minutesOf(m[1], m[2]), minutesOf(m[3], m[4]));
}

export function readField(text) {
  const m = FIELD.exec(String(text).trim());
  return m && minutesOf(m[1], m[2]);
}

export function readAt(note) {
  const m = NOTE.exec(note);
  if (!m) return null;
  const [year, month, date] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const day = dayOf(year, month, date);
  const real = partsOf(day);
  const span = spanOf(minutesOf(m[4], m[5]), minutesOf(m[6], m[7]));
  return span && real.month === month && real.date === date ? { day, ...span } : null;
}

export function clock(minutes) {
  const at = minutes > DAY ? minutes - DAY : minutes;
  return `${two(Math.floor(at / 60))}:${two(at % 60)}`;
}

export function atNote({ day, start, end }) {
  const { year, month, date } = partsOf(day);
  return `<!-- at: ${String(year).padStart(4, "0")}-${two(month)}-${two(date)} ${clock(start)}-${clock(end)} -->`;
}

export function sameAt(a, b) {
  if (!a || !b) return !a && !b;
  return a.day === b.day && a.start === b.start && a.end === b.end;
}

export function rangeText({ start, end }) {
  return `${clock(start)}–${clock(end)}`;
}

export function lengthText(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [...(h > 0 ? [`${h}h`] : []), ...(m > 0 || h === 0 ? [`${m}m`] : [])].join(" ");
}

export function dateText(day) {
  const { month, date } = partsOf(day);
  return `${MONTHS[month - 1]} ${date}`;
}

export function dayText(day) {
  return `${WEEKDAYS[partsOf(day).weekday]}, ${dateText(day)}`;
}

export function dayName(day, today) {
  return day === today ? "Today" : day === today + 1 ? "Tomorrow" : dayText(day);
}
