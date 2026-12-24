import { test } from "node:test";
import assert from "node:assert/strict";
import { dropAt, claimSeats, pinEmpty } from "../../mods/space-groups/drop.js";
import { buildRows } from "../../mods/space-groups/rows.js";
import { arrange, drawnOrder, inOrder, emptyGroups, seatEmpty } from "../../mods/space-groups/order.js";
import { parentsOf } from "../../mods/space-groups/git.js";
import { space, list, main, linked, plainFacts, g, NONE, seeded, READY } from "./fixtures.js";


function scene(spaces, groups, { facts = plainFacts(spaces), folded = NONE, machines = READY, dropMachines = machines } = {}) {
  const rows = buildRows({ spaces, groups, facts, colors: {}, folded, machines });
  const at = (key) => rows.findIndex((r) => r.key === key);
  const drop = (draggedKey, row, half) => dropAt({
    spaces, groups, facts, machines: dropMachines, rows, dragged: rows[at(draggedKey)],
    target: { row: typeof row === "string" ? at(row) : row, half },
  });
  return { rows, at, drop, facts };
}

// [a] [G: b c] [x] [y]  rows: 0 a, 1 group:G, 2 b, 3 c, 4 x, 5 y
const BASE = () => scene(list("a", "b", "c", "x", "y"), [g("G", ["b", "c"])]);

test("dragging within ungrouped spaces reorders and keeps the groups", () => {
  const { drop } = BASE();
  const out = drop("space:y", "space:a", "upper");
  assert.deepEqual(out.order, ["y", "a", "b", "c", "x"]);
  assert.deepEqual(out.groups, [g("G", ["b", "c"])]);
  assert.deepEqual(out.line, { row: 0, indent: false });
});

test("dropping among a group's members joins the group there", () => {
  const out = BASE().drop("space:a", "space:c", "upper");
  assert.deepEqual(out.order, ["b", "a", "c", "x", "y"]);
  assert.deepEqual(out.groups, [g("G", ["b", "c", "a"])]);
  assert.deepEqual(out.line, { row: 3, indent: true });
});

test("the lower half of an unfolded group's row joins it as its first member", () => {
  const out = BASE().drop("space:x", "group:G", "lower");
  assert.deepEqual(out.order, ["a", "x", "b", "c", "y"]);
  assert.deepEqual(out.groups, [g("G", ["b", "c", "x"])]);
  assert.deepEqual(out.line, { row: 2, indent: true });
});

test("the upper half of a group's row lands before the group, outside it", () => {
  const out = BASE().drop("space:y", "group:G", "upper");
  assert.deepEqual(out.order, ["a", "y", "b", "c", "x"]);
  assert.deepEqual(out.groups, [g("G", ["b", "c"])]);
  assert.deepEqual(out.line, { row: 1, indent: false });
});

test("the lower half of the last member stays in the group; the next row's upper half is outside", () => {
  const joined = BASE().drop("space:x", "space:c", "lower");
  assert.deepEqual(joined.order, ["a", "b", "c", "x", "y"]);
  assert.deepEqual(joined.groups, [g("G", ["b", "c", "x"])]);
  assert.deepEqual(joined.line, { row: 4, indent: true });
  const outside = BASE().drop("space:a", "space:x", "upper");
  assert.deepEqual(outside.order, ["b", "c", "a", "x", "y"]);
  assert.deepEqual(outside.groups, [g("G", ["b", "c"])]);
  assert.deepEqual(outside.line, { row: 4, indent: false });
});

test("dragging a member out of its group removes it", () => {
  const out = BASE().drop("space:b", "space:y", "lower");
  assert.deepEqual(out.order, ["a", "c", "x", "y", "b"]);
  assert.deepEqual(out.groups, [g("G", ["c"])]);
  assert.deepEqual(out.line, { row: 6, indent: false });
});

test("dragging within a group reorders its members", () => {
  const out = BASE().drop("space:c", "space:b", "upper");
  assert.deepEqual(out.order, ["a", "c", "b", "x", "y"]);
  assert.deepEqual(out.groups, [g("G", ["b", "c"])]);
  assert.deepEqual(out.line, { row: 2, indent: true });
});

test("moving the last member of a group to another group leaves the first one empty", () => {
  const s = scene(list("a", "b", "c"), [g("G", ["a"]), g("H", ["b", "c"], "green")]);
  const out = s.drop("space:a", "space:c", "lower");
  assert.deepEqual(out.order, ["b", "c", "a"]);
  assert.deepEqual(out.groups, [g("G", []), g("H", ["b", "c", "a"], "green")]);
});

// rows: 0 a, 1 group:G, 2 b, 3 c, 4 x, 5 group:E, 6 group:F
const WITH_EMPTY = () => scene(list("a", "b", "c", "x"), [g("G", ["b", "c"]), g("E", [], "green"), g("F", [], "cyan")]);

test("a space dropped on either half of an empty group's row joins it where it is, and the line is under that row, indented", () => {
  const s = WITH_EMPTY();
  assert.deepEqual(s.rows.map((r) => r.key), ["space:a", "group:G", "space:b", "space:c", "space:x", "group:E", "group:F"]);
  for (const half of ["upper", "lower"]) {
    const out = s.drop("space:a", "group:E", half);
    assert.deepEqual(out.order, ["a", "b", "c", "x"]);
    assert.deepEqual(out.groups, [g("G", ["b", "c"]), g("E", ["a"], "green"), g("F", [], "cyan")]);
    assert.deepEqual(out.line, { row: 6, indent: true });
  }
  assert.deepEqual(s.drop("space:x", "group:F", "upper").line, { row: 7, indent: true });
});

test("a member dropped on an empty group leaves its group, which is drawn without it", () => {
  const out = WITH_EMPTY().drop("space:b", "group:E", "lower");
  assert.deepEqual(out.order, ["a", "b", "c", "x"]);
  assert.deepEqual(out.groups, [g("G", ["c"]), g("E", ["b"], "green"), g("F", [], "cyan")]);
  const middle = scene(list("a", "b", "c"), [g("G", ["a", "b", "c"]), g("E", [])]).drop("space:b", "group:E", "upper");
  assert.deepEqual(middle.order, ["a", "c", "b"]);
  assert.deepEqual(middle.groups, [g("G", ["a", "c"]), g("E", ["b"])]);
});

test("a space of any machine may be dropped on an empty group", () => {
  const spaces = list(space("a"), space("v1", { machine: "vps" }), space("v2", { machine: "vps" }));
  const s = scene(spaces, [g("E", [])]);
  assert.deepEqual(s.rows.map((r) => r.key), ["machine:", "space:a", "machine:vps", "space:v1", "space:v2", "group:E"]);
  const out = s.drop("space:v2", "group:E", "upper");
  assert.deepEqual(out.order, ["a", "v1", "v2"]);
  assert.deepEqual(out.groups, [g("E", ["v2"])]);
  assert.deepEqual(s.drop("space:a", "group:E", "lower").groups, [g("E", ["a"])]);
});

test("a group row dropped on the row of an empty group that has no seat is refused", () => {
  const s = WITH_EMPTY();
  assert.equal(s.drop("group:G", "group:E", "upper"), null);
  assert.equal(s.drop("group:G", "group:E", "lower"), null);
  assert.equal(s.drop("group:F", "group:E", "upper"), null);
});

const placed = (group, before, after) => ({ ...group, place: { before, after } });
const E = () => g("E", [], "green");
const F = () => g("F", [], "cyan");

test("an empty group's row can be dragged: it stores the spaces it is dropped between, and no space moves", () => {
  const s = WITH_EMPTY();
  const out = s.drop("group:E", "space:x", "upper");
  assert.deepEqual(out.order, ["a", "b", "c", "x"]);
  assert.deepEqual(out.groups, [g("G", ["b", "c"]), placed(E(), "x", "c"), F()]);
  assert.deepEqual(out.line, { row: 4, indent: false });
  assert.deepEqual(s.drop("group:E", "space:a", "upper").groups[1], placed(E(), "a", null));
  assert.deepEqual(s.drop("group:F", "space:x", "lower").groups[2], placed(F(), null, "x"));
});

test("an empty group never lands inside a group: it goes to that group's nearer end", () => {
  const s = WITH_EMPTY();
  assert.deepEqual(s.drop("group:E", "space:c", "upper").groups[1], placed(E(), "b", "a"));
  assert.deepEqual(s.drop("group:E", "space:c", "lower").groups[1], placed(E(), "x", "c"));
  assert.deepEqual(s.drop("group:E", "group:G", "lower").groups[1], placed(E(), "b", "a"));
});

// rows: 0 a, 1 group:G, 2 b, 3 c, 4 group:E, 5 x, 6 group:F
const SEATED = () => scene(list("a", "b", "c", "x"), [g("G", ["b", "c"]), placed(E(), "x", "c"), F()]);

test("a seated group moves again, and a drop that leaves it where it is gives nothing", () => {
  const s = SEATED();
  assert.deepEqual(s.rows.map((r) => r.key), ["space:a", "group:G", "space:b", "space:c", "group:E", "space:x", "group:F"]);
  assert.equal(s.drop("group:E", "space:x", "upper"), null);
  assert.equal(s.drop("group:E", "space:c", "lower"), null);
  assert.equal(s.drop("group:E", "group:E", "upper"), null);
  assert.equal(s.drop("group:E", "group:E", "lower"), null);
  const top = s.drop("group:E", "space:a", "upper");
  assert.deepEqual(top.order, ["a", "b", "c", "x"]);
  assert.deepEqual(top.groups[1], placed(E(), "a", null));
  assert.deepEqual(top.line, { row: 0, indent: false });
});

test("a space dropped just above or just below a seat lands on that side of it", () => {
  const s = scene(list("a", "b", "c"), [placed(E(), "b", "a")]);
  assert.deepEqual(s.rows.map((r) => r.key), ["space:a", "group:E", "space:b", "space:c"]);
  const above = s.drop("space:c", "space:a", "lower");
  assert.deepEqual(above.order, ["a", "c", "b"]);
  assert.deepEqual(above.groups, [placed(E(), "b", "c")]);
  assert.deepEqual(above.line, { row: 1, indent: false });
  const below = s.drop("space:c", "space:b", "upper");
  assert.deepEqual(below.order, ["a", "c", "b"]);
  assert.deepEqual(below.groups, [placed(E(), "c", "a")]);
  assert.deepEqual(below.line, { row: 2, indent: false });
});

test("a space that only changes sides of a seat moves in no order, and the seat's place says so", () => {
  const s = scene(list("a", "b", "c"), [placed(E(), "b", "a")]);
  const out = s.drop("space:b", "space:a", "lower");
  assert.deepEqual(out.order, ["a", "b", "c"]);
  assert.deepEqual(out.groups, [placed(E(), "c", "b")]);
});

test("a group dropped on a seated empty group's row lands before or after it", () => {
  const s = scene(list("a", "b", "c"), [placed(E(), "b", "a"), g("G", ["c"])]);
  assert.deepEqual(s.rows.map((r) => r.key), ["space:a", "group:E", "space:b", "group:G", "space:c"]);
  const before = s.drop("group:G", "group:E", "upper");
  assert.deepEqual(before.order, ["a", "c", "b"]);
  assert.deepEqual(before.groups, [placed(E(), "b", "c"), g("G", ["c"])]);
  const after = s.drop("group:G", "group:E", "lower");
  assert.deepEqual(after.order, ["a", "c", "b"]);
  assert.deepEqual(after.groups, [placed(E(), "c", "a"), g("G", ["c"])]);
});

test("two empty groups at one seat are stored in the order they are drawn in", () => {
  const s = scene(list("a", "b"), [placed(E(), "b", "a"), F()]);
  assert.deepEqual(s.rows.map((r) => r.key), ["space:a", "group:E", "space:b", "group:F"]);
  const out = s.drop("group:F", "group:E", "upper");
  assert.deepEqual(out.groups, [placed(F(), "b", "a"), placed(E(), "b", "a")]);
  const again = scene(list("a", "b"), out.groups);
  assert.deepEqual(again.rows.map((r) => r.key), ["space:a", "group:F", "group:E", "space:b"]);
  assert.equal(again.drop("group:F", "group:E", "upper"), null);
  assert.deepEqual(again.drop("group:F", "group:E", "lower").groups, [placed(E(), "b", "a"), placed(F(), "b", "a")]);
});

test("an empty group may be seated in any machine's block", () => {
  const spaces = list(space("a"), space("v1", { machine: "vps" }), space("v2", { machine: "vps" }));
  const s = scene(spaces, [E()]);
  assert.deepEqual(s.drop("group:E", "space:v2", "upper").groups, [placed(E(), "v2", "v1")]);
  assert.deepEqual(s.drop("group:E", "machine:vps", "upper").groups, [placed(E(), null, "a")]);
  assert.deepEqual(s.drop("group:E", "machine:vps", "lower").groups, [placed(E(), "v1", null)]);
});

test("a space dropped on a seated empty group joins it, and the group keeps its place for the space to come to", () => {
  const s = SEATED();
  const out = s.drop("space:a", "group:E", "lower");
  assert.deepEqual(out.order, ["a", "b", "c", "x"]);
  assert.deepEqual(out.groups, [g("G", ["b", "c"]), placed(g("E", ["a"], "green"), "x", "c"), F()]);
});

test("a group that got its first space while it had a place: the space comes to the place, and the place is let go", () => {
  const spaces = list("a", "b", "c", "x");
  const facts = plainFacts(spaces);
  const out = claimSeats({ spaces, groups: [g("G", ["b", "c"]), placed(g("E", ["a"], "green"), "x", "c")], facts, machines: READY });
  assert.deepEqual(out.order, ["b", "c", "a", "x"]);
  assert.deepEqual(out.groups, [g("G", ["b", "c"]), g("E", ["a"], "green")]);
  const here = claimSeats({ spaces, groups: [placed(g("E", ["x"], "green"), "x", "c")], facts, machines: READY });
  assert.deepEqual(here.order, ["a", "b", "c", "x"], "it sat next to the space that joined");
  assert.deepEqual(here.groups, [g("E", ["x"], "green")]);
});

test("claimSeats leaves a group in another machine's block than its place where it is, and has nothing to do for a group that is still empty", () => {
  const spaces = list(space("a"), space("b"), space("v", { machine: "vps" }));
  const facts = plainFacts(spaces);
  const far = claimSeats({ spaces, groups: [placed(g("E", ["v"]), "b", "a")], facts, machines: READY });
  assert.deepEqual(far.order, ["a", "b", "v"]);
  assert.deepEqual(far.groups, [g("E", ["v"])]);
  assert.equal(claimSeats({ spaces, groups: [placed(g("E", []), "b", "a"), g("G", ["a"])], facts, machines: READY }), null);
});

test("another seat next to a space that leaves for its group's place stays where it is", () => {
  const spaces = list("a", "s", "b", "c");
  const groups = [placed(F(), "s", "a"), placed(g("E", ["s"], "green"), "c", "b")];
  const out = claimSeats({ spaces, groups, facts: plainFacts(spaces), machines: READY });
  assert.deepEqual(out.order, ["a", "b", "s", "c"]);
  assert.deepEqual(out.groups, [placed(F(), "b", "a"), g("E", ["s"], "green")]);
  const joining = scene(spaces, [placed(F(), "s", "a"), placed(E(), "c", "b")]);
  assert.deepEqual(joining.rows.map((r) => r.key), ["space:a", "group:F", "space:s", "space:b", "group:E", "space:c"]);
  assert.deepEqual(joining.drop("space:s", "group:E", "upper").groups, [placed(F(), "b", "a"), placed(g("E", ["s"], "green"), "c", "b")]);
});

const pin = (spaces, groups, last = null, facts = plainFacts(spaces)) => pinEmpty({ spaces, groups, facts, machines: READY, last });
const keys = (spaces, groups, facts = plainFacts(spaces)) => scene(spaces, groups, { facts }).rows.map((r) => r.key.split(":")[1]);

test("an empty group nobody put anywhere gets the place it is drawn at, the end, so a new space is drawn below it", () => {
  const groups = [g("G", ["a", "b"]), E(), F()];
  const out = pin(list("a", "b"), groups);
  assert.deepEqual(out.groups, [g("G", ["a", "b"]), placed(E(), null, "b"), placed(F(), null, "b")]);
  assert.deepEqual(keys(list("a", "b", "new"), out.groups), ["G", "a", "b", "E", "F", "new"]);
  assert.equal(pin(list("a", "b"), out.groups, out.last).groups, out.groups, "nothing more to store");
  assert.equal(pin(list("a", "b", "new"), out.groups, out.last).groups, out.groups);
});

test("groups pinned at the end keep the order they were drawn in, whatever order they are stored in", () => {
  const groups = [E(), placed(F(), null, "b")];
  const spaces = list("a", "b");
  assert.deepEqual(keys(spaces, groups), ["a", "b", "F", "E"]);
  assert.deepEqual(keys(spaces, pin(spaces, groups).groups), ["a", "b", "F", "E"]);
});

test("a place someone chose is kept as it is, and one whose spaces are gone becomes the end", () => {
  const spaces = list("a", "b");
  const chosen = [placed(E(), "b", "a")];
  assert.equal(pin(spaces, chosen).groups, chosen);
  assert.deepEqual(pin(spaces, [placed(E(), "gone", null)]).groups, [placed(E(), null, "b")]);
});

test("an empty group stays between the same spaces when its neighbours close, join a group or leave one", () => {
  const spaces = list("a", "b", "c", "new");
  const groups = [g("G", ["a"]), placed(E(), null, "c")];
  const { last } = pin(spaces, groups);
  const after = (nextSpaces, nextGroups) => keys(nextSpaces, pin(nextSpaces, nextGroups, last).groups);
  assert.deepEqual(after(list("a", "b", "new"), groups), ["G", "a", "b", "E", "new"], "the one above closed");
  assert.deepEqual(after(spaces, [g("G", ["a", "c"]), groups[1]]), ["G", "a", "c", "b", "E", "new"], "the one above joined a group further up");
  assert.deepEqual(after(spaces, [groups[1]]), ["a", "b", "c", "E", "new"], "a group above was ungrouped");
  assert.deepEqual(after(list("new"), [groups[1]]), ["E", "new"], "all above closed");
  const top = [placed(E(), "a", null)];
  const first = pin(list("a", "b"), top);
  assert.deepEqual(keys(list("b"), pin(list("b"), top, first.last).groups), ["E", "b"], "the one below closed, with none above");
});

test("a group is never kept inside another one", () => {
  const spaces = list("a", "b", "c");
  const groups = [placed(E(), "b", "a")];
  const { last } = pin(spaces, groups);
  const joined = [g("G", ["a", "b"]), ...groups];
  assert.deepEqual(keys(spaces, pin(spaces, joined, last).groups), ["E", "G", "a", "b", "c"]);
});

test("a place stored since the last look, by a drag here or in another window, wins over what was remembered", () => {
  const spaces = list("a", "b", "c");
  const { last } = pin(spaces, [placed(E(), null, "c")]);
  const dragged = [placed(E(), "b", "a")];
  assert.equal(pin(spaces, dragged, last).groups, dragged);
});

test("a new worktree space moves no empty group", () => {
  const spaces = list("app", "x", "feat");
  const facts = { ...plainFacts(spaces), app: main("/r/.git"), feat: linked("/r/.git") };
  const before = pin(list("app", "x"), [E()], null, { ...facts });
  const out = pin(spaces, before.groups, before.last, facts);
  assert.equal(out.groups, before.groups);
  assert.deepEqual(keys(spaces, out.groups, facts), ["app", "feat", "x", "E"]);
});

test("random scenes: pinning moves nothing on screen, settles at once, and a new space is drawn last", () => {
  const r = seeded(11);
  for (let round = 0; round < 300; round++) {
    const n = 1 + Math.floor(r() * 7);
    const spaces = list(...Array.from({ length: n }, (_, i) => `s${i}`));
    const anchor = () => (r() < 0.4 ? null : spaces[Math.floor(r() * n)].id);
    const of = Object.fromEntries(spaces.map((s) => [s.id, [null, "G0", "G1"][Math.floor(r() * 3)]]));
    const groups = [
      ...["G0", "G1"].map((id) => g(id, spaces.filter((s) => of[s.id] === id).map((s) => s.id))),
      ...Array.from({ length: Math.floor(r() * 4) }, (_, i) => (r() < 0.5 ? g(`E${i}`, []) : placed(g(`E${i}`, []), anchor(), anchor()))),
    ];
    const out = pin(spaces, groups);
    assert.deepEqual(keys(spaces, out.groups), keys(spaces, groups), `round ${round}`);
    assert.equal(pin(spaces, out.groups, out.last).groups, out.groups, `round ${round}: settled`);
    const more = list(...spaces, "new");
    const later = pin(more, out.groups, out.last).groups;
    assert.deepEqual(keys(more, later), [...keys(spaces, groups), "new"], `round ${round}: last`);
    if (n === 1) continue;
    const gone = `s${n - 1}`;
    const left = list(...spaces.slice(0, -1), "new");
    const kept = out.groups.map((x) => ({ ...x, spaces: x.spaces.filter((id) => id !== gone) }));
    const emptied = kept.filter((x, i) => x.spaces.length < out.groups[i].spaces.length && x.spaces.length === 0).map((x) => x.id);
    const others = (ids) => ids.filter((id) => id !== gone && !emptied.includes(id));
    assert.deepEqual(others(keys(left, pin(left, kept, out.last).groups)), [...others(keys(spaces, groups)), "new"], `round ${round}: one closed`);
  }
});

test("with spaces of another machine listed, empty groups stay at the end of everything, with no place", () => {
  const groups = [E()];
  assert.equal(pin(list("a", space("v", { machine: "vps" })), groups).groups, groups);
});

test("while a machine is not ready, a group storing an id that is not listed takes no drop; one storing no id still does", () => {
  const spaces = list("a", "b");
  const groups = [g("U", ["r1"]), g("E", [], "green")];
  const loading = [...READY, { name: "vps", layout: "loading" }];
  const now = scene(spaces, groups, { machines: loading });
  assert.deepEqual(now.rows.map((r) => r.key), ["space:a", "space:b", "group:E"]);
  assert.deepEqual(now.drop("space:a", "group:E", "upper").groups, [g("U", ["r1"]), g("E", ["a"], "green")]);
  const stale = scene(spaces, groups, { dropMachines: loading });
  assert.deepEqual(stale.rows.map((r) => r.key), ["space:a", "space:b", "group:U", "group:E"]);
  assert.equal(stale.drop("space:a", "group:U", "upper"), null, "a row drawn before the machine went away");
  assert.deepEqual(scene(spaces, groups).drop("space:a", "group:U", "lower").groups, [g("U", ["r1", "a"]), g("E", [], "green")]);
});

test("a drop on the last space row above the empty groups lands at the end of its block, outside any group", () => {
  const out = WITH_EMPTY().drop("space:a", "space:x", "lower");
  assert.deepEqual(out.order, ["b", "c", "x", "a"]);
  assert.deepEqual(out.line, { row: 5, indent: false });
});

test("a drop that changes nothing gives nothing", () => {
  const { drop } = BASE();
  assert.equal(drop("space:a", "space:a", "upper"), null);
  assert.equal(drop("space:a", "space:a", "lower"), null);
  assert.equal(drop("space:a", "group:G", "upper"), null);
  assert.equal(drop("space:b", "space:b", "lower"), null);
  assert.equal(drop("space:b", "space:c", "upper"), null);
  assert.equal(drop("space:b", "group:G", "lower"), null);
  assert.equal(drop("space:x", "space:y", "upper"), null);
  assert.equal(drop("group:G", "space:b", "lower"), null);
  assert.equal(drop("group:G", "group:G", "upper"), null);
  assert.equal(drop("group:G", "space:x", "upper"), null);
});

test("a target outside the list cancels", () => {
  const { rows, drop } = BASE();
  assert.equal(drop("space:a", rows.length, "upper"), null);
  assert.equal(drop("space:a", -1, "lower"), null);
});

test("a group moves whole, between top-level units", () => {
  const { drop } = BASE();
  const first = drop("group:G", "space:a", "upper");
  assert.deepEqual(first.order, ["b", "c", "a", "x", "y"]);
  assert.deepEqual(first.groups, [g("G", ["b", "c"])]);
  assert.deepEqual(first.line, { row: 0, indent: false });
  const last = drop("group:G", "space:y", "lower");
  assert.deepEqual(last.order, ["a", "x", "y", "b", "c"]);
  assert.deepEqual(last.line, { row: 6, indent: false });
});

test("a group dropped inside another group lands at that group's nearer end", () => {
  // rows: 0 group:G, 1 a, 2 b, 3 group:H, 4 c, 5 d, 6 e, 7 f
  const s = scene(list("a", "b", "c", "d", "e", "f"), [g("G", ["a", "b"]), g("H", ["c", "d", "e"], "green")]);
  const out = s.drop("group:G", "space:d", "lower");
  assert.deepEqual(out.order, ["c", "d", "e", "a", "b", "f"]);
  assert.deepEqual(out.line, { row: 7, indent: false });
  assert.equal(s.drop("group:G", "space:d", "upper"), null);
  assert.equal(s.drop("group:G", "group:H", "lower"), null);
  const back = scene(list("c", "d", "e", "f", "a", "b"), [g("G", ["a", "b"]), g("H", ["c", "d", "e"], "green")]);
  const front = back.drop("group:G", "space:d", "upper");
  assert.deepEqual(front.order, ["a", "b", "c", "d", "e", "f"]);
  assert.deepEqual(front.line, { row: 0, indent: false });
});

test("a folded group is one unit: before or after it, never in it", () => {
  const s = scene(list("a", "b", "c", "x"), [g("G", ["b", "c"])], { folded: { groups: ["G"], machines: [] } });
  assert.deepEqual(s.rows.map((r) => r.key), ["space:a", "group:G", "space:x"]);
  const after = s.drop("space:a", "group:G", "lower");
  assert.deepEqual(after.order, ["b", "c", "a", "x"]);
  assert.deepEqual(after.groups, [g("G", ["b", "c"])]);
  assert.deepEqual(after.line, { row: 2, indent: false });
  const before = s.drop("space:x", "group:G", "upper");
  assert.deepEqual(before.order, ["a", "x", "b", "c"]);
  assert.equal(s.drop("space:x", "group:G", "lower"), null);
  const whole = s.drop("group:G", "space:x", "lower");
  assert.deepEqual(whole.order, ["a", "x", "b", "c"]);
});

test("a space carries its worktree children; a child row is not draggable and lands after its parent's unit", () => {
  const spaces = list("a", "fa", "b");
  const facts = { a: main("/r/.git"), fa: linked("/r/.git"), b: main("/b/.git") };
  const s = scene(spaces, [], { facts });
  assert.deepEqual(s.rows.map((r) => r.key), ["space:a", "space:fa", "space:b"]);
  assert.deepEqual(s.drop("space:a", "space:b", "lower").order, ["b", "a", "fa"]);
  assert.equal(s.drop("space:b", "space:fa", "upper"), null);
  assert.equal(s.drop("space:fa", "space:b", "lower"), null);
  const into = scene(spaces, [g("G", ["a"])], { facts });
  const joined = into.drop("space:b", "space:fa", "lower");
  assert.deepEqual(joined.order, ["a", "fa", "b"]);
  assert.deepEqual(joined.groups, [g("G", ["a", "b"])]);
  assert.deepEqual(joined.line, { row: 3, indent: true });
});

test("a grouped member brings its children when it leaves the group", () => {
  const spaces = list("a", "fa", "x");
  const facts = { a: main("/r/.git"), fa: linked("/r/.git"), x: main("/x/.git") };
  const out = scene(spaces, [g("G", ["a"])], { facts }).drop("space:a", "space:x", "lower");
  assert.deepEqual(out.order, ["x", "a", "fa"]);
  assert.deepEqual(out.groups, [g("G", [])]);
});

test("drops stay in the dragged space's machine block", () => {
  const spaces = list(space("a"), space("b"), space("v1", { machine: "vps" }), space("v2", { machine: "vps" }));
  const s = scene(spaces, []);
  assert.deepEqual(s.rows.map((r) => r.key), ["machine:", "space:a", "space:b", "machine:vps", "space:v1", "space:v2"]);
  assert.deepEqual(s.drop("space:v2", "space:v1", "upper").order, ["a", "b", "v2", "v1"]);
  assert.equal(s.drop("space:v2", "space:a", "upper"), null);
  assert.deepEqual(s.drop("space:v2", "machine:vps", "lower").order, ["a", "b", "v2", "v1"]);
  assert.deepEqual(s.drop("space:v2", "machine:vps", "lower").line, { row: 4, indent: false });
  assert.deepEqual(s.drop("space:a", "machine:vps", "upper").order, ["b", "a", "v1", "v2"]);
  assert.deepEqual(s.drop("space:a", "machine:vps", "upper").line, { row: 3, indent: false });
  assert.equal(s.drop("space:b", "machine:vps", "upper"), null);
  assert.equal(s.drop("space:a", "machine:", "upper"), null);
  assert.equal(s.drop("space:v1", "machine:", "lower"), null);
});

test("random scenes: every drop keeps machine blocks, is stable for its groups, and draws its line in the list", () => {
  const r = seeded(5);
  for (let round = 0; round < 120; round++) {
    const n = 2 + Math.floor(r() * 7);
    const remote = Math.floor(r() * 3);
    const spaces = list(...Array.from({ length: n }, (_, i) => space(`s${i}`, { machine: i >= n - remote ? "vps" : null })));
    const facts = plainFacts(spaces);
    for (const s of spaces) {
      if (r() < 0.25) {
        const p = spaces.find((x) => x !== s && x.machine === s.machine && facts[x.id].repo === null && !facts[x.id].linked);
        if (p && facts[s.id].repo === null) {
          facts[p.id] = main(`/${p.id}/.git`);
          facts[s.id] = linked(`/${p.id}/.git`);
        }
      }
    }
    const anchor = () => (r() < 0.3 ? null : spaces[Math.floor(r() * n)].id);
    const groups = [
      ...Array.from({ length: Math.floor(r() * 3) }, (_, i) => g(`G${i}`, spaces.filter(() => r() < 0.4).map((s) => s.id))),
      ...Array.from({ length: Math.floor(r() * 3) }, (_, i) => ({ ...g(`E${i}`, []), place: { before: anchor(), after: anchor() } })),
    ];
    const folded = { groups: groups.filter(() => r() < 0.3).map((x) => x.id), machines: [] };
    const rows = buildRows({ spaces, groups, facts, colors: {}, folded, machines: READY });
    const parents = parentsOf(spaces, facts);
    const machineOf = new Map(spaces.map((s) => [s.id, s.machine]));
    const units = (sp, gr) => seatEmpty(arrange(sp, gr, parents), emptyGroups(sp, gr, parents, READY))
      .map((b) => b.entries.map((e) => (e.id === null ? `(${e.group})` : e.id)));
    for (const dragged of rows.filter((x) => x.draggable)) {
      for (let row = 0; row < rows.length; row++) {
        for (const half of ["upper", "lower"]) {
          const out = dropAt({ spaces, groups, facts, machines: READY, rows, dragged, target: { row, half } });
          if (!out) continue;
          const where = `round ${round}: ${dragged.key} -> ${row} ${half}`;
          assert.deepEqual(out.order.map((id) => machineOf.get(id)), spaces.map((s) => s.machine), where);
          assert.deepEqual(drawnOrder(arrange(inOrder(spaces, out.order), out.groups, parents)), out.order, where);
          assert.ok(out.line.row >= 0 && out.line.row <= rows.length, where);
          const moved = new Set(dragged.empty ? [`(${dragged.group})`] : dragged.kind === "space" ? [dragged.id]
            : groups.find((x) => x.id === dragged.group).spaces);
          if (rows[row].empty) moved.add(`(${rows[row].group})`);
          const rest = (blocks) => blocks.map((b) => b.filter((u) => !moved.has(u)));
          assert.deepEqual(rest(units(inOrder(spaces, out.order), out.groups)), rest(units(spaces, groups)), `${where}: the rest stays in its order`);
          if (dragged.empty) assert.ok(units(spaces, out.groups).flat().includes(`(${dragged.group})`), `${where}: it has a seat`);
        }
      }
    }
  }
});

test("every drop's order is already the drawn order for its groups, so it needs no further moves", () => {
  const spaces = list("a", "b", "c", "x", "y");
  const { rows, drop } = BASE();
  const facts = plainFacts(spaces);
  for (const dragged of rows.filter((r) => r.draggable)) {
    for (let row = 0; row < rows.length; row++) {
      for (const half of ["upper", "lower"]) {
        const out = drop(dragged.key, row, half);
        if (!out) continue;
        const again = drawnOrder(arrange(inOrder(spaces, out.order), out.groups, parentsOf(spaces, facts)));
        assert.deepEqual(again, out.order, `${dragged.key} -> ${row} ${half}`);
      }
    }
  }
});

test("a drop on the worktree child a group stores leaves that group as it is", () => {
  const spaces = list("app", "feat", "x", "y");
  const facts = { ...plainFacts(spaces), app: main("/r/.git"), feat: linked("/r/.git") };
  const hidden = g("H", ["feat"], "cyan");
  const s = scene(spaces, [hidden], { facts });
  assert.deepEqual(s.rows.map((r) => r.key), ["space:app", "space:feat", "space:x", "space:y", "group:H"]);
  const out = s.drop("space:y", "space:feat", "lower");
  assert.deepEqual(out.order, ["app", "feat", "y", "x"]);
  assert.deepEqual(out.groups, [hidden]);
  assert.deepEqual(out.line, { row: 2, indent: false });
});

test("with this computer's block folded, drops in the remote block still land there, and nothing lands in the folded block", () => {
  const spaces = list(space("a"), space("b"), space("v1", { machine: "vps" }), space("v2", { machine: "vps" }));
  const s = scene(spaces, [], { folded: { groups: [], machines: [null] } });
  assert.deepEqual(s.rows.map((r) => r.key), ["machine:", "machine:vps", "space:v1", "space:v2"]);
  const first = s.drop("space:v2", "machine:vps", "lower");
  assert.deepEqual(first.order, ["a", "b", "v2", "v1"]);
  assert.deepEqual(first.line, { row: 2, indent: false });
  assert.deepEqual(s.drop("space:v1", "space:v2", "lower").line, { row: 4, indent: false });
  assert.equal(s.drop("space:v1", "machine:vps", "upper"), null);
  assert.equal(s.drop("space:v1", "machine:", "lower"), null);
});

test("a group in a remote block moves whole within that block, never into another", () => {
  const spaces = list(space("a"), space("v1", { machine: "vps" }), space("v2", { machine: "vps" }), space("v3", { machine: "vps" }));
  const s = scene(spaces, [g("V", ["v2", "v3"])]);
  assert.deepEqual(s.rows.map((r) => r.key), ["machine:", "space:a", "machine:vps", "space:v1", "group:V", "space:v2", "space:v3"]);
  const out = s.drop("group:V", "space:v1", "upper");
  assert.deepEqual(out.order, ["a", "v2", "v3", "v1"]);
  assert.deepEqual(out.groups, [g("V", ["v2", "v3"])]);
  assert.deepEqual(out.line, { row: 3, indent: false });
  assert.equal(s.drop("group:V", "space:a", "upper"), null);
  assert.equal(s.drop("group:V", "machine:vps", "upper"), null);
});

test("the line for a drop on a child row is under its parent's whole unit", () => {
  const facts = (spaces) => ({ ...plainFacts(spaces), a: main("/r/.git"), fa: linked("/r/.git") });
  const mid = list("x", "a", "fa", "b");
  const s = scene(mid, [], { facts: facts(mid) });
  const out = s.drop("space:x", "space:fa", "lower");
  assert.deepEqual(out.order, ["a", "fa", "x", "b"]);
  assert.deepEqual(out.line, { row: 3, indent: false });
  const end = list("x", "a", "fa");
  const last = scene(end, [], { facts: facts(end) }).drop("space:x", "space:fa", "upper");
  assert.deepEqual(last.order, ["a", "fa", "x"]);
  assert.deepEqual(last.line, { row: 3, indent: false });
});
