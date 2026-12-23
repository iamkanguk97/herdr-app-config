// No herdr import: tests run this file under plain Node.
// Herdr's order is the order of spaces(); sequence never comes from the groups' own arrays.

import { parentsOf, settled, listed } from "./git.js";

export const RESEND = 1000;
// A target Herdr keeps refusing (a move it does not apply as expected) must not reshuffle the list every second.
export const MAX_SENDS = 5;
// Space order is shared by every Herdr client of a machine, groups are not: two clients whose groups
// differ (or another mod that reorders) would pull the order back and forth for good, whatever the target.
export const BUDGET = 8;
export const BUDGET_SPAN = 60000;
export const SYNC_START = Object.freeze({ pending: null, sent: null, budget: null });

function machineBlocks(spaces) {
  const blocks = [];
  for (const s of spaces) {
    const last = blocks.at(-1);
    if (last && last.machine === s.machine) last.spaces.push(s);
    else blocks.push({ machine: s.machine, spaces: [s] });
  }
  return blocks;
}

function groupOfMap(spaces, groups, parents) {
  const top = new Map(spaces.filter((s) => !Object.hasOwn(parents, s.id)).map((s, i) => [s.id, { s, i }]));
  const groupOf = new Map();
  for (const x of groups) {
    const members = x.spaces.map((id) => top.get(id)).filter((m) => m && !groupOf.has(m.s.id));
    if (members.length === 0) continue;
    const first = members.reduce((a, b) => (b.i < a.i ? b : a));
    for (const m of members) if (m.s.machine === first.s.machine) groupOf.set(m.s.id, x.id);
  }
  return groupOf;
}

// The wanted order: walk Herdr's order; the first member of a group brings the whole group,
// and every top-level space brings its worktree children.
export function arrange(spaces, groups, parents) {
  const groupOf = groupOfMap(spaces, groups, parents);
  return machineBlocks(spaces).map(({ machine, spaces: own }) => {
    const children = new Map(own.map((s) => [s.id, []]));
    for (const s of own) if (Object.hasOwn(parents, s.id)) children.get(parents[s.id])?.push(s.id);
    const top = own.filter((s) => !Object.hasOwn(parents, s.id) || !children.has(parents[s.id]));
    const entries = [];
    const done = new Set();
    for (const s of top) {
      const group = groupOf.get(s.id) ?? null;
      if (group === null) {
        entries.push({ id: s.id, children: children.get(s.id), group });
      } else if (!done.has(group)) {
        done.add(group);
        for (const m of top) if (groupOf.get(m.id) === group) entries.push({ id: m.id, children: children.get(m.id), group });
      }
    }
    return { machine, entries };
  });
}

// An empty group belongs to no machine until it has a member, so a space of any machine may join it.
// While a machine is not ready its spaces are missing from spaces(): a group storing one of them is
// unknown then, not empty, so it is drawn nowhere, offered nowhere and takes no drop.
export function emptyGroups(spaces, groups, parents, machines) {
  const used = new Set(groupOfMap(spaces, groups, parents).values());
  const live = new Set(spaces.map((s) => s.id));
  const sure = listed(spaces, machines);
  return groups.filter((x) => !used.has(x.id) && (sure || x.spaces.every((id) => live.has(id))));
}

function runAround(entries, j) {
  const group = entries[j].group;
  if (group === null) return [j, j + 1];
  let a = j;
  while (a > 0 && entries[a - 1].group === group) a--;
  let b = j + 1;
  while (entries[b]?.group === group) b++;
  return [a, b];
}

// Where a place points: before the unit of the space it sat before, else after the unit of the space
// it sat after, a unit being the space's whole group or the space with its worktree children.
export function seatOf(blocks, place) {
  for (const [id, end] of [[place.before, 0], [place.after, 1]]) {
    if (id === null) continue;
    for (let k = 0; k < blocks.length; k++) {
      const j = blocks[k].entries.findIndex((e) => e.id === id || e.children.includes(id));
      if (j >= 0) return { k, at: runAround(blocks[k].entries, j)[end] };
    }
  }
  return null;
}

export const seat = (group) => ({ id: null, children: [], group });

// An empty group that stores a place is seated there: an entry of its own with no space (id null), so
// rows and drops count it like any other entry. One whose place names no listed space has no seat.
export function seatEmpty(blocks, empty) {
  const seats = blocks.map(() => new Map());
  for (const x of empty) {
    const to = x.place ? seatOf(blocks, x.place) : null;
    if (to) seats[to.k].set(to.at, [...(seats[to.k].get(to.at) ?? []), x.id]);
  }
  return blocks.map((block, k) => {
    if (seats[k].size === 0) return block;
    const entries = [];
    for (let i = 0; i <= block.entries.length; i++) {
      for (const group of seats[k].get(i) ?? []) entries.push(seat(group));
      if (i < block.entries.length) entries.push(block.entries[i]);
    }
    return { ...block, entries };
  });
}

// The place of every seat as it is drawn now: { id, before, after }, in drawn order.
export function placesIn(blocks) {
  const out = [];
  for (const { entries } of blocks) {
    entries.forEach((e, j) => {
      if (e.id !== null) return;
      const next = entries.slice(j + 1).find((x) => x.id !== null);
      const prev = entries.slice(0, j).reverse().find((x) => x.id !== null);
      out.push({ id: e.group, before: next?.id ?? null, after: prev?.id ?? null });
    });
  }
  return out;
}

export function locate(blocks, id) {
  for (const block of blocks) {
    const entry = block.entries.find((e) => e.id === id || e.children.includes(id));
    if (entry) return { block, entry };
  }
  return null;
}

export function drawnOrder(blocks) {
  return blocks.flatMap((b) => b.entries.flatMap((e) => (e.id === null ? [] : [e.id, ...e.children])));
}

const sameSet = (a, b) => a.length === b.length && new Set(a).size === a.length && a.every((id) => b.includes(id));
const sameOrder = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);

export function inOrder(spaces, order) {
  if (!Array.isArray(order) || !sameSet(spaces.map((s) => s.id), order)) return spaces;
  const at = new Map(order.map((id, i) => [id, i]));
  return [...spaces].sort((a, b) => at.get(a.id) - at.get(b.id));
}

export function applyMoves(order, moves) {
  let out = [...order];
  for (const { id, index } of moves) {
    out = out.filter((x) => x !== id);
    out.splice(index - 1, 0, id);
  }
  return out;
}

function keptInPlace(current, wanted) {
  const rank = current.map((id) => wanted.indexOf(id));
  const len = rank.map(() => 1);
  const prev = rank.map(() => -1);
  for (let i = 0; i < rank.length; i++) {
    for (let j = 0; j < i; j++) {
      if (rank[j] < rank[i] && len[j] + 1 > len[i]) {
        len[i] = len[j] + 1;
        prev[i] = j;
      }
    }
  }
  const keep = new Set();
  for (let i = len.indexOf(Math.max(...len)); i >= 0; i = prev[i]) keep.add(current[i]);
  return keep;
}

// Spaces outside the longest run already in wanted order are moved, each right after the space
// that precedes it in the wanted order, so a move never crosses into another machine's block.
export function movesBetween(current, wanted) {
  if (!sameSet(current, wanted) || sameOrder(current, wanted)) return [];
  const keep = keptInPlace(current, wanted);
  let now = [...current];
  const moves = [];
  wanted.forEach((id, i) => {
    if (keep.has(id)) return;
    const rest = now.filter((x) => x !== id);
    const index = i === 0 ? 1 : rest.indexOf(wanted[i - 1]) + 2;
    moves.push({ id, index });
    now = applyMoves(now, [{ id, index }]);
  });
  return moves;
}

const byId = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);

// Everything but Herdr's order that decides the wanted order, built only from order-free values, so a
// half-applied batch (which changes nothing but Herdr's order) keeps the same basis. Worktrees enter as
// their repository, not their chosen parent: with two main checkouts of one repository, the parent is
// the first of them in Herdr's order. Groups enter as effective membership (what arrange draws), which
// leaves out names, colors and the order of the arrays.
export function syncBasis(spaces, groups, facts, pending) {
  const repos = spaces.map((s) => [s.id, s.machine, facts[s.id]?.repo ?? null, facts[s.id]?.linked ?? false]);
  const members = [...groupOfMap(spaces, groups, parentsOf(spaces, facts))];
  return JSON.stringify([repos.sort(byId), members.sort(byId), pending]);
}

// state: { pending: the order a drop asked for, or null; sent: { wanted, basis, at, tries } of the last moves sent;
// budget: { basis, at: times of the batches sent for that basis within BUDGET_SPAN, spent: no more batches for it } }.
// Herdr may apply a batch one move at a time and re-render in between. Those in-between orders must
// not send more moves, so a target counts as in flight for RESEND ms. A target is in flight when the
// wanted order is the same, or when everything but Herdr's order (spaces, groups, worktrees, drop) is,
// since the drawn order of a half-applied batch can differ from the one the batch aims at.
// The budget outlives reaching the wanted order: a fight reaches each side's order in turn.
export function syncMoves({ spaces, machines, facts, groups, now, state }) {
  if (!settled(spaces, machines, facts)) return { moves: [], state, due: null };
  const current = spaces.map((s) => s.id);
  const pending = state.pending && sameSet(current, state.pending) ? state.pending : null;
  const parents = parentsOf(spaces, facts);
  const wanted = pending ?? drawnOrder(arrange(spaces, groups, parents));
  if (sameOrder(current, wanted)) {
    return { moves: [], state: state.pending === null && state.sent === null ? state : { ...state, pending: null, sent: null }, due: null };
  }
  const target = JSON.stringify(wanted);
  const basis = syncBasis(spaces, groups, facts, pending);
  const kept = pending === state.pending ? state : { ...state, pending };
  const budget = state.budget?.basis === basis ? state.budget : null;
  if (budget?.spent) return { moves: [], state: kept, due: null };
  const sent = state.sent;
  if (sent && (sent.wanted === target || sent.basis === basis) && now - sent.at < RESEND) {
    return { moves: [], state: kept, due: sent.at + RESEND };
  }
  const tries = sent && sent.wanted === target && sent.basis === basis ? (sent.tries ?? 1) + 1 : 1;
  if (tries > MAX_SENDS) {
    // A dropped order Herdr will not take is let go, so the list shows Herdr's own order arranged.
    if (pending) return syncMoves({ spaces, machines, facts, groups, now, state: { ...state, pending: null } });
    return { moves: [], state: kept, due: null };
  }
  const recent = (budget?.at ?? []).filter((at) => now - at < BUDGET_SPAN);
  if (recent.length >= BUDGET) return { moves: [], state: { ...kept, budget: { basis, at: recent, spent: true } }, due: null };
  return {
    moves: movesBetween(current, wanted),
    state: { pending, sent: { wanted: target, basis, at: now, tries }, budget: { basis, at: [...recent, now], spent: false } },
    due: now + RESEND,
  };
}
