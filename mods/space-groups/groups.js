// No herdr import: tests run this file under plain Node.
// Every change returns the same array when it changes nothing, so the caller writes shared state only then.
// A group is deleted only by ungroup (its editor): one left with no space stays, drawn as an empty group.

import { listed } from "./git.js";

export const GROUP_COLORS = ["red", "green", "yellow", "blue", "magenta", "cyan"];
export const NEW_GROUP_NAME = "Group";

export function groupColorLabel(color) {
  return color.charAt(0).toUpperCase() + color.slice(1);
}

export function groupThemeKey(color) {
  return `ansi${GROUP_COLORS.indexOf(color) + 1}`;
}

export function readGroups(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const item of value) {
    if (!item || typeof item.id !== "string" || item.id === "" || out.some((x) => x.id === item.id)) continue;
    const place = readPlace(item.place);
    out.push({
      id: item.id,
      name: typeof item.name === "string" ? item.name : NEW_GROUP_NAME,
      color: GROUP_COLORS.includes(item.color) ? item.color : "blue",
      spaces: Array.isArray(item.spaces) ? [...new Set(item.spaces.filter((s) => typeof s === "string"))] : [],
      ...(place ? { place } : {}),
    });
  }
  return out;
}

// A group with no space has nothing in Herdr's order to say where it is, so it may store a place:
// the spaces it was put between. See seatEmpty.
function readPlace(value) {
  const before = typeof value?.before === "string" ? value.before : null;
  const after = typeof value?.after === "string" ? value.after : null;
  return before === null && after === null ? null : { before, after };
}

export function pickGroupColor(groups) {
  const uses = GROUP_COLORS.map((c) => groups.filter((x) => x.color === c).length);
  return GROUP_COLORS[uses.indexOf(Math.min(...uses))];
}

export function nextGroupId(groups, now) {
  const base = `g${now.toString(36)}`;
  let id = base;
  for (let n = 2; groups.some((x) => x.id === id); n++) id = `${base}-${n}`;
  return id;
}

export function createGroup(groups, id) {
  if (groups.some((x) => x.id === id)) return groups;
  return [...groups, { id, name: NEW_GROUP_NAME, color: pickGroupColor(groups), spaces: [] }];
}

export function addToGroup(groups, spaceId, groupId) {
  const target = groups.find((x) => x.id === groupId);
  if (!target) return groups;
  if (target.spaces.includes(spaceId) && groups.every((x) => x === target || !x.spaces.includes(spaceId))) return groups;
  return groups.map((x) => {
    if (x.id === groupId) return x.spaces.includes(spaceId) ? x : { ...x, spaces: [...x.spaces, spaceId] };
    return x.spaces.includes(spaceId) ? { ...x, spaces: x.spaces.filter((s) => s !== spaceId) } : x;
  });
}

export function removeFromGroup(groups, spaceId) {
  if (!groups.some((x) => x.spaces.includes(spaceId))) return groups;
  return groups.map((x) => (x.spaces.includes(spaceId) ? { ...x, spaces: x.spaces.filter((s) => s !== spaceId) } : x));
}

function change(groups, id, patch) {
  const i = groups.findIndex((x) => x.id === id);
  if (i < 0 || Object.entries(patch).every(([k, v]) => groups[i][k] === v)) return groups;
  return groups.map((x, j) => (j === i ? { ...x, ...patch } : x));
}

export function renameGroup(groups, id, name) {
  const trimmed = typeof name === "string" ? name.trim() : "";
  return trimmed === "" ? groups : change(groups, id, { name: trimmed });
}

export function setGroupColor(groups, id, color) {
  return GROUP_COLORS.includes(color) ? change(groups, id, { color }) : groups;
}

export function ungroup(groups, id) {
  return groups.some((x) => x.id === id) ? groups.filter((x) => x.id !== id) : groups;
}

// seats: { id, before, after } of every seated group, in the order they are drawn. Two groups can share
// a seat, and there the stored order is the drawn order, so the placed groups trade their slots to match.
export function placeGroups(groups, seats) {
  const known = seats.filter((s) => groups.some((x) => x.id === s.id));
  const slots = groups.map((x, i) => (known.some((s) => s.id === x.id) ? i : -1)).filter((i) => i >= 0);
  const out = [...groups];
  known.forEach((s, k) => {
    const x = groups.find((y) => y.id === s.id);
    const same = x.place?.before === s.before && x.place?.after === s.after;
    out[slots[k]] = same ? x : { ...x, place: { before: s.before, after: s.after } };
  });
  return out.every((x, i) => x === groups[i]) ? groups : out;
}

export function unplace(groups, ids) {
  if (!groups.some((x) => x.place && ids.includes(x.id))) return groups;
  return groups.map((x) => {
    if (!x.place || !ids.includes(x.id)) return x;
    const { place: _place, ...rest } = x;
    return rest;
  });
}

export function pruneGroups(groups, spaces, machines) {
  if (!listed(spaces, machines)) return groups;
  const live = new Set(spaces.map((s) => s.id));
  const seen = new Set();
  let changed = false;
  const out = groups.map((x) => {
    const keep = x.spaces.filter((s) => live.has(s) && !seen.has(s));
    keep.forEach((s) => seen.add(s));
    if (keep.length === x.spaces.length) return x;
    changed = true;
    return { ...x, spaces: keep };
  });
  return changed ? out : groups;
}
