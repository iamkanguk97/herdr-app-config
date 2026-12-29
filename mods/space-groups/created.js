// No herdr import: tests run this file under plain Node.
// Herdr does not say when a space was made, only when a terminal was, so the space's oldest terminal tells.
// The time is kept, since that terminal can close: { [spaceId]: ms }.

export const CREATED_KEY = "spaces.created";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const UNITS = [
  { ms: 7 * DAY, from: 14 * DAY, short: "w", word: "week" },
  { ms: DAY, from: DAY, short: "d", word: "day" },
  { ms: HOUR, from: HOUR, short: "h", word: "hour" },
  { ms: MINUTE, from: 0, short: "m", word: "minute" },
];

const isTime = (value) => Number.isFinite(value) && value > 0;

export function readCreated(text) {
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([, at]) => isTime(at)));
  } catch {
    return {};
  }
}

export function lacksRecord(created, spaces) {
  return spaces.some((s) => !Object.hasOwn(created, s.id));
}

function oldestIn(space, panes, terminals) {
  const tabs = new Set((space.tabs ?? []).map((tab) => tab.id));
  const here = new Set(panes.filter((p) => p.terminal && tabs.has(p.tab)).map((p) => p.terminal));
  const times = terminals.filter((x) => here.has(x.address)).map((x) => x.created_ms).filter(isTime);
  return times.length > 0 ? Math.min(...times) : null;
}

// complete: every machine has listed its spaces, so a space that is missing is closed.
export function noteCreated({ created, spaces, panes, terminals, complete }) {
  const live = new Set(spaces.map((s) => s.id));
  const kept = Object.entries(created).filter(([id]) => !complete || live.has(id));
  const found = spaces.filter((s) => !Object.hasOwn(created, s.id))
    .map((s) => [s.id, oldestIn(s, panes, terminals)])
    .filter(([, at]) => at !== null);
  if (found.length === 0 && kept.length === Object.keys(created).length) return created;
  return Object.fromEntries([...kept, ...found]);
}

// The clock of another computer can be ahead of this one.
function split(ms) {
  const past = Math.max(0, ms);
  const unit = UNITS.find((u) => past >= u.from);
  return { unit, count: Math.floor(past / unit.ms) };
}

export function age(ms) {
  const { unit, count } = split(ms);
  return count === 0 ? "<1m" : `${count}${unit.short}`;
}

export function ageWords(ms) {
  const { unit, count } = split(ms);
  return count === 0 ? "Created just now" : `Created ${count} ${unit.word}${count === 1 ? "" : "s"} ago`;
}

// When the first of the ages will read differently, or null.
export function nextAgeChange(times, now) {
  if (times.length === 0) return null;
  return Math.min(...times.map((at) => {
    const { unit, count } = split(now - at);
    return at + (count + 1) * unit.ms;
  }));
}
