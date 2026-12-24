// No herdr import: tests run this file under plain Node.
// Places are entry indexes in a machine block (see arrange): "before entry i", inside group `group` or none.
// The entries include the seats of empty groups (see seatEmpty), as the rows do.

import { parentsOf } from "./git.js";
import { arrange, drawnOrder, emptyGroups, inOrder, seat, seatEmpty, seatOf, placesIn } from "./order.js";
import { addToGroup, removeFromGroup, placeGroups, unplace } from "./groups.js";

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
  if (row.kind === "group" && row.empty) {
    if (row.entry === undefined) return null;
    return { machine: row.machine, i: upper ? row.entry : row.entry + 1, group: null };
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

const isSeat = (group) => (e) => e.id === null && e.group === group;

// An empty group belongs to no machine, so its seat may go to any block.
function moveSeat(blocks, group, k, i) {
  const from = blocks.findIndex((b) => b.entries.some(isSeat(group)));
  const s = from < 0 ? -1 : blocks[from].entries.findIndex(isSeat(group));
  if (from === k && (i === s || i === s + 1)) return null;
  const at = from === k && i > s ? i - 1 : i;
  return blocks.map((b, j) => {
    let entries = b.entries;
    if (j === from) entries = entries.filter((_, x) => x !== s);
    if (j === k) entries = [...entries.slice(0, at), seat(group), ...entries.slice(at)];
    return entries === b.entries ? b : { ...b, entries };
  });
}

// The space joins where it is and the group is then drawn at its place; the space only moves when it
// leaves the middle of its old group. A group that has a seat keeps its place: claimSeats brings the
// space there. The rows may be older than a machine going away, so emptiness is asked again.
function joinEmpty({ groups, parents, blocks, empty, dragged, row, target, spaces }) {
  if (!empty.some((x) => x.id === row.group)) return null;
  const next = addToGroup(groups, dragged.id, row.group);
  if (next === groups) return null;
  const order = drawnOrder(arrange(inOrder(spaces, drawnOrder(blocks)), next, parents));
  return { order, groups: placeGroups(next, placesAround(blocks, dragged.id, row.group)), line: { row: target.row + 1, indent: true } };
}

// The other seats' places while space `id` is on its way into `group`: told by the spaces that stay,
// so no seat follows the one that moves. A seat with no other space around it keeps the place it has.
function placesAround(blocks, id, group) {
  const staying = blocks.map((b) => ({ ...b, entries: b.entries.filter((e) => e.id !== id) }));
  const all = placesIn(blocks);
  return placesIn(staying)
    .map((p, i) => (p.before === null && p.after === null ? all[i] : p))
    .filter((p) => p.id !== group);
}

// dragged: a draggable row of `rows`; target: { row: index in rows, half: "upper" | "lower" }.
// Returns { order, groups, line } or null when the drop is refused or changes nothing.
export function dropAt({ spaces, groups, facts, machines, rows, dragged, target }) {
  const row = rows[target?.row];
  if (!row || !dragged?.draggable) return null;
  const parents = parentsOf(spaces, facts);
  const empty = emptyGroups(spaces, groups, parents, machines);
  const blocks = seatEmpty(arrange(spaces, groups, parents), empty);
  if (row.empty && dragged.kind === "space") return joinEmpty({ spaces, groups, parents, blocks, empty, dragged, row, target });
  const landed = landing(blocks, row, target.half);
  const k = landed ? blocks.findIndex((b) => b.machine === landed.machine) : -1;
  if (k < 0) return null;
  const isGroup = dragged.kind === "group";
  const place = isGroup ? outsideGroups(blocks[k].entries, landed) : landed;
  const before = drawnOrder(blocks);
  if (dragged.empty) {
    if (!empty.some((x) => x.id === dragged.group)) return null;
    const seated = moveSeat(blocks, dragged.group, k, place.i);
    const next = seated ? placeGroups(groups, placesIn(seated)) : groups;
    return next === groups ? null : { order: before, groups: next, line: lineAt(rows, place) };
  }
  if (landed.machine !== dragged.machine) return null;
  if (isGroup && landed.group === dragged.group) return null;
  const moved = isGroup
    ? moveGroup(blocks[k].entries, groups, dragged.group, place)
    : moveSpace(blocks[k].entries, groups, dragged.id, place);
  if (!moved) return null;
  const after = blocks.map((b, j) => (j === k ? { ...b, entries: moved.entries } : b));
  const order = drawnOrder(after);
  const next = placeGroups(moved.groups, placesIn(after));
  if (next === groups && order.every((id, j) => id === before[j])) return null;
  return { order, groups: next, line: lineAt(rows, place) };
}

// A group that got its first space while it had a place (a drop on its row, its menu item, another
// window): the space comes to the place when both are in one machine block, and the place is let go
// either way, since from then on the group is where its spaces are. Null when there is no such group.
export function claimSeats({ spaces, groups, facts, machines }) {
  const parents = parentsOf(spaces, facts);
  let blocks = seatEmpty(arrange(spaces, groups, parents), emptyGroups(spaces, groups, parents, machines));
  const blockOf = (group) => blocks.findIndex((b) => b.entries.some((e) => e.id !== null && e.group === group));
  const joined = groups.filter((x) => x.place && blockOf(x.id) >= 0);
  if (joined.length === 0) return null;
  let next = unplace(groups, joined.map((x) => x.id));
  for (const x of joined) {
    const k = blockOf(x.id);
    const to = seatOf(blocks, x.place);
    const moved = to?.k === k ? moveGroup(blocks[k].entries, next, x.id, { i: to.at }) : null;
    if (!moved) continue;
    const members = moved.entries.filter((e) => e.group === x.id).map((e) => e.id);
    const staying = blocks.map((b) => ({ ...b, entries: b.entries.filter((e) => !members.includes(e.id)) }));
    next = placeGroups(next, placesIn(staying).filter((s) => s.before !== null || s.after !== null));
    blocks = blocks.map((b, j) => (j === k ? { ...b, entries: moved.entries } : b));
  }
  return { order: drawnOrder(blocks), groups: next };
}

const samePlace = (a, b) => a?.before === b?.before && a?.after === b?.after;

// The place between units that has the most of the spaces remembered above it above, and of those below
// it below. One neighbour that closed, joined another group or is new does not decide it.
function cutBetween(entries, { above, below }) {
  let score = entries.filter((e) => below.includes(e.id)).length;
  let best = { at: 0, score };
  entries.forEach((e, j) => {
    score += above.includes(e.id) ? 1 : below.includes(e.id) ? -1 : 0;
    const inside = e.group !== null && entries[j + 1]?.group === e.group;
    if (!inside && score > best.score) best = { at: j + 1, score };
  });
  return best.at;
}

// The entry a place is told by, and the group it is in: when either changes, the place says something else.
function neighbour(entries, place) {
  const near = (id) => entries.find((e) => id !== null && (e.id === id || e.children.includes(id)));
  const e = place ? near(place.before) ?? near(place.after) : null;
  return e ? JSON.stringify([e.id, e.group]) : null;
}

// Herdr puts a new space last, so every empty group stores a place: without one it is drawn at the end,
// below the new space. A place names a neighbour, and a neighbour can close or change group, so what was
// above and below each group is remembered (`last`) and the group then stays there. A place stored since
// was chosen by someone and wins. Not done while another machine has spaces: the end of the list, where
// such a group is drawn, is then outside this computer's block.
export function pinEmpty({ spaces, groups, facts, machines, last }) {
  const parents = parentsOf(spaces, facts);
  const blocks = arrange(spaces, groups, parents);
  if (blocks.length !== 1 || blocks[0].machine !== null) return { groups, last: null };
  const { entries } = blocks[0];
  const empty = emptyGroups(spaces, groups, parents, machines);
  const seated = placesIn(seatEmpty(blocks, empty)).map((p) => empty.find((x) => x.id === p.id));
  const seatAt = (x) => (x.place ? seatOf(blocks, x.place)?.at : undefined);
  const drawn = [...seated, ...empty.filter((x) => !seated.includes(x))];
  const lost = drawn.filter((x) => {
    const was = last?.[x.id];
    return was && samePlace(was.place, x.place) && was.near !== neighbour(entries, x.place);
  });
  // A group that lost its neighbour is drawn elsewhere for now, so the order among the groups is the remembered one.
  const rank = (x) => last[x.id]?.rank ?? empty.length;
  if (lost.length > 0) drawn.sort((a, b) => rank(a) - rank(b));
  const cuts = drawn.map((x) => {
    const at = lost.includes(x) ? cutBetween(entries, last[x.id]) : seatAt(x) ?? entries.length;
    const place = seatAt(x) === at ? x.place
      : at > 0 ? { before: null, after: entries[at - 1].id } : { before: entries[0].id, after: null };
    return { id: x.id, at, place };
  }).sort((a, b) => a.at - b.at);
  const ids = entries.map((e) => e.id);
  return {
    groups: placeGroups(groups, cuts.map(({ id, place }) => ({ id, ...place }))),
    last: Object.fromEntries(cuts.map(({ id, at, place }, rank) => [
      id, { place, near: neighbour(entries, place), above: ids.slice(0, at), below: ids.slice(at), rank },
    ])),
  };
}
