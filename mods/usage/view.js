// No herdr import: tests run this file under plain Node.
// Agent: { id, name, icon, labels, at, limits, problem }, `labels` being the limits to expect,
// `at` when the values were refreshed (ms or null), `problem` null, "loading", "missing" or "unreadable".

import { levelOf, gone, hasReset, usedUp, railLimit } from "./limits.js";
import { left, ago, limitHover } from "./words.js";

export const STALE_AFTER = 600_000;
export const RAIL_BELOW = 160;
// Below this the time left takes the room the bar needs.
export const LEFT_FROM = 200;
const NONE = "–";

const MESSAGES = {
  missing: "No usage data yet. It comes from ccstatusline.",
  unreadable: "The usage data could not be read.",
};
const NO_LIMITS = "No plan limits to show for this account.";

export const HEADER_H = 30;
export const NAME_H = 24;
export const ROW_H = 20;
export const MESSAGE_H = 60;
export const BOTTOM = 8;
export const AGENT_GAP = 6;
export const RAIL_PAD = 10;
export const RAIL_AGENT_H = 52;
export const RAIL_GAP = 12;

// Event sizes are window px; these widths are in layout px, which zoom scales.
const layoutWidth = (width, zoom) => (width === null ? Number.POSITIVE_INFINITY : width / (Number(zoom) || 1));

export function isRail(width, zoom) {
  return layoutWidth(width, zoom) < RAIL_BELOW;
}

export function showsLeft(width, zoom) {
  return layoutWidth(width, zoom) >= LEFT_FROM;
}

// In whole percents, so the block is redrawn only when the tick moves visibly.
function tickAt(limit, now) {
  const share = gone(limit, now);
  return share === null ? null : Math.round(share * 100) / 100;
}

const blankRow = (label) => ({ label, fill: 0, tick: null, pct: NONE, left: NONE, level: null, hover: null });

// The file keeps the share from before a reset. Soon after, 0% is right; days later the limit may be in use again.
function rowOf(agent, limit, now, stale) {
  const hover = limitHover(agent.name, limit, now);
  if (hasReset(limit, now)) {
    return stale ? { ...blankRow(limit.label), hover } : { ...blankRow(limit.label), pct: "0%", level: levelOf(0), hover };
  }
  return {
    label: limit.label,
    fill: limit.used / 100,
    tick: tickAt(limit, now),
    pct: `${limit.used}%`,
    left: limit.resetAt === null ? NONE : left(limit.resetAt - now),
    level: levelOf(limit.used),
    hover,
  };
}

function railOf(agent, rows, message, stamp) {
  const label = railLimit(agent.limits)?.label ?? rows[0]?.label ?? null;
  const shown = rows.find((row) => row.label === label);
  const lines = agent.limits.length > 0
    ? [`${agent.name}, ${stamp}`, ...rows.map((row) => `${row.label}: ${row.pct}${row.left === NONE ? "" : `, resets in ${row.left}`}`)]
    : [agent.name, message ?? stamp];
  return {
    pct: shown?.pct ?? NONE,
    label,
    level: shown?.level ?? null,
    dot: rows.some((row) => row !== shown && row.level === "critical"),
    hover: lines.join("\n"),
  };
}

function presentAgent(agent, now) {
  const loading = agent.problem === "loading";
  const stale = agent.limits.length > 0 && now - agent.at > STALE_AFTER;
  const rows = loading ? agent.labels.map(blankRow) : agent.limits.map((limit) => rowOf(agent, limit, now, stale));
  const message = rows.length > 0 ? null : MESSAGES[agent.problem] ?? NO_LIMITS;
  const full = usedUp(agent.limits, now);
  const stamp = loading ? "Loading" : ago(now - agent.at);
  return {
    id: agent.id,
    name: agent.name,
    icon: agent.icon,
    stale,
    status: full ? `${full.label} used up` : null,
    message,
    rows,
    rail: railOf(agent, rows, message, stamp),
  };
}

// One refresh time stands for all agents, so it is the oldest.
export function present(agents, now) {
  const shown = agents.map((agent) => presentAgent(agent, now));
  const times = agents.filter((agent) => agent.limits.length > 0).map((agent) => agent.at);
  const loading = agents.some((agent) => agent.problem === "loading");
  return {
    stamp: times.length > 0 ? ago(now - Math.min(...times)) : loading ? "Loading" : null,
    stale: shown.some((agent) => agent.stale),
    agents: shown,
  };
}

export function blockHeight(view, rail) {
  const heights = view.agents.map((agent) =>
    (rail ? RAIL_AGENT_H : NAME_H + (agent.message === null ? agent.rows.length * ROW_H : MESSAGE_H)));
  const inner = heights.reduce((sum, h) => sum + h, 0) + (heights.length - 1) * (rail ? RAIL_GAP : AGENT_GAP);
  return rail ? RAIL_PAD + inner + RAIL_PAD : HEADER_H + inner + BOTTOM;
}

// The mod's own block in the layout, when the layout gives it a height to change.
export function ownBlock(node, mod) {
  if (!node || typeof node !== "object") return null;
  if (node.content?.mod === mod && typeof node.id === "string" && Number.isFinite(node.size?.px)) return node;
  for (const child of node.children ?? []) {
    const found = ownBlock(child, mod);
    if (found) return found;
  }
  return null;
}
