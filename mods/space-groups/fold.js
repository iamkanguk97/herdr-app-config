// No herdr import: tests run this file under plain Node.
// Folds are this window's own; machines are keyed by their name, null for this computer.

import { parentsOf } from "./git.js";
import { arrange, emptyGroups, locate } from "./order.js";

export const FOLD_KEYS = { groups: "groups.folded", machines: "machines.folded" };

export function readFolded(text) {
  try {
    const value = JSON.parse(text);
    return Array.isArray(value) ? value.filter((x) => x === null || typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function toggleFold(folded, key) {
  return folded.includes(key) ? folded.filter((x) => x !== key) : [...folded, key];
}

// An empty group has no fold, so the first space it gets is shown.
export function existingFolds({ folded, groups, spaces, machines, facts }) {
  const empty = emptyGroups(spaces, groups, parentsOf(spaces, facts), machines).map((x) => x.id);
  const kept = folded.filter((id) => groups.some((x) => x.id === id) && !empty.includes(id));
  return kept.length === folded.length ? folded : kept;
}

export function activeId(spaces) {
  return spaces.find((s) => s.active)?.id ?? null;
}

// previous: the active id seen at the last call (undefined before the first), so a fold the person
// made while the active space stays put is left alone.
export function followActive({ folded, previous, spaces, groups, facts }) {
  const id = activeId(spaces);
  if (previous === undefined || id === null || id === previous) return folded;
  const where = locate(arrange(spaces, groups, parentsOf(spaces, facts)), id);
  if (!where) return folded;
  const { block, entry: { group } } = where;
  // After a close Herdr picks the next space, not the person, so the group it is in stays as they left it.
  const closed = previous !== null && !spaces.some((s) => s.id === previous);
  const out = {
    groups: !closed && group !== null && folded.groups.includes(group) ? folded.groups.filter((x) => x !== group) : folded.groups,
    machines: folded.machines.includes(block.machine) ? folded.machines.filter((x) => x !== block.machine) : folded.machines,
  };
  return out.groups === folded.groups && out.machines === folded.machines ? folded : out;
}
