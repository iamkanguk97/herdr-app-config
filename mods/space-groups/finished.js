// No herdr import: tests run this file under plain Node.
// Herdr turns a "done" agent "idle" as soon as the person looks, so what they just saw finish is kept here.
// One record per agent, by its pane: { idle, since, at }. at: when they saw it, or null.

export const FINISHED_KEY = "agents.finished";

const MINUTE = 60_000;
export const PERIODS = { off: 0, "30m": 30 * MINUTE, "1h": 60 * MINUTE };

export function periodOf(options) {
  return PERIODS[options?.finished_mark] ?? PERIODS["1h"];
}

export function readFinished(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

// watching: this copy of the mod has seen the agents before, so a change happened just now. Otherwise it
// happened while the sidebar was hidden, and only Herdr's `since` says when.
function seenAt(old, agent, watching, now) {
  if (!watching) return agent.since;
  return old ? now : null;
}

// complete: every machine has listed its spaces, so an agent that is missing is gone.
export function noteAgents({ records, agents, watching, complete, now }) {
  const next = complete ? {} : { ...records };
  for (const a of agents) {
    const old = records[a.pane];
    const idle = a.status === "idle";
    next[a.pane] = old && old.idle === idle && old.since === a.since
      ? old
      : { idle, since: a.since, at: idle ? seenAt(old, a, watching, now) : null };
  }
  const panes = Object.keys(next);
  return panes.length === Object.keys(records).length && panes.every((pane) => next[pane] === records[pane]) ? records : next;
}

// until: when the first of the spaces stops being one, or null.
export function recentlyFinished({ records, agents, period, now }) {
  const recent = agents
    .map((a) => ({ space: a.space, at: records[a.pane]?.at ?? null }))
    .filter(({ at }) => at !== null && now < at + period);
  return {
    spaces: new Set(recent.map(({ space }) => space)),
    until: recent.length > 0 ? Math.min(...recent.map(({ at }) => at)) + period : null,
  };
}
