// No herdr import: tests run this file under plain Node.
// Every change returns the same array when it changes nothing, so the caller writes shared state only then.

import { listed } from "./git.js";

const RESTING = ["idle", "done"];
const CALLING = ["blocked", "done"];

export function readAside(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id) => typeof id === "string" && id !== ""))];
}

export function setAside(aside, ids, on) {
  if (ids.every((id) => aside.includes(id) === on)) return aside;
  return on ? [...new Set([...aside, ...ids])] : aside.filter((id) => !ids.includes(id));
}

export function pruneAside(aside, spaces, machines) {
  if (!listed(spaces, machines)) return aside;
  const live = new Set(spaces.map((s) => s.id));
  return aside.every((id) => live.has(id)) ? aside : aside.filter((id) => live.has(id));
}

export function agentStatuses(agents) {
  return Object.fromEntries(agents.map((a) => [a.pane, a.status]));
}

// before: agentStatuses() of the last look, null at the first. An answer (blocked to working) is not new
// work, and an agent first seen at work may have been at it all along.
export function resumed(before, agents) {
  if (!before) return [];
  const given = agents.filter((a) => a.status === "working" && RESTING.includes(before[a.pane]));
  return [...new Set(given.map((a) => a.space))];
}

export function fadesIcon(status) {
  return !CALLING.includes(status);
}
