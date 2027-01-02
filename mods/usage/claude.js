// No herdr import: tests run this file under plain Node.
// The file belongs to ccstatusline, so only this file knows its shape and any of it can be missing.

const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;

const LIMITS = [
  { label: "5h", model: null, period: 5 * HOUR, used: "sessionUsage", resetAt: "sessionResetAt" },
  { label: "Week", model: null, period: WEEK, used: "weeklyUsage", resetAt: "weeklyResetAt" },
  { label: "Fable", model: "Fable", period: WEEK, used: "fableUsage", resetAt: "fableResetAt" },
];

export const CLAUDE = { id: "claude", name: "Claude Code", icon: "icons/claude.svg", labels: LIMITS.map((limit) => limit.label) };

// ccstatusline names the file after a hash of Claude Code's settings folder; its other files there hold no limits.
const ACCOUNT_FILE = /^(\d+) (.*\/usage-[0-9a-f]{16}\.json)$/;

// stdout: a line "<seconds> <path>" per file.
export function newest(stdout) {
  const files = stdout.split("\n").map((line) => line.match(ACCOUNT_FILE)).filter(Boolean)
    .map(([, seconds, path]) => ({ path, at: Number(seconds) * 1000 }));
  return files.reduce((best, file) => (best === null || file.at > best.at ? file : best), null);
}

function timeOf(value) {
  const at = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isNaN(at) ? null : at;
}

// null: the text is not what ccstatusline writes, as when it is read halfway through a write.
export function readLimits(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  if (!file || typeof file !== "object" || Array.isArray(file)) return null;
  return LIMITS.filter((limit) => Number.isFinite(file[limit.used])).map(({ label, model, period, used, resetAt }) => ({
    label,
    model,
    used: Math.floor(Math.min(100, Math.max(0, file[used]))),
    resetAt: timeOf(file[resetAt]),
    period,
  }));
}
