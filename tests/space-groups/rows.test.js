import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRows, markFor, mostUrgent, LOCAL_NAME } from "../../mods/space-groups/rows.js";
import { space, list, main, linked, plain, plainFacts, g, NONE, READY } from "./fixtures.js";

const rows = (spaces, more = {}) =>
  buildRows({ spaces, groups: [], facts: plainFacts(spaces), colors: {}, folded: NONE, machines: READY, ...more });
const keys = (rs) => rs.map((r) => r.key);
const HIDDEN = list("app", "feat", "x");
const HIDDEN_FACTS = { app: main("/r/.git"), feat: linked("/r/.git"), x: plain };

test("the mark is the first character in upper case, or a leading emoji", () => {
  assert.equal(markFor("mikro-orm"), "M");
  assert.equal(markFor("[ACME] app"), "[");
  assert.equal(markFor("éclair"), "É");
  assert.equal(markFor("🚀 launch"), "🚀");
  assert.equal(markFor("👩‍💻 pairing"), "👩‍💻");
  assert.equal(markFor("한글"), "한");
  assert.equal(markFor(""), "");
});

test("a flag, a variation selector, a skin tone and ZWJ-joined parts stay one emoji mark", () => {
  assert.equal(markFor("🇰🇷 seoul"), "🇰🇷");
  assert.equal(markFor("☀️ summer"), "☀️");
  assert.equal(markFor("👍🏽 ok"), "👍🏽");
  assert.equal(markFor("👩🏽‍💻 pairing"), "👩🏽‍💻");
  assert.equal(markFor("❤️‍🔥 hot"), "❤️‍🔥");
  assert.equal(markFor("𝒜lpha"), "𝒜");
});

// Herdr runs mods in QuickJS-ng, which has no Intl.
test("rows.js loads and marks names without Intl", async () => {
  const saved = globalThis.Intl;
  delete globalThis.Intl;
  try {
    const fresh = await import("../../mods/space-groups/rows.js?no-intl");
    assert.equal(fresh.markFor("mikro"), "M");
    assert.equal(fresh.markFor("🇰🇷 seoul"), "🇰🇷");
    assert.equal(fresh.markFor("👩🏽‍💻 pairing"), "👩🏽‍💻");
  } finally {
    globalThis.Intl = saved;
  }
});

test("mostUrgent: blocked > done > working > idle, null when none", () => {
  assert.equal(mostUrgent(["idle", "working", null]), "working");
  assert.equal(mostUrgent(["working", "done"]), "done");
  assert.equal(mostUrgent(["done", "blocked", "idle"]), "blocked");
  assert.equal(mostUrgent([null, "idle"]), "idle");
  assert.equal(mostUrgent([null]), null);
  assert.equal(mostUrgent([]), null);
});

test("a worktree's row says so, also when its main checkout is not open to hang from", () => {
  const facts = { app: main("/r/.git"), feat: linked("/r/.git"), x: linked("/other/.git") };
  assert.deepEqual(rows(HIDDEN, { facts }).map((r) => [r.id, r.linked, r.child]), [["app", false, false], ["feat", true, true], ["x", true, false]]);
  assert.equal(rows(list("new"), { facts: {} })[0].linked, false, "git has not answered yet");
});

test("one row per space with what the row shows", () => {
  const spaces = list(
    space("a", { name: "alpha", branch: "main", active: true, status: "working" }),
    space("b", { name: "beta" }),
  );
  const facts = { a: { ...main("/r/.git"), ahead: 2, behind: 0, changed: 3 }, b: plain };
  const out = buildRows({ spaces, groups: [], facts, colors: { a: "#112233", b: "ansi4" }, folded: NONE, machines: READY });
  assert.deepEqual(out, [
    {
      kind: "space", key: "space:a", id: "a", machine: null, entry: 0, name: "alpha", title: "alpha", mark: "A", branch: "main",
      changed: 3, ahead: 2, behind: 0, active: true, status: "working", color: "#112233", child: false, linked: false, parent: null,
      group: null, groupColor: null, draggable: true, aside: false,
    },
    {
      kind: "space", key: "space:b", id: "b", machine: null, entry: 1, name: "beta", title: "beta", mark: "B", branch: null,
      changed: null, ahead: null, behind: null, active: false, status: null, color: "ansi4", child: false, linked: false, parent: null,
      group: null, groupColor: null, draggable: true, aside: false,
    },
  ]);
});

test("an unnamed worktree's row is titled by the branch git gave, and keeps its name", () => {
  const spaces = list(space("app"), space("w", { name: "app" }), space("n", { name: "Login", named: true }));
  const facts = { app: main("/r/.git"), w: { ...linked("/r/.git"), branch: "fix/a" }, n: { ...linked("/r/.git"), branch: "fix/b" } };
  const out = buildRows({ spaces, groups: [], facts, colors: {}, folded: NONE, machines: READY });
  assert.deepEqual(out.map((r) => [r.title, r.name]), [["app", "app"], ["fix/a", "app"], ["Login", "Login"]]);
});

test("a space row says whether its space is set aside, a worktree child by its own id", () => {
  const out = rows(HIDDEN, { facts: HIDDEN_FACTS, aside: ["feat", "gone"] });
  assert.deepEqual(out.map((r) => [r.id, r.aside]), [["app", false], ["feat", true], ["x", false]]);
  assert.deepEqual(rows(HIDDEN, { facts: HIDDEN_FACTS }).map((r) => r.aside), [false, false, false]);
});

test("ahead and behind are null while git facts are unknown, and a missing color is null", () => {
  const [row] = buildRows({ spaces: list("a"), groups: [], facts: {}, colors: {}, folded: NONE, machines: READY });
  assert.equal(row.ahead, null);
  assert.equal(row.behind, null);
  assert.equal(row.color, null);
});

test("worktree children come right after their parent, not draggable", () => {
  const spaces = list("feat", "x", "app");
  const facts = { feat: linked("/r/.git"), x: plain, app: main("/r/.git") };
  const out = rows(spaces, { facts });
  assert.deepEqual(keys(out), ["space:x", "space:app", "space:feat"]);
  assert.deepEqual(out.map((r) => [r.child, r.parent, r.draggable, r.entry]),
    [[false, null, true, 0], [false, null, true, 1], [true, "app", false, 1]]);
});

test("a group row, then its members and their children, carrying the group's color", () => {
  const spaces = list("a", "x", "b", "fa");
  const facts = { ...plainFacts(spaces), a: main("/r/.git"), fa: linked("/r/.git") };
  const out = rows(spaces, { facts, groups: [g("G", ["b", "a"], "cyan", "Work")] });
  assert.deepEqual(keys(out), ["group:G", "space:a", "space:fa", "space:b", "space:x"]);
  assert.deepEqual(out[0], {
    kind: "group", key: "group:G", group: "G", machine: null, entry: 0, name: "Work", color: "cyan",
    folded: false, count: 3, status: null, current: false, draggable: true, empty: false,
  });
  assert.deepEqual(out.slice(1).map((r) => [r.group, r.groupColor, r.entry]),
    [["G", "cyan", 0], ["G", "cyan", 0], ["G", "cyan", 1], [null, null, 2]]);
});

test("a folded group shows only its row, with the count and the most urgent status of what it hides", () => {
  const spaces = list(space("a", { status: "working" }), space("fa", { status: "blocked" }), space("b", { status: "done" }), space("x"));
  const facts = { ...plainFacts(spaces), a: main("/r/.git"), fa: linked("/r/.git") };
  const out = rows(spaces, { facts, groups: [g("G", ["a", "b"])], folded: { groups: ["G"], machines: [] } });
  assert.deepEqual(keys(out), ["group:G", "space:x"]);
  assert.equal(out[0].folded, true);
  assert.equal(out[0].count, 3);
  assert.equal(out[0].status, "blocked");
  assert.equal(out[0].current, false);
});

test("a folded group holding the active space is current; an unfolded one is not", () => {
  const spaces = list(space("a"), space("fa", { active: true }), space("x"));
  const facts = { ...plainFacts(spaces), a: main("/r/.git"), fa: linked("/r/.git") };
  const groups = [g("G", ["a"])];
  assert.equal(rows(spaces, { facts, groups, folded: { groups: ["G"], machines: [] } })[0].current, true);
  assert.equal(rows(spaces, { facts, groups })[0].current, false);
});

test("no machine headers while every space is on this computer", () => {
  assert.ok(rows(list("a", "b")).every((r) => r.kind === "space"));
});

test("machine headers when a space lives elsewhere; a folded machine shows only its header", () => {
  const spaces = list(space("a"), space("v1", { machine: "vps" }), space("v2", { machine: "vps" }));
  const out = rows(spaces);
  assert.deepEqual(keys(out), ["machine:", "space:a", "machine:vps", "space:v1", "space:v2"]);
  assert.deepEqual(out[0], { kind: "machine", key: "machine:", machine: null, name: LOCAL_NAME, folded: false, count: 1 });
  assert.equal(LOCAL_NAME, "This computer");
  assert.deepEqual(out[2], { kind: "machine", key: "machine:vps", machine: "vps", name: "vps", folded: false, count: 2 });
  const folded = rows(spaces, { folded: { groups: [], machines: ["vps"] } });
  assert.deepEqual(keys(folded), ["machine:", "space:a", "machine:vps"]);
  assert.equal(folded[2].folded, true);
  const local = rows(spaces, { folded: { groups: [], machines: [null] } });
  assert.deepEqual(keys(local), ["machine:", "machine:vps", "space:v1", "space:v2"]);
});

test("the rail uses the same rows: a folded group is one cell with its count, members carry the group's color", () => {
  const spaces = list("a", "b", "c");
  const groups = [g("G", ["a", "b"], "magenta"), g("H", ["c"], "green")];
  const out = rows(spaces, { groups, folded: { groups: ["H"], machines: [] } });
  assert.deepEqual(out.map((r) => [r.kind, r.folded ?? null, r.count ?? null, r.groupColor ?? r.color]),
    [["group", false, 2, "magenta"], ["space", null, null, "magenta"], ["space", null, null, "magenta"], ["group", true, 1, "green"]]);
});

test("a space row shows the branch git gave for its folder, else the one Herdr reports", () => {
  const spaces = list(space("a", { branch: null }), space("b", { branch: "dev" }), space("c", { branch: "x" }));
  const facts = { a: { ...main("/r/a/.git"), branch: "adaptive" }, b: main("/r/b/.git"), c: { ...main("/r/c/.git"), branch: null } };
  const rows = buildRows({ spaces, groups: [], facts, colors: {}, folded: { groups: [], machines: [] }, machines: READY });
  assert.deepEqual(rows.map((r) => r.branch), ["adaptive", "dev", null]);
});

test("a group none of whose members is top-level is an empty group at the end, folded or not, and its member is drawn under its parent", () => {
  for (const folded of [NONE, { groups: ["H"], machines: [] }]) {
    const out = rows(HIDDEN, { facts: HIDDEN_FACTS, groups: [g("H", ["feat"], "cyan")], folded });
    assert.deepEqual(keys(out), ["space:app", "space:feat", "space:x", "group:H"]);
    assert.deepEqual(out.slice(0, 3).map((r) => [r.group, r.groupColor]), [[null, null], [null, null], [null, null]]);
    assert.equal(out[3].empty, true);
    assert.equal(out[3].folded, false);
  }
});

test("empty groups come after the last machine's block, folded or not, in stored order, as rows with a count of 0", () => {
  const spaces = list(space("a"), space("v", { machine: "vps" }));
  const groups = [g("E", [], "green", "Later"), g("G", ["a"]), g("F", ["gone"], "cyan", "Idle")];
  const out = rows(spaces, { groups, folded: { groups: [], machines: ["vps"] } });
  assert.deepEqual(keys(out), ["machine:", "group:G", "space:a", "machine:vps", "group:E", "group:F"]);
  assert.deepEqual(out[4], {
    kind: "group", key: "group:E", group: "E", name: "Later", color: "green",
    folded: false, count: 0, status: null, current: false, draggable: true, empty: true,
  });
  assert.deepEqual(keys(rows(list("a"), { groups: [g("E", [])] })), ["space:a", "group:E"]);
});

test("while a machine is not ready, a group storing an id that is not listed is drawn nowhere; one storing no id, or only live ones, is", () => {
  const groups = [g("U", ["r1"]), g("E", []), g("H", ["feat"], "cyan")];
  for (const layout of ["loading", "unavailable"]) {
    const machines = [...READY, { name: "vps", layout }];
    assert.deepEqual(keys(rows(HIDDEN, { facts: HIDDEN_FACTS, groups, machines })), ["space:app", "space:feat", "space:x", "group:E", "group:H"]);
  }
  assert.deepEqual(keys(rows(HIDDEN, { facts: HIDDEN_FACTS, groups })), ["space:app", "space:feat", "space:x", "group:U", "group:E", "group:H"]);
});

test("while no space is listed nothing is drawn, empty groups included", () => {
  assert.deepEqual(rows([], { groups: [g("E", []), g("G", ["a"])] }), []);
});

test("a group on another machine is drawn in that machine's block, and folds away with it", () => {
  const spaces = list(space("a"), space("v1", { machine: "vps" }), space("v2", { machine: "vps" }));
  const groups = [g("V", ["v2", "v1"], "green", "Remote")];
  const out = rows(spaces, { groups });
  assert.deepEqual(keys(out), ["machine:", "space:a", "machine:vps", "group:V", "space:v1", "space:v2"]);
  assert.deepEqual([out[3].machine, out[3].name, out[3].count], ["vps", "Remote", 2]);
  assert.deepEqual(out.slice(4).map((r) => [r.machine, r.group, r.groupColor]), [["vps", "V", "green"], ["vps", "V", "green"]]);
  const folded = rows(spaces, { groups, folded: { groups: [], machines: ["vps"] } });
  assert.deepEqual(keys(folded), ["machine:", "space:a", "machine:vps"]);
});

const placed = (group, before, after) => ({ ...group, place: { before, after } });

test("an empty group with a place is drawn at its seat, as a row of that block that can be dragged", () => {
  const out = rows(list("a", "b", "c"), { groups: [g("G", ["c"]), placed(g("E", [], "green", "Later"), "b", "a"), g("F", [])] });
  assert.deepEqual(keys(out), ["space:a", "group:E", "space:b", "group:G", "space:c", "group:F"]);
  assert.deepEqual(out[1], {
    kind: "group", key: "group:E", group: "E", name: "Later", color: "green",
    folded: false, count: 0, status: null, current: false, draggable: true, empty: true, machine: null, entry: 1,
  });
  assert.deepEqual(out.filter((r) => r.kind !== "group" || !r.empty).map((r) => r.entry), [0, 2, 3, 3], "entries count the seat");
  assert.equal(out[5].entry, undefined, "one with no place is in no block");
});

test("a seat is not counted as a space of its machine, and folds away with it", () => {
  const spaces = list(space("a"), space("v", { machine: "vps" }));
  const groups = [placed(g("E", []), "v", null)];
  const out = rows(spaces, { groups });
  assert.deepEqual(keys(out), ["machine:", "space:a", "machine:vps", "group:E", "space:v"]);
  assert.deepEqual([out[2].count, out[3].machine], [1, "vps"]);
  assert.deepEqual(keys(rows(spaces, { groups, folded: { groups: [], machines: ["vps"] } })), ["machine:", "space:a", "machine:vps"]);
});
