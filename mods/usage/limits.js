// No herdr import: tests run this file under plain Node.
// Limit: { label, model, used, resetAt, period, at }, `model` being null for a limit on all use,
// `used` 0 to 100, `resetAt` ms or null, `period` ms, `at` when it was refreshed (ms).

const HIGH = 75;
const CRITICAL = 90;

export function levelOf(used) {
  if (used >= CRITICAL) return "critical";
  return used >= HIGH ? "high" : "calm";
}

export function hasReset(limit, now) {
  return limit.resetAt !== null && limit.resetAt <= now;
}

// The share of the period behind us, or null when it is not known.
export function gone(limit, now) {
  if (limit.resetAt === null || hasReset(limit, now)) return null;
  return Math.max(0, 1 - (limit.resetAt - now) / limit.period);
}

const first = (limits, order) => [...limits].sort(order)[0] ?? null;
const sharedFirst = (a, b) => (a.model !== null) - (b.model !== null);

export function usedUp(limits, now) {
  const full = limits.filter((limit) => limit.used >= 100 && !hasReset(limit, now));
  return first(full, (a, b) => sharedFirst(a, b) || b.period - a.period);
}

export function railLimit(limits) {
  return limits.find((limit) => limit.label === "5h") ?? first(limits, (a, b) => a.period - b.period || sharedFirst(a, b));
}
