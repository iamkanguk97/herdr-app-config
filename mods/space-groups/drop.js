// No herdr import: tests run this file under plain Node.
// Places are entry indexes in a machine block (see arrange): "before entry i", inside group `group` or none.

import { parentsOf } from "./git.js";
import { arrange, drawnOrder, emptyGroups, inOrder } from "./order.js";
import { addToGroup, removeFromGroup } from "./groups.js";

function runOf(entries, group) {
  const start = entries.findIndex((e) => e.group === group);
  let end = start;
  while (entries[end]?.group === group) end++;
  return [start, end];
}

function landing(blocks, row, half) {
  const k = blocks.findIndex((b) => b.machine === row.machine);
  const upper = half === "upper";
  if (row.kind === "machine") {
    if (!upper) return { machine: row.machine, i: 0, group: null };
    if (k <= 0) return null;
    return { machine: blocks[k - 1].machine, i: blocks[k - 1].entries.length, group: null };
  }
  if (row.kind === "group") {
    if (upper) return { machine: row.machine, i: row.entry, group: null };
    if (row.folded) return { machine: row.machine, i: runOf(blocks[k].entries, row.group)[1], group: null };
    return { machine: row.machine, i: row.entry, group: row.group };
  }
  const i = upper && !row.child ? row.entry : row.entry + 1;
  return { machine: row.machine, i, group: row.group };
}

function lineAt(rows, { machine, i, group }) {
  let last = -1;
  for (let r = 0; r < rows.length; r++) {
    const x = rows[r];
    if (x.machine !== machine) continue;
    last = r;
    const starts = (x.kind === "space" && !x.child) || (x.kind === "group" && x.group !== group);
    if (starts && x.entry >= i) return { row: r, indent: group !== null };
  }
  return { row: last + 1, indent: group !== null };
}

function moveSpace(entries, groups, id, place) {
  const s = entries.findIndex((e) => e.id === id);
  if (s < 0) return null;
  const rest = entries.filter((_, j) => j !== s);
  const at = place.i > s ? place.i - 1 : place.i;
  return {
    entries: [...rest.slice(0, at), { ...entries[s], group: place.group }, ...rest.slice(at)],
    groups: place.group === null ? removeFromGroup(groups, id) : addToGroup(groups, id, place.group),
  };
}

// A group never lands inside another group: it goes to that group's nearer end.
function outsideGroups(entries, place) {
  if (place.group === null) return place;
  const [a, b] = runOf(entries, place.group);
  return { ...place, i: place.i - a <= b - place.i ? a : b, group: null };
}

function moveGroup(entries, groups, group, place) {
  const [start, end] = runOf(entries, group);
  if (start < 0 || (place.i >= start && place.i <= end)) return null;
  const rest = [...entries.slice(0, start), ...entries.slice(end)];
  const at = place.i > start ? place.i - (end - start) : place.i;
  return { entries: [...rest.slice(0, at), ...entries.slice(start, end), ...rest.slice(at)], groups };
}

// The space joins where it is and the group is then drawn at its place; the space only moves when it
// leaves the middle of its old group. The rows may be older than a machine going away, so emptiness is
// asked again.
function joinEmpty({ spaces, groups, machines, parents, blocks, dragged, row, target }) {
  if (dragged.kind !== "space") return null;
  if (!emptyGroups(spaces, groups, parents, machines).some((x) => x.id === row.group)) return null;
  const next = addToGroup(groups, dragged.id, row.group);
  if (next === groups) return null;
  const order = drawnOrder(arrange(inOrder(spaces, drawnOrder(blocks)), next, parents));
  return { order, groups: next, line: { row: target.row + 1, indent: true } };
}

// dragged: a draggable row of `rows`; target: { row: index in rows, half: "upper" | "lower" }.
// Returns { order, groups, line } or null when the drop is refused or changes nothing.
export function dropAt({ spaces, groups, facts, machines, rows, dragged, target }) {
  const row = rows[target?.row];
  if (!row || !dragged?.draggable) return null;
  const parents = parentsOf(spaces, facts);
  const blocks = arrange(spaces, groups, parents);
  if (row.empty) return joinEmpty({ spaces, groups, machines, parents, blocks, dragged, row, target });
  const landed = landing(blocks, row, target.half);
  if (!landed || landed.machine !== dragged.machine) return null;
  const k = blocks.findIndex((b) => b.machine === landed.machine);
  const isGroup = dragged.kind === "group";
  if (isGroup && landed.group === dragged.group) return null;
  const place = isGroup ? outsideGroups(blocks[k].entries, landed) : landed;
  const moved = isGroup
    ? moveGroup(blocks[k].entries, groups, dragged.group, place)
    : moveSpace(blocks[k].entries, groups, dragged.id, place);
  if (!moved) return null;
  const order = drawnOrder(blocks.map((b, j) => (j === k ? { ...b, entries: moved.entries } : b)));
  const before = drawnOrder(blocks);
  if (moved.groups === groups && order.every((id, j) => id === before[j])) return null;
  return { order, groups: moved.groups, line: lineAt(rows, place) };
}
