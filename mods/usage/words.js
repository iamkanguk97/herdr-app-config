// No herdr import: tests run this file under plain Node.

import { gone, hasReset } from "./limits.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const count = (ms, unit) => Math.floor(ms / unit);
const pair = (big, small) => (small.startsWith("0") ? big : `${big} ${small}`);

export function left(ms) {
  if (ms >= DAY) return pair(`${count(ms, DAY)}d`, `${count(ms % DAY, HOUR)}h`);
  if (ms >= HOUR) return pair(`${count(ms, HOUR)}h`, `${count(ms % HOUR, MINUTE)}m`);
  return ms >= MINUTE ? `${count(ms, MINUTE)}m` : "<1m";
}

export function ago(ms) {
  if (ms >= DAY) return `${count(ms, DAY)}d ago`;
  if (ms >= HOUR) return `${count(ms, HOUR)}h ago`;
  return ms >= MINUTE ? `${count(ms, MINUTE)}m ago` : "Just now";
}

function clock(at, now) {
  const date = new Date(at);
  const time = [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, "0")).join(":");
  return date.toDateString() === new Date(now).toDateString() ? time : `${DAYS[date.getDay()]} ${time}`;
}

const periodName = (period) => (period === WEEK ? "the week" : `the ${period / HOUR} hours`);

export function limitHover(agentName, limit, now, stale = false) {
  const lines = [`${agentName} · ${limit.model === null ? limit.label : `Week (${limit.model})`}`];
  const share = gone(limit, now);
  if (hasReset(limit, now)) lines.push(`Reset ${ago(now - limit.resetAt).toLowerCase()}, waiting for new values`);
  else if (share === null) lines.push(`${limit.used}% used`);
  else {
    lines.push(
      `${limit.used}% used, ${Math.round(share * 100)}% of ${periodName(limit.period)} gone`,
      `Resets ${clock(limit.resetAt, now)}, in ${left(limit.resetAt - now)}`,
    );
  }
  if (stale) lines.push(`Updated ${ago(now - limit.at)}`);
  return lines.join("\n");
}
