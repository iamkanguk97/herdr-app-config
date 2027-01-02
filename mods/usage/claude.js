// No herdr import: tests run this file under plain Node.
// The values belong to Claude Code and ccstatusline, so only this file knows their shapes and any of them can be missing.

const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;

const LIMITS = [
  { label: "5h", model: null, period: 5 * HOUR },
  { label: "Week", model: null, period: WEEK },
  { label: "Fable", model: "Fable", period: WEEK },
];

export const CLAUDE = { id: "claude", name: "Claude Code", icon: "icons/claude.svg", labels: LIMITS.map((limit) => limit.label) };

const fromSeconds = (value) => (Number.isFinite(value) ? value * 1000 : null);
const fromText = (value) => (typeof value === "string" ? Date.parse(value) : null);
const passed = (limit) => [limit?.used_percentage, fromSeconds(limit?.resets_at)];

// `values`: a limit's label -> [share used, reset time], as far as the file has them. `read`: how many files, newest first.
const KINDS = [
  {
    // What Claude Code passes to its status line command, kept by statusline.sh: a file per session.
    // The newest may lack a limit that another has.
    read: 5,
    name: /\/\.cache\/herdr-app-config\/claude-[0-9A-Za-z_-]+\.json$/,
    values: ({ rate_limits: limits }) => ({ "5h": passed(limits?.five_hour), Week: passed(limits?.seven_day) }),
  },
  {
    // ccstatusline names its file after a hash of Claude Code's settings folder; its other files there hold no limits.
    read: 1,
    name: /\/\.cache\/ccstatusline\/usage-[0-9a-f]{16}\.json$/,
    values: (file) => ({
      "5h": [file.sessionUsage, fromText(file.sessionResetAt)],
      Week: [file.weeklyUsage, fromText(file.weeklyResetAt)],
      Fable: [file.fableUsage, fromText(file.fableResetAt)],
    }),
  },
];

// stdout: a line "<seconds> <path>" per file. Gives the files to read.
export function newest(stdout) {
  const files = stdout.split("\n").map((line) => line.match(/^(\d+) (.+)$/)).filter(Boolean)
    .map(([, seconds, path]) => ({ path, at: Number(seconds) * 1000 }));
  return KINDS.flatMap(({ name, read }) => files.filter((file) => name.test(file.path)).sort((a, b) => b.at - a.at).slice(0, read));
}

// Each limit takes the file's time as `at`. null: the text is not what belongs in such a file, as when it is
// read halfway through a write.
export function readLimits({ path, at }, text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  if (!file || typeof file !== "object" || Array.isArray(file)) return null;
  const values = KINDS.find(({ name }) => name.test(path)).values(file);
  return LIMITS.filter(({ label }) => Number.isFinite(values[label]?.[0])).map((limit) => {
    const [used, resetAt] = values[limit.label];
    return { ...limit, used: Math.floor(Math.min(100, Math.max(0, used))), resetAt: Number.isFinite(resetAt) ? resetAt : null, at };
  });
}

// The newest of each limit, in the order they are shown.
export function merge(limits) {
  const newestFirst = [...limits].sort((a, b) => b.at - a.at);
  return LIMITS.map(({ label }) => newestFirst.find((limit) => limit.label === label)).filter(Boolean);
}
