// No herdr import: tests run this file under plain Node.
// Agent: { id, name, icon, labels, limits, problem }, `labels` being the limits to expect,
// `problem` null, "loading" or "unreadable". Without limits or a problem there is nothing to show of it.

import { levelOf, gone, hasReset, usedUp, railLimit } from "./limits.js";
import { left, ago, limitHover } from "./words.js";

export const STALE_AFTER = 600_000;
export const RAIL_BELOW = 160;
// Below this the time left takes the room the bar needs.
export const LEFT_FROM = 200;
const NONE = "–";

const UNREADABLE = "The usage data could not be read.";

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

const blankRow = (label) => ({ label, fill: 0, tick: null, pct: NONE, left: NONE, level: null, stale: false, since: null, hover: null });

// The file keeps the share from before a reset. Soon after, 0% is right; days later the limit may be in use again.
function rowOf(agent, limit, now) {
  const stale = now - limit.at > STALE_AFTER;
  const row = { ...blankRow(limit.label), stale, since: ago(now - limit.at), hover: limitHover(agent.name, limit, now, stale) };
  if (hasReset(limit, now)) return stale ? row : { ...row, pct: "0%", level: levelOf(0) };
  return {
    ...row,
    fill: limit.used / 100,
    tick: tickAt(limit, now),
    pct: `${limit.used}%`,
    left: limit.resetAt === null ? NONE : left(limit.resetAt - now),
    level: levelOf(limit.used),
  };
}

function railLine(row, stamp) {
  const parts = [`${row.label}: ${row.pct}`];
  if (row.left !== NONE) parts.push(`resets in ${row.left}`);
  if (row.stale && row.since !== stamp) parts.push(`updated ${row.since}`);
  return parts.join(", ");
}

function railOf(agent, rows, message, stamp) {
  const label = railLimit(agent.limits)?.label ?? rows[0]?.label ?? null;
  const shown = rows.find((row) => row.label === label);
  const lines = agent.limits.length > 0 ? [`${agent.name}, ${stamp}`, ...rows.map((row) => railLine(row, stamp))] : [agent.name, message ?? "Loading"];
  return {
    pct: shown?.pct ?? NONE,
    label,
    level: shown?.level ?? null,
    stale: shown?.stale ?? false,
    dot: rows.some((row) => row !== shown && row.level === "critical"),
    hover: lines.join("\n"),
  };
}

const refreshedAt = (agent) => Math.max(...agent.limits.map((limit) => limit.at));

function presentAgent(agent, now) {
  const rows = agent.problem === "loading" ? agent.labels.map(blankRow) : agent.limits.map((limit) => rowOf(agent, limit, now));
  const message = agent.problem === "unreadable" ? UNREADABLE : null;
  const full = usedUp(agent.limits, now);
  return {
    id: agent.id,
    name: agent.name,
    icon: agent.icon,
    status: full ? `${full.label} used up` : null,
    message,
    rows,
    rail: railOf(agent, rows, message, ago(now - refreshedAt(agent))),
  };
}

// One refresh time stands for all agents, so it is that of the one least up to date. A limit older than
// its agent's newest is marked on its own row.
export function present(agents, now) {
  const times = agents.filter((agent) => agent.limits.length > 0).map(refreshedAt);
  const at = times.length > 0 ? Math.min(...times) : null;
  const loading = agents.some((agent) => agent.problem === "loading");
  return {
    stamp: at !== null ? ago(now - at) : loading ? "Loading" : null,
    stale: at !== null && now - at > STALE_AFTER,
    agents: agents.filter((agent) => agent.limits.length > 0 || agent.problem !== null).map((agent) => presentAgent(agent, now)),
  };
}

// 0 hides the block. Herdr keeps a mod of no height running, unlike one that starts out hidden.
export function blockHeight(view, rail) {
  if (view.agents.length === 0) return 0;
  const heights = view.agents.map((agent) =>
    (rail ? RAIL_AGENT_H : NAME_H + (agent.message === null ? agent.rows.length * ROW_H : MESSAGE_H)));
  const inner = heights.reduce((sum, h) => sum + h, 0) + (heights.length - 1) * (rail ? RAIL_GAP : AGENT_GAP);
  return rail ? RAIL_PAD + inner + RAIL_PAD : HEADER_H + inner + BOTTOM;
}

// The px the layout gives the block, or null when it gives none.
export function pxOf(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return Number.isFinite(node.size?.px) ? node.size.px : null;
  for (const child of node.children ?? []) {
    const px = pxOf(child, id);
    if (px !== null) return px;
  }
  return null;
}
