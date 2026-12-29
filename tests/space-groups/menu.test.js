import { test } from "node:test";
import assert from "node:assert/strict";
import { menuItems, listMenu, groupMenu } from "../../mods/space-groups/menu.js";
import { buildRows } from "../../mods/space-groups/rows.js";
import { space, list, main, linked, plain, plainFacts, g, READY } from "./fixtures.js";

const SEP = { separator: true };

const setAside = (...spaces) => ({ action: "set-aside", label: "Set aside", spaces });
const bringBack = (...spaces) => ({ action: "bring-back", label: "Bring back", spaces });

function menuFor(spaces, groups, key, facts = plainFacts(spaces), machines = READY, aside = []) {
  const rows = buildRows({ spaces, groups, facts, colors: {}, folded: { groups: [], machines: [] }, machines, aside });
  return menuItems(rows.find((r) => r.key === key), { spaces, groups, facts, machines });
}

test("an ungrouped top-level space in a repository: rename, group items for each group of its machine, worktree, close", () => {
  const spaces = list("a", "b", "c", space("v", { machine: "vps" }));
  const groups = [g("G", ["b"], "red", "Work"), g("V", ["v"], "red", "Remote"), g("H", ["c"], "red", "Blog")];
  const facts = { ...plainFacts(spaces), a: main("/r/a/.git") };
  assert.deepEqual(menuFor(spaces, groups, "space:a", facts), [
    { action: "rename", label: "Rename" },
    setAside("a"),
    SEP,
    { action: "add-to-group", label: 'Add to "Work"', group: "G" },
    { action: "add-to-group", label: 'Add to "Blog"', group: "H" },
    SEP,
    { action: "new-worktree", label: "New worktree" },
    { action: "open-worktree", label: "Open worktree" },
    SEP,
    { action: "close", label: "Close" },
  ]);
});

test("a grouped space: other groups only, and Remove from group", () => {
  const spaces = list("a", "b");
  const groups = [g("G", ["a"], "red", "Work"), g("H", ["b"], "red", "Blog")];
  const items = menuFor(spaces, groups, "space:a");
  assert.deepEqual(items.slice(3, 5), [
    { action: "add-to-group", label: 'Add to "Blog"', group: "H" },
    { action: "remove-from-group", label: "Remove from group" },
  ]);
  assert.ok(!items.some((x) => x.group === "G"));
});

test("a worktree child: no group items, and Remove worktree", () => {
  const spaces = list("a", "fa");
  const facts = { a: main("/r/.git"), fa: linked("/r/.git") };
  assert.deepEqual(menuFor(spaces, [g("G", ["a"])], "space:fa", facts), [
    { action: "rename", label: "Rename" },
    setAside("fa"),
    SEP,
    { action: "new-worktree", label: "New worktree" },
    { action: "open-worktree", label: "Open worktree" },
    { action: "remove-worktree", label: "Remove worktree" },
    SEP,
    { action: "close", label: "Close" },
  ]);
});

test("a space set aside is offered Bring back in place of Set aside, a worktree child too", () => {
  const spaces = list("a", "fa", "b");
  const facts = { a: main("/r/.git"), fa: linked("/r/.git"), b: plain };
  const second = (key) => menuFor(spaces, [], key, facts, READY, ["fa", "b"])[1];
  assert.deepEqual(second("space:a"), setAside("a", "fa"));
  assert.deepEqual(second("space:fa"), bringBack("fa"));
  assert.deepEqual(second("space:b"), bringBack("b"));
});

test("a main checkout's Set aside and Bring back name its worktrees too, whatever each of them is now", () => {
  const spaces = list("a", "f1", "f2", "b");
  const facts = { a: main("/r/.git"), f1: linked("/r/.git"), f2: linked("/r/.git"), b: plain };
  const second = (aside) => menuFor(spaces, [g("G", ["a", "b"])], "space:a", facts, READY, aside)[1];
  assert.deepEqual(second(["f2"]), setAside("a", "f1", "f2"));
  assert.deepEqual(second(["a", "f2"]), bringBack("a", "f1", "f2"));
});

test("a row whose space is gone, or whose machine is gone, gets no menu", () => {
  const spaces = list("a", space("v", { machine: "vps" }));
  const rows = buildRows({ spaces, groups: [], facts: plainFacts(spaces), colors: {}, folded: { groups: [], machines: [] }, machines: READY });
  const later = list("a");
  assert.deepEqual(menuItems(rows.find((r) => r.key === "space:v"), { spaces: later, groups: [], facts: plainFacts(later), machines: READY }), []);
  const closed = list("a", "b");
  const stale = buildRows({ spaces: closed, groups: [], facts: plainFacts(closed), colors: {}, folded: { groups: [], machines: [] }, machines: READY })[1];
  assert.deepEqual(menuItems(stale, { spaces: later, groups: [], facts: plainFacts(later), machines: READY }), []);
});

test("group and machine rows have no item menu (a group row opens the group editor)", () => {
  const spaces = list("a", space("v", { machine: "vps" }));
  assert.deepEqual(menuFor(spaces, [g("G", ["a"])], "group:G"), []);
  assert.deepEqual(menuFor(spaces, [], "machine:vps"), []);
});

test("worktree items only for a space in a git repository, and none while its facts are unknown", () => {
  const spaces = list("a", "b");
  const plainMenu = [
    { action: "rename", label: "Rename" },
    setAside("a"),
    SEP,
    { action: "close", label: "Close" },
  ];
  assert.deepEqual(menuFor(spaces, [], "space:a"), plainMenu);
  const unknown = { b: plain };
  const rows = buildRows({ spaces, groups: [], facts: unknown, colors: {}, folded: { groups: [], machines: [] }, machines: READY });
  assert.deepEqual(menuItems(rows.find((r) => r.key === "space:a"), { spaces, groups: [], facts: unknown, machines: READY }), plainMenu);
  const repo = { a: main("/r/.git"), b: plain };
  assert.ok(menuFor(spaces, [], "space:a", repo).some((x) => x.action === "new-worktree"));
});

test("empty groups are offered to a top-level space of any machine, after its own block's groups, in stored order", () => {
  const spaces = list("app", "feat", "x", "y", space("v", { machine: "vps" }));
  const facts = { ...plainFacts(spaces), app: main("/r/.git"), feat: linked("/r/.git") };
  const groups = [g("E", [], "red", "Empty"), g("H", ["feat"], "red", "Child"), g("G", ["x"], "red", "Work")];
  const added = (key) => menuFor(spaces, groups, key, facts).filter((x) => x.action === "add-to-group").map((x) => x.label);
  assert.deepEqual(added("space:y"), ['Add to "Work"', 'Add to "Empty"', 'Add to "Child"']);
  assert.deepEqual(added("space:x"), ['Add to "Empty"', 'Add to "Child"']);
  assert.deepEqual(added("space:v"), ['Add to "Empty"', 'Add to "Child"']);
  assert.deepEqual(added("space:feat"), []);
});

test("while a machine is not ready, a group storing an id that is not listed is not offered; one storing no id, or only live ones, is", () => {
  const spaces = list("app", "feat", "x");
  const facts = { ...plainFacts(spaces), app: main("/r/.git"), feat: linked("/r/.git") };
  const groups = [g("U", ["r1"], "red", "Remote"), g("E", [], "red", "Empty"), g("H", ["feat"], "red", "Child")];
  const added = (machines) => menuFor(spaces, groups, "space:x", facts, machines).filter((x) => x.action === "add-to-group").map((x) => x.group);
  for (const layout of ["loading", "unavailable"]) assert.deepEqual(added([...READY, { name: "vps", layout }]), ["E", "H"], layout);
  assert.deepEqual(added(READY), ["U", "E", "H"]);
});

test("no item makes a new group from a space", () => {
  const spaces = list("a", "b");
  assert.ok(!menuFor(spaces, [g("G", ["b"])], "space:a").some((x) => x.action === "new-group"));
});

test("the list menu: New space, in a folder to pick, New group, and the default folder", () => {
  const rest = [
    { action: "pick-space", label: "New space in folder…" },
    { action: "new-group", label: "New group" },
    SEP,
    { action: "pick-default", label: "Set default folder…" },
  ];
  assert.deepEqual(listMenu(null, "/home/me"), [{ action: "new-space", label: "New space" }, ...rest]);
  assert.deepEqual(listMenu("/home/me/dev", "/home/me"), [
    { action: "new-space", label: "New space", folder: "/home/me/dev", hint: "~/dev" }, ...rest,
  ]);
});

test("a group's items make a space in it: in the default folder, or in one to pick", () => {
  const pick = { action: "pick-space-in", label: "New space in folder…", group: "G" };
  assert.deepEqual(groupMenu("G", null, null, "/home/me"), [{ action: "new-space-in", label: "New space", group: "G" }, pick]);
  assert.deepEqual(groupMenu("G", null, "/home/me/dev", "/home/me"), [
    { action: "new-space-in", label: "New space", group: "G", hint: "~/dev" }, pick,
  ]);
});

test("a group on another computer gets New space only: the default folder and the picker are this computer's", () => {
  assert.deepEqual(groupMenu("G", "vps", "/home/me/dev", "/home/me"), [{ action: "new-space-in", label: "New space", group: "G" }]);
});
