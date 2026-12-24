import { test } from "node:test";
import assert from "node:assert/strict";
import {
  arrange, emptyGroups, seatEmpty, placesIn, locate, drawnOrder, inOrder, movesBetween, applyMoves, syncMoves, syncBasis, SYNC_START, RESEND,
  MAX_SENDS, BUDGET, BUDGET_SPAN,
} from "../../mods/space-groups/order.js";
import { parentsOf } from "../../mods/space-groups/git.js";
import { space, list, READY, main, linked, plain, plainFacts, g, seeded, shuffle } from "./fixtures.js";

const order = (spaces, groups = [], parents = {}) => drawnOrder(arrange(spaces, groups, parents));
const VPS = [...READY, { name: "vps", layout: "ready" }];

test("without groups or worktrees the drawn order is Herdr's order", () => {
  assert.deepEqual(order(list("a", "b", "c")), ["a", "b", "c"]);
});

test("a scattered group is drawn at its first member, members in Herdr's order", () => {
  assert.deepEqual(order(list("a", "x", "b", "y", "c"), [g("G", ["c", "a"])]), ["a", "c", "x", "b", "y"]);
  assert.deepEqual(order(list("x", "b", "a"), [g("G", ["a", "b"])]), ["x", "b", "a"]);
});

test("children follow their parent in Herdr's order among themselves, wherever they were", () => {
  const parents = { f2: "a", f1: "a" };
  assert.deepEqual(order(list("f2", "x", "a", "f1"), [], parents), ["x", "a", "f2", "f1"]);
});

test("a member with children brings them into the group", () => {
  assert.deepEqual(order(list("a", "x", "b", "f1"), [g("G", ["a", "b"])], { f1: "a" }), ["a", "f1", "b", "x"]);
});

test("a child before its grouped parent in Herdr's order is drawn under the parent", () => {
  assert.deepEqual(order(list("f1", "x", "a", "y", "b"), [g("G", ["a", "b"])], { f1: "a" }),
    ["x", "a", "f1", "b", "y"]);
});

test("a child listed in a group follows its parent, not the group", () => {
  assert.deepEqual(order(list("a", "x", "f1", "b"), [g("G", ["b", "f1"])], { f1: "a" }), ["a", "f1", "x", "b"]);
});

test("a group none of whose members is top-level has no place in the order and moves nothing; it is back once a member is top-level", () => {
  const spaces = list("app", "x", "feat");
  const facts = { app: main("/r/.git"), x: plain, feat: linked("/r/.git") };
  const hidden = [g("H", ["feat"])];
  assert.deepEqual(arrange(spaces, hidden, parentsOf(spaces, facts))[0].entries,
    [{ id: "app", children: ["feat"], group: null }, { id: "x", children: [], group: null }]);
  assert.equal(syncBasis(spaces, hidden, facts, null), syncBasis(spaces, [], facts, null));
  const drawn = list("app", "feat", "x");
  assert.deepEqual(syncMoves({ spaces: drawn, machines: READY, facts, groups: hidden, now: 1, state: SYNC_START }).moves, []);
  const alone = list("x", "feat");
  assert.deepEqual(arrange(alone, hidden, parentsOf(alone, facts))[0].entries.map((e) => [e.id, e.group]), [["x", null], ["feat", "H"]]);
});

test("emptyGroups: the groups, in stored order, of which no space is a member in the arranged order", () => {
  const spaces = list("app", "feat", "x", "y", space("v", { machine: "vps" }));
  const facts = { ...plainFacts(spaces), app: main("/r/.git"), feat: linked("/r/.git") };
  const groups = [g("N", []), g("C", ["feat", "closed"]), g("G", ["x"]), g("D", ["x"]), g("V", ["v"]), g("E", [])];
  const machines = [...READY, { name: "vps", layout: "ready" }];
  assert.deepEqual(emptyGroups(spaces, groups, parentsOf(spaces, facts), machines).map((x) => x.id), ["N", "C", "D", "E"]);
  assert.deepEqual(emptyGroups(spaces, [], {}, machines), []);
});

test("while the list may be incomplete, a group storing an id that is not listed is unknown, not empty", () => {
  const spaces = list("app", "feat", "x");
  const facts = { ...plainFacts(spaces), app: main("/r/.git"), feat: linked("/r/.git") };
  const groups = [g("N", []), g("U", ["r1"]), g("M", ["x", "r2"]), g("C", ["feat"])];
  const parents = parentsOf(spaces, facts);
  for (const layout of ["loading", "unavailable"]) {
    const machines = [...READY, { name: "vps", layout }];
    assert.deepEqual(emptyGroups(spaces, groups, parents, machines).map((x) => x.id), ["N", "C"], layout);
  }
  assert.deepEqual(emptyGroups([], groups, {}, READY).map((x) => x.id), ["N"]);
  assert.deepEqual(emptyGroups(spaces, groups, parents, READY).map((x) => x.id), ["N", "U", "C"]);
});

test("a linked worktree with no main checkout space is an ordinary top-level space and may be grouped", () => {
  const spaces = list("x", "wt", "a");
  const parents = {};
  assert.deepEqual(order(spaces, [g("G", ["a", "wt"])], parents), ["x", "wt", "a"]);
  const blocks = arrange(spaces, [g("G", ["a", "wt"])], parents);
  assert.deepEqual(blocks[0].entries.map((e) => [e.id, e.group]), [["x", null], ["wt", "G"], ["a", "G"]]);
});

test("arrange gives each machine's block in Herdr's order, with entries and children", () => {
  const spaces = list(space("a"), space("f", { }), space("v1", { machine: "vps" }), space("v2", { machine: "vps" }));
  const blocks = arrange(spaces, [g("V", ["v2"])], { f: "a" });
  assert.deepEqual(blocks, [
    { machine: null, entries: [{ id: "a", children: ["f"], group: null }] },
    { machine: "vps", entries: [{ id: "v1", children: [], group: null }, { id: "v2", children: [], group: "V" }] },
  ]);
});

test("a group belongs to the machine of its first member; members elsewhere are drawn ungrouped", () => {
  const spaces = list(space("a"), space("b"), space("v1", { machine: "vps" }));
  const blocks = arrange(spaces, [g("G", ["v1", "b"])], {});
  assert.deepEqual(blocks.flatMap((b) => b.entries.map((e) => [e.id, e.group])), [["a", null], ["b", "G"], ["v1", null]]);
});

test("a space listed in two groups counts in the first", () => {
  const blocks = arrange(list("a", "b"), [g("G", ["a"]), g("H", ["a", "b"])], {});
  assert.deepEqual(blocks[0].entries.map((e) => e.group), ["G", "H"]);
});

test("locate finds the block and top-level entry of a space or of a worktree child, else null", () => {
  const blocks = arrange(list(space("a"), space("f"), space("v", { machine: "vps" })), [g("G", ["a"])], { f: "a" });
  assert.deepEqual(locate(blocks, "f"), { block: blocks[0], entry: { id: "a", children: ["f"], group: "G" } });
  assert.equal(locate(blocks, "v").block.machine, "vps");
  assert.equal(locate(blocks, "gone"), null);
});

test("inOrder sorts spaces by a wanted order of the same spaces, else leaves them", () => {
  const spaces = list("a", "b", "c");
  assert.deepEqual(inOrder(spaces, ["c", "a", "b"]).map((s) => s.id), ["c", "a", "b"]);
  assert.equal(inOrder(spaces, ["c", "a"]), spaces);
  assert.equal(inOrder(spaces, null), spaces);
});

test("applyMoves puts the space at the 1-based position after taking it out", () => {
  assert.deepEqual(applyMoves(["a", "b", "c", "d"], [{ id: "d", index: 1 }]), ["d", "a", "b", "c"]);
  assert.deepEqual(applyMoves(["a", "b", "c", "d"], [{ id: "a", index: 4 }]), ["b", "c", "d", "a"]);
  assert.deepEqual(applyMoves(["a", "b", "c", "d"], [{ id: "a", index: 2 }, { id: "d", index: 1 }]), ["d", "b", "a", "c"]);
});

test("movesBetween: nothing for equal orders or orders of different spaces", () => {
  assert.deepEqual(movesBetween(["a", "b"], ["a", "b"]), []);
  assert.deepEqual(movesBetween(["a", "b"], ["b", "c"]), []);
  assert.deepEqual(movesBetween(["a", "b"], ["b"]), []);
});

test("movesBetween moves one space with one move, either way", () => {
  assert.deepEqual(movesBetween(["a", "b", "c", "d"], ["d", "a", "b", "c"]), [{ id: "d", index: 1 }]);
  assert.deepEqual(movesBetween(["a", "b", "c", "d"], ["b", "c", "d", "a"]), [{ id: "a", index: 4 }]);
  assert.deepEqual(movesBetween(["a", "b", "c", "d"], ["a", "c", "b", "d"]).length, 1);
});

test("each move's index is computed against the order the earlier moves leave", () => {
  const current = ["a", "b", "c", "d", "e"];
  const wanted = ["e", "d", "a", "b", "c"];
  const moves = movesBetween(current, wanted);
  assert.deepEqual(moves, [{ id: "e", index: 1 }, { id: "d", index: 2 }]);
  assert.deepEqual(applyMoves(current, moves), wanted);
});

test("indexes count all spaces: a move in another machine's block uses its place in the whole list", () => {
  const moves = movesBetween(["a", "b", "v1", "v2"], ["a", "b", "v2", "v1"]);
  assert.equal(moves.length, 1);
  assert.ok([{ id: "v2", index: 3 }, { id: "v1", index: 4 }].some((m) => m.id === moves[0].id && m.index === moves[0].index));
});

test("random reorders inside machine blocks: moves reach the wanted order and never leave a block", () => {
  const r = seeded(7);
  for (let round = 0; round < 300; round++) {
    const sizes = [1 + Math.floor(r() * 6), Math.floor(r() * 5), Math.floor(r() * 4)];
    const blocks = sizes.map((n, b) => Array.from({ length: n }, (_, i) => `m${b}-${i}`));
    const machineOf = (id) => id.split("-")[0];
    const current = blocks.flatMap((b) => shuffle(r, b));
    const wanted = blocks.flatMap((b) => shuffle(r, b));
    const moves = movesBetween(current, wanted);
    let now = current;
    for (const m of moves) {
      const before = now;
      now = applyMoves(now, [m]);
      assert.equal(machineOf(before[m.index - 1]), machineOf(m.id), `round ${round}: ${m.id} to ${m.index}`);
      assert.deepEqual(now.map(machineOf), current.map(machineOf));
    }
    assert.deepEqual(now, wanted, `round ${round}`);
    assert.ok(moves.length <= wanted.length - 1 || moves.length === 0);
  }
});

test("random groups and worktrees: the drawn order is stable once Herdr has it", () => {
  const r = seeded(11);
  const pick = (xs) => xs[Math.floor(r() * xs.length)];
  for (let round = 0; round < 300; round++) {
    const n = 2 + Math.floor(r() * 9);
    const spaces = list(...Array.from({ length: n }, (_, i) => space(`s${i}`, { machine: r() < 0.3 ? "vps" : null })))
      .sort((a, b) => (a.machine ?? "") < (b.machine ?? "") ? -1 : (a.machine ?? "") > (b.machine ?? "") ? 1 : 0);
    const parents = {};
    for (const s of spaces) {
      const mains = spaces.filter((p) => p !== s && p.machine === s.machine && !Object.hasOwn(parents, p.id) && !Object.values(parents).includes(s.id));
      if (r() < 0.3 && mains.length) parents[s.id] = pick(mains).id;
    }
    const groups = Array.from({ length: Math.floor(r() * 3) }, (_, i) => g(`G${i}`, spaces.filter(() => r() < 0.4).map((s) => s.id)));
    const drawn = order(spaces, groups, parents);
    assert.deepEqual([...drawn].sort(), spaces.map((s) => s.id).sort(), `round ${round}`);
    const machineOf = new Map(spaces.map((s) => [s.id, s.machine]));
    assert.deepEqual(drawn.map((id) => machineOf.get(id)), spaces.map((s) => s.machine));
    assert.deepEqual(order(inOrder(spaces, drawn), groups, parents), drawn, `round ${round}`);
    const blocks = arrange(spaces, groups, parents);
    for (const b of blocks) {
      const tags = b.entries.map((e) => e.group).filter((x) => x !== null);
      for (const tag of new Set(tags)) {
        const at = b.entries.map((e, i) => (e.group === tag ? i : -1)).filter((i) => i >= 0);
        assert.equal(at.at(-1) - at[0] + 1, at.length, `group ${tag} is together`);
      }
    }
    for (const [child, parent] of Object.entries(parents)) {
      const i = drawn.indexOf(parent);
      const after = drawn.slice(i + 1, i + 1 + Object.values(parents).filter((p) => p === parent).length);
      assert.ok(after.includes(child), `round ${round}: ${child} right after ${parent}`);
    }
  }
});

const state = (o) => ({ ...SYNC_START, ...o });

test("syncMoves sends moves when Herdr's order differs from the drawn order", () => {
  const spaces = list("a", "x", "b");
  const out = syncMoves({ spaces, machines: READY, facts: plainFacts(spaces), groups: [g("G", ["a", "b"])], now: 5000, state: SYNC_START });
  assert.deepEqual(out.moves, [{ id: "b", index: 2 }]);
  assert.equal(out.state.sent.wanted, JSON.stringify(["a", "b", "x"]));
  assert.equal(out.state.sent.at, 5000);
  assert.equal(out.due, 5000 + RESEND);
  assert.equal(RESEND, 1000);
});

test("syncMoves sends toward a wanted order once, and again only after a second", () => {
  const spaces = list("a", "x", "b");
  const input = { spaces, machines: READY, facts: plainFacts(spaces), groups: [g("G", ["a", "b"])] };
  const first = syncMoves({ ...input, now: 5000, state: SYNC_START });
  const soon = syncMoves({ ...input, now: 5999, state: first.state });
  assert.deepEqual(soon.moves, []);
  assert.equal(soon.state, first.state);
  assert.equal(soon.due, 6000);
  const later = syncMoves({ ...input, now: 6000, state: soon.state });
  assert.deepEqual(later.moves, first.moves);
  assert.equal(later.state.sent.at, 6000);
});

const FIVE = ["a", "b", "c", "d", "e"];
const toward = (order, pending, now, sent = SYNC_START) => {
  const spaces = list(...order);
  return syncMoves({ spaces, machines: READY, facts: plainFacts(spaces), groups: [], now, state: { ...sent, pending } });
};

test("an intermediate order within the second after a send sends nothing and reports when to look again", () => {
  const first = toward(FIVE, ["e", "d", "a", "b", "c"], 5000);
  assert.deepEqual(first.moves, [{ id: "e", index: 1 }, { id: "d", index: 2 }]);
  const halfway = toward(["e", "a", "b", "c", "d"], ["e", "d", "a", "b", "c"], 5010, first.state);
  assert.deepEqual(halfway.moves, []);
  assert.equal(halfway.due, 6000);
});

test("after the second, with the order still off, moves are computed from the order then", () => {
  const first = toward(FIVE, ["e", "d", "a", "b", "c"], 5000);
  const late = toward(["e", "a", "b", "c", "d"], ["e", "d", "a", "b", "c"], 6000, first.state);
  assert.deepEqual(late.moves, [{ id: "d", index: 2 }]);
  assert.equal(late.due, 7000);
});

test("a new target within the second is sent at once", () => {
  const first = toward(FIVE, ["e", "d", "a", "b", "c"], 5000);
  const dropped = toward(FIVE, ["b", "a", "c", "d", "e"], 5100, first.state);
  assert.deepEqual(dropped.moves, [{ id: "b", index: 1 }]);
  const spaces = list("a", "x", "b", "y");
  const input = { spaces, machines: READY, facts: plainFacts(spaces), state: SYNC_START };
  const grouped = syncMoves({ ...input, groups: [g("G", ["a", "b"])], now: 5000 });
  const regrouped = syncMoves({ ...input, groups: [g("G", ["a", "y"])], now: 5100, state: grouped.state });
  assert.deepEqual(applyMoves(["a", "x", "b", "y"], regrouped.moves), ["a", "y", "x", "b"]);
});

test("a half-applied batch whose own drawn order differs still waits for the batch", () => {
  const groups = [g("G", ["a", "b", "d"]), g("H", ["c"])];
  const at = (order, now, state) => {
    const spaces = list(...order);
    const facts = { ...plainFacts(spaces), a: main("/r/.git"), f: linked("/r/.git") };
    return syncMoves({ spaces, machines: READY, facts, groups, now, state });
  };
  const first = at(["b", "c", "a", "e", "f", "d"], 5000, SYNC_START);
  assert.deepEqual(first.moves, [{ id: "c", index: 6 }, { id: "e", index: 6 }]);
  const mid = ["b", "a", "e", "f", "d", "c"];
  assert.notDeepEqual(order(list(...mid), groups, { f: "a" }), applyMoves(["b", "c", "a", "e", "f", "d"], first.moves));
  const halfway = at(mid, 5010, first.state);
  assert.deepEqual(halfway.moves, []);
  assert.equal(halfway.due, 6000);
});

// Herdr applies a batch one move per render; the mod is consulted after each applied move.
function playOut({ spaces, facts, groups, machines, msPerMove = 5 }) {
  const byId = new Map(spaces.map((s) => [s.id, s]));
  let current = spaces.map((s) => s.id);
  let state = SYNC_START;
  let now = 1000;
  const queue = [];
  const batches = [];
  let wanted = null;
  let left = false;
  for (let step = 0; step < 200; step++) {
    const out = syncMoves({ spaces: list(...current.map((id) => byId.get(id))), machines, facts, groups, now, state });
    state = out.state;
    if (out.moves.length) batches.push(out.moves);
    if (wanted === null) wanted = applyMoves(current, out.moves);
    queue.push(...out.moves);
    if (queue.length === 0) break;
    const was = current.join() === wanted.join();
    current = applyMoves(current, [queue.shift()]);
    if (was && current.join() !== wanted.join()) left = true;
    now += msPerMove;
  }
  return { batches, wanted, current, left };
}

// Each main checkout has its own repository; linked worktrees join a main of their machine, several per main.
function worktreeFacts(r, spaces) {
  const facts = plainFacts(spaces);
  for (const s of shuffle(r, spaces)) {
    const mains = spaces.filter((x) => x.machine === s.machine && facts[x.id].repo !== null && !facts[x.id].linked);
    if (r() < 0.3 && mains.length) facts[s.id] = linked(facts[mains[Math.floor(r() * mains.length)].id].repo);
    else if (r() < 0.4) facts[s.id] = main(`/${s.id}/.git`);
  }
  return facts;
}

function scene(r) {
  const n = 3 + Math.floor(r() * 7);
  const remote = Math.floor(r() * 3);
  const all = Array.from({ length: n }, (_, i) => space(`s${i}`, { machine: i >= n - remote ? "vps" : null }));
  const groups = Array.from({ length: Math.floor(r() * 3) }, (_, i) => g(`G${i}`, shuffle(r, all).filter(() => r() < 0.4).map((s) => s.id)));
  return { all, groups, facts: worktreeFacts(r, all), machines: remote ? VPS : READY };
}

const reorderBlocks = (r, spaces) =>
  [...shuffle(r, spaces.filter((s) => !s.machine)), ...shuffle(r, spaces.filter((s) => s.machine))];

test("two worktrees of one parent, applied one move per render: one batch, kept in their order", () => {
  const spaces = list("f1", "f2", "x", "y", "z", "app");
  const facts = {
    app: main("/r/.git"), f1: linked("/r/.git"), f2: linked("/r/.git"),
    x: main("/x/.git"), y: main("/y/.git"), z: main("/z/.git"),
  };
  const run = playOut({ spaces, facts, groups: [], machines: READY });
  assert.deepEqual(run.wanted, ["x", "y", "z", "app", "f1", "f2"]);
  assert.equal(run.batches.length, 1, JSON.stringify(run.batches));
  assert.equal(run.left, false);
  assert.deepEqual(run.current, ["x", "y", "z", "app", "f1", "f2"]);
});

test("moves applied one per render: one batch reaches the wanted order and nothing knocks it out", () => {
  const r = seeded(3);
  let siblings = 0;
  for (let round = 0; round < 1500; round++) {
    const { all, groups, facts, machines } = scene(r);
    const parents = Object.values(parentsOf(all, facts));
    if (parents.some((p) => parents.indexOf(p) !== parents.lastIndexOf(p))) siblings++;
    for (const msPerMove of [5, 150]) {
      const run = playOut({ spaces: reorderBlocks(r, all), facts, groups, machines, msPerMove });
      const where = `round ${round} at ${msPerMove} ms`;
      assert.ok(run.batches.length <= 1, where);
      assert.equal(run.left, false, where);
      assert.deepEqual(run.current, run.wanted, where);
    }
  }
  assert.ok(siblings > 100, `scenes with sibling worktrees: ${siblings}`);
});

test("the sync basis is the same for every order of the same spaces that keeps machine blocks", () => {
  const r = seeded(17);
  let twins = 0;
  for (let round = 0; round < 500; round++) {
    const { all, groups, facts } = scene(r);
    const twin = all.find((s) => facts[s.id].repo !== null && !facts[s.id].linked);
    const spare = all.find((s) => s.machine === twin?.machine && facts[s.id].repo === null);
    if (twin && spare && r() < 0.5) {
      facts[spare.id] = main(facts[twin.id].repo);
      twins++;
    }
    const pending = r() < 0.3 ? shuffle(r, all).map((s) => s.id) : null;
    const first = syncBasis(list(...reorderBlocks(r, all)), groups, facts, pending);
    for (let k = 0; k < 4; k++) {
      assert.equal(syncBasis(list(...reorderBlocks(r, all)), groups, facts, pending), first, `round ${round}`);
    }
  }
  assert.ok(twins > 50, `scenes with two main checkouts of one repository: ${twins}`);
});

test("the sync basis changes with the groups, the worktrees, the drop and the set of spaces", () => {
  const spaces = list("a", "b", "c");
  const facts = plainFacts(spaces);
  const base = syncBasis(spaces, [g("G", ["a", "b"])], facts, null);
  assert.equal(syncBasis(spaces, [g("G", ["b", "a"], "blue", "Renamed")], facts, null), base);
  assert.notEqual(syncBasis(spaces, [g("G", ["a", "c"])], facts, null), base);
  assert.notEqual(syncBasis(spaces, [g("G", ["a", "b"])], { ...facts, a: main("/r/.git"), c: linked("/r/.git") }, null), base);
  assert.notEqual(syncBasis(spaces, [g("G", ["a", "b"])], facts, ["c", "a", "b"]), base);
  assert.notEqual(syncBasis(list("a", "b"), [g("G", ["a", "b"])], plainFacts(list("a", "b")), null), base);
});

test("in order: no moves, no wait, and the last sent pair is forgotten", () => {
  const spaces = list("a", "b", "x");
  const sent = { wanted: JSON.stringify(["a", "b", "x"]), basis: "", at: 0, tries: 1 };
  const out = syncMoves({ spaces, machines: READY, facts: plainFacts(spaces), groups: [g("G", ["a", "b"])], now: 1, state: state({ sent }) });
  assert.deepEqual(out, { moves: [], state: SYNC_START, due: null });
});

test("no moves while spaces are missing, a machine is not ready, or git facts are unknown", () => {
  const spaces = list("a", "x", "b");
  const base = { spaces, machines: READY, facts: plainFacts(spaces), groups: [g("G", ["a", "b"])], now: 1, state: SYNC_START };
  for (const change of [
    { spaces: [] },
    { machines: [...READY, { name: "vps", layout: "loading" }] },
    { machines: [...READY, { name: "vps", layout: "unavailable" }] },
    { facts: { a: plain, x: plain } },
  ]) {
    const out = syncMoves({ ...base, ...change });
    assert.deepEqual(out.moves, [], JSON.stringify(change));
    assert.equal(out.state, SYNC_START);
    assert.equal(out.due, null);
  }
});

test("worktree spaces move under their parent once facts are known", () => {
  const spaces = list("feat", "x", "app");
  const facts = { feat: linked("/r/.git"), x: plain, app: main("/r/.git") };
  const out = syncMoves({ spaces, machines: READY, facts, groups: [], now: 1, state: SYNC_START });
  assert.deepEqual(applyMoves(["feat", "x", "app"], out.moves), ["x", "app", "feat"]);
});

test("moves on another machine stay in its block", () => {
  const spaces = list(space("a"), space("v1", { machine: "vps" }), space("vx", { machine: "vps" }), space("v2", { machine: "vps" }));
  const out = syncMoves({ spaces, machines: VPS, facts: plainFacts(spaces), groups: [g("V", ["v1", "v2"])], now: 1, state: SYNC_START });
  assert.deepEqual(applyMoves(spaces.map((s) => s.id), out.moves), ["a", "v1", "v2", "vx"]);
  assert.ok(out.moves.every((m) => m.index >= 2));
});

test("a pending drop order is the target until Herdr's order reaches it", () => {
  const spaces = list("a", "b", "c");
  const input = { spaces, machines: READY, facts: plainFacts(spaces), groups: [], now: 1 };
  const out = syncMoves({ ...input, state: state({ pending: ["c", "a", "b"] }) });
  assert.deepEqual(out.moves, [{ id: "c", index: 1 }]);
  assert.deepEqual(out.state.pending, ["c", "a", "b"]);
  const reached = syncMoves({ ...input, spaces: list("c", "a", "b"), state: out.state });
  assert.deepEqual(reached, { moves: [], state: { ...out.state, pending: null, sent: null }, due: null });
});

test("a pending order of other spaces is dropped", () => {
  const spaces = list("a", "b", "c");
  const out = syncMoves({ spaces, machines: READY, facts: plainFacts(spaces), groups: [], now: 1, state: state({ pending: ["b", "a"] }) });
  assert.deepEqual(out, { moves: [], state: SYNC_START, due: null });
});

test("a pending order waits through the guards untouched", () => {
  const spaces = list("a", "b");
  const pending = state({ pending: ["b", "a"] });
  const out = syncMoves({ spaces, machines: READY, facts: {}, groups: [], now: 1, state: pending });
  assert.equal(out.state, pending);
  assert.deepEqual(out.moves, []);
});

test("sends toward one wanted order stop after a few tries, until the target changes", () => {
  const spaces = list("a", "x", "b");
  const input = { spaces, machines: READY, facts: plainFacts(spaces), groups: [g("G", ["a", "b"])] };
  let st = SYNC_START;
  let sends = 0;
  let due = null;
  for (let now = 5000; now < 5000 + 20 * RESEND; now += RESEND) {
    const out = syncMoves({ ...input, now, state: st });
    if (out.moves.length > 0) sends++;
    st = out.state;
    due = out.due;
  }
  assert.equal(sends, MAX_SENDS);
  assert.equal(due, null);
  const dropped = syncMoves({ ...input, now: 99000, state: { ...st, pending: ["x", "a", "b"] } });
  assert.deepEqual(dropped.moves, [{ id: "x", index: 1 }]);
});

test("giving up on a dropped order lets it go, so the arranged order is drawn and gets its own tries", () => {
  const spaces = list("a", "x", "b");
  const input = { spaces, machines: READY, facts: plainFacts(spaces), groups: [g("G", ["a", "b"])] };
  let st = { pending: ["b", "x", "a"], sent: null };
  const targets = [];
  for (let now = 5000; now < 5000 + 30 * RESEND; now += RESEND) {
    const out = syncMoves({ ...input, now, state: st });
    if (out.moves.length > 0) targets.push(out.state.sent.wanted);
    st = out.state;
  }
  const dropped = JSON.stringify(["b", "x", "a"]);
  const arranged = JSON.stringify(["a", "b", "x"]);
  assert.deepEqual(targets, [...Array(MAX_SENDS).fill(dropped), ...Array(MAX_SENDS).fill(arranged)]);
  assert.equal(st.pending, null);
});

const AXB = { machines: READY, facts: plainFacts(list("a", "x", "b")) };

// The reviewer's probe: two Herdr clients over one machine's spaces, each with its own groups. Each looks
// every 50 ms, and Herdr applies a batch `lag` ms after it is sent.
function twoClients(lag, until) {
  const groups = { A: [g("G", ["a", "b"])], B: [g("H", ["a", "x"])] };
  const state = { A: SYNC_START, B: SYNC_START };
  const due = { A: null, B: null };
  const batches = { A: [], B: [] };
  let queue = [];
  let current = ["a", "x", "b"];
  for (let now = 0; now <= until; now += 50) {
    for (const [, moves] of queue.filter(([at]) => at <= now)) current = applyMoves(current, moves);
    queue = queue.filter(([at]) => at > now);
    for (const who of ["A", "B"]) {
      const out = syncMoves({ ...AXB, spaces: list(...current), groups: groups[who], now, state: state[who] });
      state[who] = out.state;
      due[who] = out.due;
      if (out.moves.length > 0) {
        batches[who].push(now);
        queue.push([now + lag, out.moves]);
      }
    }
  }
  return { batches, due };
}

test("two clients whose groups differ stop moving spaces once their budget is spent", () => {
  assert.equal(BUDGET, 8);
  assert.equal(BUDGET_SPAN, 60000);
  for (const lag of [50, 300, 1500]) {
    const { batches, due } = twoClients(lag, 10 * 60000);
    for (const who of ["A", "B"]) {
      assert.ok(batches[who].length <= BUDGET, `lag ${lag}: ${who} sent ${batches[who].length} batches`);
      assert.ok(batches[who].every((at) => at < BUDGET_SPAN), `lag ${lag}: ${who} sent after the first minute`);
      assert.equal(due[who], null, `lag ${lag}: ${who} asks for no timer`);
    }
  }
});

// Someone else puts x back between a and b every `every` ms; this client puts it right each time.
function knockedOut(every, until, groups = [g("G", ["a", "b"])]) {
  let st = SYNC_START;
  let sends = 0;
  let last = null;
  for (let now = 0; now < until; now += every) {
    last = syncMoves({ ...AXB, spaces: list("a", "x", "b"), groups, now, state: st });
    if (last.moves.length > 0) sends++;
    st = last.state;
    if (last.moves.length > 0) st = syncMoves({ ...AXB, spaces: list("a", "b", "x"), groups, now: now + 100, state: st }).state;
  }
  return { sends, last, state: st };
}

test("reaching the wanted order does not reset the budget: once spent, nothing is sent and no timer asked for", () => {
  const { sends, last } = knockedOut(2000, 3 * 60000);
  assert.equal(sends, BUDGET);
  assert.deepEqual(last.moves, []);
  assert.equal(last.due, null);
});

test("batches spread wider than the span never spend the budget", () => {
  assert.equal(knockedOut(BUDGET_SPAN / BUDGET + 500, 5 * 60000).sends, Math.ceil(5 * 60000 / (BUDGET_SPAN / BUDGET + 500)));
});

test("a changed basis starts a fresh budget, and a drop after a spent budget is sent", () => {
  const { state: spent } = knockedOut(2000, 3 * 60000);
  const regrouped = syncMoves({ ...AXB, spaces: list("a", "x", "b"), groups: [g("G", ["a", "b"]), g("H", ["x"])], now: 200000, state: spent });
  assert.deepEqual(regrouped.moves, [{ id: "b", index: 2 }]);
  const dropped = syncMoves({ ...AXB, spaces: list("a", "x", "b"), groups: [g("G", ["a", "b"])], now: 200000, state: { ...spent, pending: ["x", "a", "b"] } });
  assert.deepEqual(dropped.moves, [{ id: "x", index: 1 }]);
});

const placed = (group, before, after) => ({ ...group, place: { before, after } });
const seated = (spaces, groups, facts = plainFacts(spaces), machines = READY) => {
  const parents = parentsOf(spaces, facts);
  return seatEmpty(arrange(spaces, groups, parents), emptyGroups(spaces, groups, parents, machines));
};
const drawn = (blocks) => blocks.map((b) => b.entries.map((e) => (e.id === null ? `(${e.group})` : e.id)));

test("an empty group with a place is seated before the space it names, as an entry with no space", () => {
  const spaces = list("a", "b", "c");
  const blocks = seated(spaces, [placed(g("E", []), "b", "a")]);
  assert.deepEqual(drawn(blocks), [["a", "(E)", "b", "c"]]);
  assert.deepEqual(blocks[0].entries[1], { id: null, children: [], group: "E" });
  assert.deepEqual(drawnOrder(blocks), ["a", "b", "c"], "a seat is no space");
});

test("when the space before which it sat is gone, the group is seated after the other one; with both gone it has no seat", () => {
  const spaces = list("a", "c");
  assert.deepEqual(drawn(seated(spaces, [placed(g("E", []), "b", "a")])), [["a", "(E)", "c"]]);
  assert.deepEqual(drawn(seated(spaces, [placed(g("E", []), null, "c")])), [["a", "c", "(E)"]]);
  assert.deepEqual(drawn(seated(spaces, [placed(g("E", []), "b", "z")])), [["a", "c"]]);
  assert.deepEqual(drawn(seated(spaces, [g("E", [])])), [["a", "c"]]);
});

test("a seat next to a group's member, or to a worktree child, is outside the whole group and the whole unit", () => {
  const spaces = list("a", "b", "c", "app", "feat");
  const facts = { ...plainFacts(spaces), app: main("/r/.git"), feat: linked("/r/.git") };
  const G = g("G", ["b", "c"]);
  assert.deepEqual(drawn(seated(spaces, [G, placed(g("E", []), "c", null)], facts)), [["a", "(E)", "b", "c", "app"]]);
  assert.deepEqual(drawn(seated(spaces, [G, placed(g("E", []), null, "b")], facts)), [["a", "b", "c", "(E)", "app"]]);
  assert.deepEqual(drawn(seated(spaces, [G, placed(g("E", []), null, "feat")], facts)), [["a", "b", "c", "app", "(E)"]]);
});

test("only an empty group is seated, in the block of the space it names, and two at one seat keep their stored order", () => {
  const spaces = list(space("a"), space("v1", { machine: "vps" }), space("v2", { machine: "vps" }));
  const groups = [placed(g("G", ["a"]), "v2", null), placed(g("E", []), "v2", "a"), placed(g("F", []), "v2", null)];
  assert.deepEqual(drawn(seated(spaces, groups, plainFacts(spaces), VPS)), [["a"], ["v1", "(E)", "(F)", "v2"]]);
});

test("placesIn gives each seat the spaces of the nearest entries around it", () => {
  const spaces = list("a", "b", "c", "d");
  const blocks = seated(spaces, [g("G", ["b", "c"]), placed(g("E", []), "a", null), placed(g("F", []), "d", null), placed(g("H", []), "d", null), placed(g("I", []), null, "d")]);
  assert.deepEqual(drawn(blocks), [["(E)", "a", "b", "c", "(F)", "(H)", "d", "(I)"]]);
  assert.deepEqual(placesIn(blocks), [
    { id: "E", before: "a", after: null },
    { id: "F", before: "d", after: "c" },
    { id: "H", before: "d", after: "c" },
    { id: "I", before: null, after: "d" },
  ]);
});
