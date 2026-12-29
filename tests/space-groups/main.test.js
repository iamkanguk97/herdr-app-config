import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mount, ids } from "../fake/space-groups.js";
import { host, reset } from "../fake/herdr.js";
import { space, list } from "./fixtures.js";
import { RETRY_AFTER } from "../../mods/space-groups/asking.js";
import { BUDGET } from "../../mods/space-groups/order.js";
import { listMenu, groupMenu } from "../../mods/space-groups/menu.js";
import { menuSize, editorSize, LIST_WIDTH, MARK_DARK, ASIDE_OPACITY } from "../../mods/space-groups/view.js";
import { element } from "../fake/gpui-kit.js";

const GROUPS = "space-groups.groups";
const COLORS = "space.colors";
const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const repo = (folder, common = `${folder}/.git`, counts = "0\t0") => {
  host.git[folder] = { toplevel: ok(folder), common: ok(common), counts: ok(counts) };
};
const moves = () => host.runs.filter(([name]) => name === "space.move");
const writesOf = (key) => host.writes.filter(([k]) => k === key);
const rowIds = (view) => ids(view.tree()).filter((id) => id.startsWith("row:"));
const texts = (el, out = []) => {
  if (typeof el === "string") out.push(el);
  else if (el && typeof el === "object") for (const kid of el.kids) texts(kid, out);
  return out;
};
const below = (el, out = []) => {
  for (const kid of el.kids) {
    if (!kid || typeof kid !== "object") continue;
    out.push(kid);
    below(kid, out);
  }
  return out;
};
const arg = (el, name) => el.calls.find(([key]) => key === name)?.[1];
const holding = (el, text) => below(el).find((kid) => kid.kids.includes(text));
const ROWS_BOX = { x: 0, y: 36, width: 240, height: 400 };
const ROW_BOX = { x: 8, y: 0, width: 224, height: 30 };

const HOUR = 3_600_000;
const iconSrc = (name) => {
  const path = `mods/space-groups/icons/${name}.svg`;
  assert.ok(existsSync(new URL(`../../${path}`, import.meta.url)), path);
  return path;
};
const statusOf = (view, id) => {
  const [first] = below(view.find(`row:space:${id}`)).filter((el) => arg(el, "size") === 14);
  return { src: first.src, color: arg(first, "text_color"), turns: arg(first, "spin") !== undefined };
};
const UNSEEN = { src: iconSrc("done"), color: "<done>", turns: false };
const SEEN = { src: iconSrc("done"), color: "<dim>", turns: false };
const RESTING = { src: iconSrc("idle"), color: "<dim>", turns: false };

// One space "a" whose only agent changed to `status` at `since`.
function report(status, since = Date.now()) {
  host.spaces = list(space("a", { status }));
  host.agents = [{ pane: "p", space: "a", status, since }];
  host.changed();
}

function scene(spaces, groups) {
  reset({});
  localStorage.clear();
  host.spaces = spaces;
  if (groups) host.shared[GROUPS] = groups;
}

async function dragOnto(view, from, onto, half, release = { x: 40, y: 10 }) {
  await view.fire(`row:${from}`, "on_mouse_down", "left", { position: { x: 40, y: 200 } });
  await view.fire("rows", "on_window_mouse_move", {
    position: { x: 40, y: 150 }, local_position: { x: 40, y: 114 }, bounds: ROWS_BOX, pressed_button: "left",
  });
  await view.fire(`row:${onto}`, "on_mouse_move", {
    position: { x: 40, y: 50 }, local_position: { x: 30, y: half === "upper" ? 5 : 25 }, bounds: ROW_BOX,
  });
  if (release) await view.fire("rows", "on_window_mouse_up", "left", { position: release, local_position: release, bounds: ROWS_BOX });
}

test("mounted with a handful of spaces it draws each, with its group and its worktree child", async () => {
  scene(list(space("a", { active: true }), "b", "c", "d", "e"), [{ id: "G", name: "Work", color: "blue", spaces: ["b", "c"] }]);
  repo("/work/a");
  repo("/work/d", "/work/a/.git");
  const view = mount();
  await view.advance(100);
  assert.deepEqual(rowIds(view), ["row:space:a", "row:space:d", "row:group:G", "row:space:b", "row:space:c", "row:space:e"]);
  assert.ok(view.find("line:space:b"), "a member carries the group's line");
});

test("a space row starts with its name, and only the rail, which shows no names, draws the letter mark", async () => {
  scene(list(space("a", { name: "alpha" }), space("b", { name: "beta" }), space("w", { name: "tree" })), [{ id: "G", name: "Work", color: "blue", spaces: ["b"] }]);
  repo("/work/a");
  repo("/work/w", "/work/a/.git");
  const view = mount();
  await view.advance(100);
  assert.deepEqual(texts(view.find("row:space:a")), ["alpha"]);
  assert.deepEqual(texts(view.find("row:space:b")), ["beta"]);
  await view.fire("space-groups", "on_size_change", { width: 120, height: 600 });
  assert.deepEqual(texts(view.find("row:space:a")), ["A"]);
  assert.deepEqual(texts(view.find("row:space:b")), ["B"]);
});

test("a space row starts with its agents' status: gray at rest, in the status color otherwise, and only work turns", async () => {
  scene(list(
    space("a", { status: "idle" }), space("w", { status: "blocked" }), space("b", { status: "working" }), space("c", { status: "done" }), "e",
  ), [{ id: "G", name: "Work", color: "blue", spaces: ["b"] }]);
  repo("/work/a");
  repo("/work/w", "/work/a/.git");
  const view = mount();
  await view.advance(100);
  const status = (id) => statusOf(view, id);
  const src = iconSrc;
  assert.deepEqual(status("a"), { src: src("idle"), color: "<dim>", turns: false });
  assert.deepEqual(status("w"), { src: src("blocked"), color: "<blocked>", turns: false }, "a worktree shows its status too");
  assert.deepEqual(status("b"), { src: src("working"), color: "<working>", turns: true }, "in a group as well");
  assert.deepEqual(status("c"), { src: src("done"), color: "<done>", turns: false });
  assert.deepEqual(status("e"), { src: src("terminal"), color: "<dim>", turns: false }, "without an agent it is a terminal");
  const dots = ["a", "w", "b", "c", "e"].flatMap((id) => below(view.find(`row:space:${id}`)).filter((el) => arg(el, "size") === 6));
  assert.deepEqual(dots, [], "the status is not repeated at the end of the row");
});

test("finished work the person has looked at keeps its badge in gray for an hour, then the space is at rest", async () => {
  scene([]);
  report("done", Date.now() - 5 * HOUR);
  const view = mount();
  await view.advance(100);
  assert.deepEqual(statusOf(view, "a"), UNSEEN);
  report("idle", Date.now() - 5 * HOUR);
  view.render();
  assert.deepEqual(statusOf(view, "a"), SEEN, "at once, with no rest in between");
  await view.advance(HOUR - 1000);
  assert.deepEqual(statusOf(view, "a"), SEEN);
  await view.advance(2000);
  assert.deepEqual(statusOf(view, "a"), RESTING);
});

test("the layout's option sets how long the gray badge stays, and a change applies at once", async () => {
  scene([]);
  host.options = { finished_mark: "30m" };
  report("working");
  const view = mount();
  await view.advance(100);
  report("idle");
  await view.advance(HOUR / 4);
  assert.deepEqual(statusOf(view, "a"), SEEN);
  host.options = { finished_mark: "off" };
  host.changed();
  await view.advance(100);
  assert.deepEqual(statusOf(view, "a"), RESTING);
  host.options = { finished_mark: "30m" };
  host.changed();
  await view.advance(HOUR / 4 - 1000);
  assert.deepEqual(statusOf(view, "a"), SEEN);
  await view.advance(2000);
  assert.deepEqual(statusOf(view, "a"), RESTING);
});

test("the gray badge is still there after the sidebar was hidden, with the time it had left", async () => {
  scene([]);
  report("done", Date.now() - 5 * HOUR);
  const before = mount();
  await before.advance(100);
  report("idle", Date.now() - 5 * HOUR);
  await before.advance(HOUR / 2);
  const view = mount();
  await view.advance(100);
  assert.deepEqual(statusOf(view, "a"), SEEN);
  await view.advance(HOUR / 2);
  assert.deepEqual(statusOf(view, "a"), RESTING);
});

test("an agent started while the list is shown is at rest until it has finished something", async () => {
  scene(list("a"));
  const view = mount();
  await view.advance(100);
  report("idle");
  await view.advance(100);
  assert.deepEqual(statusOf(view, "a"), RESTING);
});

test("a line leads from a main checkout's status to each of its worktrees, and on past all but the last", async () => {
  scene(list("a", "v", "w", "b", "c"), [{ id: "G", name: "Work", color: "blue", spaces: ["b"] }]);
  repo("/work/a");
  repo("/work/v", "/work/a/.git");
  repo("/work/w", "/work/a/.git");
  repo("/work/b");
  repo("/work/c", "/work/b/.git");
  const view = mount();
  await view.advance(100);
  assert.deepEqual(rowIds(view), ["row:space:a", "row:space:v", "row:space:w", "row:group:G", "row:space:b", "row:space:c"]);
  const branches = ids(view.tree()).filter((id) => /^(branch|trunk):/.test(id));
  assert.deepEqual(branches, ["branch:space:v", "trunk:space:v", "branch:space:w", "branch:space:c"]);
  const middle = (id) => arg(view.find(`row:space:${id}`), "pl") + 7;
  assert.equal(arg(view.find("branch:space:v"), "left"), middle("a"));
  assert.equal(arg(view.find("trunk:space:v"), "left"), middle("a"));
  assert.equal(arg(view.find("branch:space:c"), "left"), middle("b"));
  const end = arg(view.find("branch:space:c"), "left") + arg(view.find("branch:space:c"), "w");
  assert.ok(end < arg(view.find("row:space:c"), "pl"), "it stops short of the worktree's own icon");
});

test("a member's status is as far from the group's line as from its name, and a worktree sits further in", async () => {
  scene(list("a", "b", "w"), [{ id: "G", name: "Work", color: "blue", spaces: ["b"] }]);
  repo("/work/b");
  repo("/work/w", "/work/b/.git");
  const view = mount();
  await view.advance(100);
  const left = (id) => arg(view.find(id), "pl");
  const line = view.find("line:space:b");
  assert.equal(left("row:space:b") - (arg(line, "left") + arg(line, "w")), arg(view.find("row:space:b"), "gap"));
  assert.ok(left("row:space:a") < left("row:space:b"));
  assert.ok(left("row:space:b") < left("row:space:w"));
});

const SHADES = { foreground: "#eeeeef", chrome: "#16191d", dim: "#6f7175" };
const nameOf = (view, id) => {
  const el = holding(view.find(`row:space:${id}`), id);
  return { bold: el.calls.some(([key]) => key === "font_bold"), color: arg(el, "text_color") };
};
const MAIN_NAME = { bold: true, color: "#eeeeef" };
const WORKTREE_NAME = { bold: false, color: "#b2b2b4" };
const dividers = (view) => ids(view.tree()).filter((id) => id.startsWith("divider:"));

test("a main space's name is bold and a worktree's is dimmed, also when its main space is closed", async () => {
  scene(list("a", space("v", { named: true }), "b", space("w", { named: true })));
  host.theme = SHADES;
  repo("/work/a");
  repo("/work/v", "/work/a/.git");
  repo("/work/w", "/work/closed/.git");
  const view = mount();
  await view.advance(100);
  assert.deepEqual(nameOf(view, "a"), MAIN_NAME);
  assert.deepEqual(nameOf(view, "v"), WORKTREE_NAME);
  assert.deepEqual(nameOf(view, "b"), MAIN_NAME, "a space without worktrees is a main space");
  assert.deepEqual(nameOf(view, "w"), WORKTREE_NAME);
});

test("a worktree set aside is faded once, not dimmed as well", async () => {
  scene(list("a", space("v", { named: true })));
  host.theme = SHADES;
  host.shared["space-groups.aside"] = ["v"];
  repo("/work/a");
  repo("/work/v", "/work/a/.git");
  const view = mount();
  await view.advance(100);
  assert.deepEqual(nameOf(view, "v"), { bold: false, color: "#eeeeef" });
  assert.equal(arg(holding(view.find("row:space:v"), "v"), "opacity"), ASIDE_OPACITY);
});

test("a line in a gap of its own shows where a main space's worktrees end, and nowhere else", async () => {
  scene(list("a", "v", "b", "c", "d", "w", "e"), [{ id: "G", name: "Work", color: "blue", spaces: ["d"] }]);
  host.theme = SHADES;
  repo("/work/a");
  repo("/work/v", "/work/a/.git");
  repo("/work/d");
  repo("/work/w", "/work/d/.git");
  const view = mount();
  await view.advance(100);
  assert.deepEqual(rowIds(view), ["a", "v", "b", "c", "group:G", "d", "w", "e"].map((id) => `row:${id.includes(":") ? id : `space:${id}`}`));
  assert.deepEqual(dividers(view), ["divider:space:b", "divider:space:e"], "not between b and c, nor above a group's own row");
  assert.equal(view.find("rows").kids.length, 8, "it is part of a row: the list scrolls to a row by its place among the children");
  const row = view.find("row:space:b");
  const line = view.find("divider:space:b");
  assert.equal(arg(row, "mt"), 9);
  assert.deepEqual([arg(line, "top"), arg(line, "h")], [-5, 1], "in the middle of the gap");
  assert.deepEqual([arg(line, "left"), arg(line, "right")], [arg(row, "pl"), arg(row, "pr")], "as wide as what the row shows");
  assert.equal(arg(line, "bg"), "#47494d");
  assert.equal(arg(view.find("row:space:c"), "mt"), undefined);
});

test("between two main spaces of one group, the group's line runs on through the gap", async () => {
  scene(list("a", "v", "b"), [{ id: "G", name: "Work", color: "blue", spaces: ["a", "b"] }]);
  repo("/work/a");
  repo("/work/v", "/work/a/.git");
  const view = mount();
  await view.advance(100);
  assert.deepEqual(dividers(view), ["divider:space:b"]);
  assert.equal(arg(view.find("line:space:b"), "top"), -arg(view.find("row:space:b"), "mt"));
  assert.equal(arg(view.find("divider:space:b"), "left"), arg(view.find("row:space:b"), "pl"));
});

test("while dragging, the drop line takes the place of the line between two main spaces", async () => {
  scene(list("a", "v", "b", "c"));
  repo("/work/a");
  repo("/work/v", "/work/a/.git");
  const view = mount();
  await view.advance(100);
  const at = arg(view.find("divider:space:b"), "top");
  await dragOnto(view, "space:c", "space:b", "upper", null);
  assert.equal(arg(view.find("drop:space:b"), "top"), at);
  assert.deepEqual(dividers(view), []);
  await dragOnto(view, "space:c", "space:a", "upper", null);
  assert.equal(arg(view.find("drop:space:a"), "top"), -1);
  assert.deepEqual(dividers(view), ["divider:space:b"]);
});

test("the rail has no line between main spaces", async () => {
  scene(list("a", "v", "b"));
  repo("/work/a");
  repo("/work/v", "/work/a/.git");
  const view = mount();
  await view.advance(100);
  await view.fire("space-groups", "on_size_change", { width: 120, height: 600 });
  assert.deepEqual(rowIds(view), ["row:space:a", "row:space:v", "row:space:b"]);
  assert.deepEqual(dividers(view), []);
});

test("below 160 px it draws the rail, where rows cannot be dragged", async () => {
  scene(list("a", "b"));
  const view = mount();
  await view.advance(50);
  assert.ok(view.find("row:space:a").calls.some(([k, b]) => k === "on_mouse_down" && b === "left"));
  await view.fire("space-groups", "on_size_change", { width: 120, height: 600 });
  assert.deepEqual(rowIds(view), ["row:space:a", "row:space:b"]);
  assert.ok(!view.find("row:space:a").calls.some(([k, b]) => k === "on_mouse_down" && b === "left"));
  assert.ok(view.find("row:space:a").calls.some(([k, text]) => k === "tooltip" && text === "a"));
});

test("space.move goes out once for an out-of-order list and is not repeated on the next render", async () => {
  scene(list("a", "x", "b"), [{ id: "G", name: "G", color: "red", spaces: ["a", "b"] }]);
  const view = mount();
  await view.advance(50);
  assert.deepEqual(moves(), [["space.move", { id: "b", index: 2 }]]);
  view.render();
  await view.advance(10);
  view.render();
  await view.advance(10);
  assert.equal(moves().length, 1);
  await view.advance(1000);
  assert.equal(moves().length, 2, "Herdr did not apply it, so it is sent once more after a second");
});

test("once Herdr applies the moves, nothing more is sent", async () => {
  scene(list("a", "x", "b"), [{ id: "G", name: "G", color: "red", spaces: ["a", "b"] }]);
  host.applyMoves = true;
  const view = mount();
  await view.advance(5000);
  assert.deepEqual(moves(), [["space.move", { id: "b", index: 2 }]]);
  assert.deepEqual(host.spaces.map((s) => s.id), ["a", "b", "x"]);
});

test("a space whose git cannot be asked holds the order back only until its retry has failed too", async () => {
  scene(list("a", "x", "b"), [{ id: "G", name: "G", color: "red", spaces: ["a", "b"] }]);
  host.git["/work/x"] = "unreachable";
  const view = mount();
  await view.advance(50);
  assert.deepEqual(moves(), []);
  await view.advance(RETRY_AFTER);
  assert.deepEqual(moves(), [["space.move", { id: "b", index: 2 }]]);
});

test("shared state is written only when it changes", async () => {
  scene(list("a", "b"), [{ id: "G", name: "G", color: "red", spaces: ["a"] }]);
  const view = mount();
  await view.advance(100);
  assert.equal(writesOf(COLORS).length, 1);
  assert.deepEqual(Object.keys(host.shared[COLORS]).sort(), ["a", "b"]);
  for (let i = 0; i < 3; i++) {
    view.render();
    await view.advance(2000);
  }
  assert.equal(host.writes.length, 1);
});

test("nothing is pruned, recolored or moved while the list is empty", async () => {
  scene([], [{ id: "G", name: "G", color: "red", spaces: ["a", "b"] }]);
  host.shared[COLORS] = { a: "#112233", b: "ansi3" };
  const view = mount();
  await view.advance(3000);
  view.render();
  await view.advance(3000);
  assert.deepEqual(host.writes, []);
  assert.deepEqual(host.runs, []);
});

test("nothing is pruned or moved while another machine is still loading", async () => {
  scene(list("a", "x", space("r", { machine: "vps" })), [{ id: "G", name: "G", color: "red", spaces: ["a", "gone"] }]);
  host.machines = [{ name: null, layout: "ready" }, { name: "vps", layout: "loading" }];
  const view = mount();
  await view.advance(3000);
  assert.deepEqual(writesOf(GROUPS), []);
  assert.deepEqual(moves(), []);
  host.machines = [{ name: null, layout: "ready" }, { name: "vps", layout: "ready" }];
  view.render();
  await view.advance(100);
  assert.deepEqual(writesOf(GROUPS), [[GROUPS, [{ id: "G", name: "G", color: "red", spaces: ["a"] }]]]);
});

test("ahead and behind are asked again slowly, and only while the window can be seen", async () => {
  scene(list("a"));
  repo("/work/a");
  const view = mount();
  await view.advance(100);
  const counts = () => host.execs.filter(([, args]) => args.includes("--count")).length;
  const first = counts();
  await view.advance(30_000);
  assert.equal(counts(), first + 1);
  host.window.visible = false;
  await view.advance(30_000);
  await view.advance(60_000);
  assert.equal(counts(), first + 1);
  host.window.visible = true;
  await view.advance(30_000);
  assert.equal(counts(), first + 2, "asked again soon after the window is back, though nothing redrew the list");
});

test("dragging a row onto the upper half of another moves it there, and the row does not snap back", async () => {
  scene(list("a", "b", "c"));
  const view = mount();
  await view.advance(50);
  await dragOnto(view, "space:c", "space:a", "upper", null);
  assert.ok(view.find("drop:space:a"), "the drop line shows above a");
  await view.fire("rows", "on_window_mouse_up", "left", { position: { x: 40, y: 10 }, local_position: { x: 40, y: 10 }, bounds: ROWS_BOX });
  assert.deepEqual(moves(), [["space.move", { id: "c", index: 1 }]]);
  assert.deepEqual(rowIds(view), ["row:space:c", "row:space:a", "row:space:b"]);
  assert.equal(view.find("drop:space:a"), null);
});

test("dragging into a group joins it, dragging out leaves it", async () => {
  scene(list("a", "b", "c"), [{ id: "G", name: "G", color: "red", spaces: ["a", "b"] }]);
  const view = mount();
  await view.advance(50);
  await dragOnto(view, "space:c", "space:b", "lower");
  assert.deepEqual(host.shared[GROUPS], [{ id: "G", name: "G", color: "red", spaces: ["a", "b", "c"] }]);
  await dragOnto(view, "space:a", "space:c", "lower");
  await view.advance(10);
  assert.deepEqual(host.shared[GROUPS][0].spaces.sort(), ["a", "b", "c"]);
  await dragOnto(view, "space:b", "group:G", "upper");
  assert.deepEqual(host.shared[GROUPS][0].spaces.sort(), ["a", "c"]);
});

test("a drop outside the list, or Escape, cancels the drag", async () => {
  scene(list("a", "b", "c"));
  const view = mount();
  await view.advance(50);
  await dragOnto(view, "space:c", "space:a", "upper", { x: 400, y: 10 });
  assert.deepEqual(moves(), []);
  await dragOnto(view, "space:c", "space:a", "upper", null);
  await view.fire("space-groups", "on_key_down", { key: "escape", keystroke: "escape" });
  assert.equal(view.find("drop:space:a"), null);
  assert.equal(view.find("rows").calls.some(([k]) => k === "on_window_mouse_up"), false);
  assert.deepEqual(moves(), []);
});

test("a click stays a click: a press that hardly moves selects the space", async () => {
  scene(list("a", "b"));
  const view = mount();
  await view.advance(50);
  await view.fire("row:space:b", "on_mouse_down", "left", { position: { x: 40, y: 60 } });
  await view.fire("rows", "on_window_mouse_move", {
    position: { x: 41, y: 61 }, local_position: { x: 41, y: 25 }, bounds: ROWS_BOX, pressed_button: "left",
  });
  await view.fire("rows", "on_window_mouse_up", "left", { position: { x: 41, y: 61 }, local_position: { x: 41, y: 25 }, bounds: ROWS_BOX });
  await view.fire("row:space:b", "on_click", { click_count: 1 });
  assert.deepEqual(host.runs, [["space.select", { id: "b" }]]);
});

test("after a drag, the click it ends with does not select, and the next one does", async () => {
  scene(list("a", "b", "c"));
  const view = mount();
  await view.advance(50);
  await dragOnto(view, "space:c", "space:a", "upper");
  await view.fire("row:space:c", "on_click", { click_count: 1 });
  assert.equal(host.runs.filter(([n]) => n === "space.select").length, 0);
  await view.fire("row:space:b", "on_mouse_down", "left", { position: { x: 40, y: 60 } });
  await view.fire("row:space:b", "on_click", { click_count: 1 });
  assert.deepEqual(host.runs.filter(([n]) => n === "space.select"), [["space.select", { id: "b" }]]);
});

test("clicking a group row folds it to one row with its count, and the fold is kept in localStorage", async () => {
  scene(list("a", "b", "c"), [{ id: "G", name: "G", color: "red", spaces: ["a", "b"] }]);
  const view = mount();
  await view.advance(50);
  await view.fire("row:group:G", "on_click", { click_count: 1 });
  assert.deepEqual(rowIds(view), ["row:group:G", "row:space:c"]);
  assert.equal(localStorage.getItem("groups.folded"), JSON.stringify(["G"]));
  assert.deepEqual(moves(), [], "folding never changes the order");
});

test("when the active space moves into a folded group, the group unfolds and the row is scrolled to", async () => {
  scene(list(space("c", { active: true }), "a", "b"), [{ id: "G", name: "G", color: "red", spaces: ["a", "b"] }]);
  localStorage.setItem("groups.folded", JSON.stringify(["G"]));
  const view = mount();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:space:c", "row:group:G"]);
  host.scrolled.length = 0;
  host.spaces = list("c", space("a", { active: true }), "b");
  view.render();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:space:c", "row:group:G", "row:space:a", "row:space:b"]);
  assert.deepEqual(host.scrolled, [2]);
});

test("when the active space is closed and Herdr moves into a folded group, the group stays folded and its row is marked and scrolled to", async () => {
  scene(list("a", "b", space("c", { active: true })), [{ id: "G", name: "G", color: "red", spaces: ["a", "b"] }]);
  localStorage.setItem("groups.folded", JSON.stringify(["G"]));
  const view = mount();
  await view.advance(50);
  host.scrolled.length = 0;
  host.spaces = list("a", space("b", { active: true }));
  view.render();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:group:G"]);
  assert.equal(localStorage.getItem("groups.folded"), JSON.stringify(["G"]));
  assert.equal(arg(view.find("row:group:G"), "border_color"), "<foreground>");
  assert.deepEqual(host.scrolled, [0]);
});

test("right-click on a space opens this mod's own menu as a popup with the row's items", async () => {
  scene(list("a", "b"), [{ id: "G", name: "Blog", color: "red", spaces: ["b"] }]);
  repo("/work/a");
  const view = mount();
  await view.advance(50);
  await view.fire("row:space:a", "on_mouse_down", "right", { position: { x: 40, y: 20 } });
  const [spec] = host.overlays;
  assert.equal(spec.mod, "space-groups");
  assert.equal(spec.kind, "popup");
  assert.equal(spec.props.menu, "space");
  assert.equal(spec.props.id, "a");
  assert.deepEqual(spec.props.items.filter((x) => !x.separator).map((x) => x.label),
    ["Rename", "Set aside", "Add to \"Blog\"", "New worktree", "Open worktree", "Close"]);
});

const FOLDER = "space-groups.folder";
const LIST_MENU = listMenu(null, "/home/me");
const LIST_SPEC = { mod: "space-groups", kind: "popup", ...menuSize(LIST_MENU, LIST_WIDTH), props: { menu: "list", items: LIST_MENU } };

test("a click on the header's + opens the list menu and does not run space.new, in the list and in the rail", async () => {
  scene(list("a"));
  const view = mount();
  await view.advance(50);
  assert.ok(view.find("add").calls.some(([k, v]) => k === "tooltip" && v === "New space or group"));
  await view.fire("add", "on_click", {});
  assert.deepEqual(host.overlays, [LIST_SPEC]);
  await view.fire("space-groups", "on_size_change", { width: 100, height: 600 });
  await view.fire("add", "on_click", {});
  assert.deepEqual(host.overlays, [LIST_SPEC, LIST_SPEC]);
  assert.deepEqual(host.runs.filter(([n]) => n === "space.new"), []);
});

test("a right press outside the rows opens one list-menu popup, in the list and in the rail", async () => {
  scene(list("a"));
  const view = mount();
  await view.advance(50);
  await view.fire("rows", "on_mouse_down", "right", { position: { x: 40, y: 300 } });
  assert.deepEqual(host.overlays, [LIST_SPEC]);
  await view.fire("header", "on_mouse_down", "right", { position: { x: 40, y: 10 } });
  assert.deepEqual(host.overlays, [LIST_SPEC, LIST_SPEC]);
  await view.fire("space-groups", "on_size_change", { width: 100, height: 600 });
  await view.fire("rows", "on_mouse_down", "right", { position: { x: 40, y: 300 } });
  assert.equal(host.overlays.length, 3);
});

test("a right press on a row opens exactly one popup, the row's own", async () => {
  scene(list("a", "b", space("v", { machine: "vps" })), [{ id: "G", name: "G", color: "red", spaces: ["b"] }, { id: "E", name: "E", color: "green", spaces: [] }]);
  const view = mount();
  await view.advance(50);
  const opened = async (key) => {
    host.overlays.length = 0;
    await view.fire(`row:${key}`, "on_mouse_down", "right", { position: { x: 40, y: 20 } });
    return host.overlays.map((o) => o.props.menu ?? null);
  };
  for (const rail of [false, true]) {
    if (rail) await view.fire("space-groups", "on_size_change", { width: 100, height: 600 });
    assert.deepEqual(await opened("space:a"), ["space"]);
    assert.deepEqual(await opened("group:G"), ["group"]);
    assert.deepEqual(await opened("group:E"), ["group"]);
    assert.deepEqual(await opened("machine:vps"), [], "a machine header has no popup of its own and takes the press");
  }
});

async function popup(props) {
  host.props = { ...props, overlay: "o-self" };
  const view = mount();
  await view.advance(10);
  return view;
}

test("the menu's items run their commands and close the popup", async () => {
  scene(list("a", "b"), [{ id: "G", name: "Blog", color: "red", spaces: ["b"] }]);
  const items = [{ action: "rename", label: "Rename" }, { action: "add-to-group", label: "Add", group: "G" },
    { action: "open-worktree", label: "Open worktree" }];
  const view = await popup({ menu: "space", id: "a", items });
  await view.fire("item:0", "on_click", {});
  assert.deepEqual(host.runs, [["space.rename", { id: "a" }]]);
  await view.fire("item:1", "on_click", {});
  assert.deepEqual(host.shared[GROUPS], [{ id: "G", name: "Blog", color: "red", spaces: ["b", "a"] }]);
  await view.fire("item:2", "on_click", {});
  assert.deepEqual(host.overlays.at(-1), { mod: "worktree", kind: "dialog", width: 560, height: 480, props: { space: "a", action: "open" } });
  assert.deepEqual(host.closed, ["o-self", "o-self", "o-self"]);
});

test("the list menu's New space runs space.new and closes the popup", async () => {
  scene(list("a"));
  const view = await popup({ menu: "list", items: LIST_MENU });
  await view.fire("item:0", "on_click", {});
  assert.deepEqual(host.runs, [["space.new", undefined]]);
  assert.deepEqual(host.closed, ["o-self"]);
  assert.deepEqual(host.overlays, []);
});

test("with a default folder the menu shows it beside New space, which opens there on this computer", async () => {
  scene(list("a"));
  host.shared[FOLDER] = "/home/me/dev";
  const list_ = mount();
  await list_.advance(50);
  await list_.fire("add", "on_click", {});
  const { items } = host.overlays[0].props;
  assert.deepEqual(items, listMenu("/home/me/dev", "/home/me"));
  const view = await popup({ menu: "list", items });
  assert.deepEqual(texts(view.find("item:0")), ["New space", "~/dev"]);
  await view.fire("item:0", "on_click", {});
  assert.deepEqual(host.runs, [["space.new", { folder: "/home/me/dev", machine: "" }]]);
});

const command = async (view, name) => {
  host.waiting.splice(0).forEach((resolve) => resolve(name));
  await view.advance(10);
};

test("the popup hands picking to the list and closes, since closing it would drop what it waits for", async () => {
  scene(list("a"));
  const view = await popup({ menu: "list", items: LIST_MENU });
  await view.fire("item:1", "on_click", {});
  await view.fire("item:4", "on_click", {});
  assert.deepEqual(host.runs, [["space-groups.pick-space", undefined], ["space-groups.pick-default", undefined]]);
  assert.deepEqual(host.closed, ["o-self", "o-self"]);
  assert.deepEqual(host.pickers, []);
});

test("New space in folder… opens a space in the folder picked, and nothing on Cancel", async () => {
  scene(list("a"));
  const view = mount();
  await view.advance(50);
  await command(view, "pick-space");
  assert.equal(host.pickers.length, 1);
  assert.deepEqual(host.runs, [], "cancelled");
  host.pickFolder = async () => "/work/new";
  await command(view, "pick-space");
  assert.deepEqual(host.runs, [["space.new", { folder: "/work/new", machine: "" }]]);
  assert.equal(host.shared[FOLDER], undefined, "the default is left alone");
});

test("Set default folder… stores the folder picked and opens no space; Cancel keeps the old one", async () => {
  scene(list("a"));
  const view = mount();
  await view.advance(50);
  host.pickFolder = async () => "/work/new";
  await command(view, "pick-default");
  assert.equal(host.shared[FOLDER], "/work/new");
  host.pickFolder = async () => null;
  await command(view, "pick-default");
  assert.equal(host.shared[FOLDER], "/work/new");
  assert.deepEqual(host.runs, []);
});

test("only one folder picker is open at a time, and one that fails says so and can be tried again", async () => {
  scene(list("a"));
  const view = mount();
  await view.advance(50);
  let fail;
  host.pickFolder = () => new Promise((_resolve, reject) => { fail = reject; });
  await command(view, "pick-space");
  await command(view, "pick-default");
  assert.equal(host.pickers.length, 1);
  fail(new Error("no picker"));
  await view.advance(10);
  assert.deepEqual(host.notes.map((n) => [n.level, n.body]), [["error", "no picker"]]);
  await command(view, "pick-space");
  assert.equal(host.pickers.length, 2);
});

test("the list menu's New group stores an empty group and opens the group editor on it", async () => {
  scene(list("a"), [{ id: "G", name: "Work", color: "red", spaces: ["a"] }]);
  const view = await popup({ menu: "list", items: LIST_MENU });
  await view.fire("item:2", "on_click", {});
  const [, made] = host.shared[GROUPS];
  assert.deepEqual(made, { id: made.id, name: "Group", color: "green", spaces: [] });
  assert.deepEqual(host.closed, ["o-self"]);
  const items = groupMenu(made.id, null, null, "/home/me");
  assert.deepEqual(host.overlays, [{ mod: "space-groups", kind: "popup", ...editorSize(items), props: { menu: "group", group: made.id, items } }]);
  assert.deepEqual(host.runs, []);
  const editor = await popup({ menu: "group", group: made.id });
  assert.deepEqual(texts(editor.find("ungroup")), ["Delete group"], "the editor found the new group");
});

test("an empty group is a row at the end with its count 0, and it can be picked up to drag", async () => {
  scene(list(space("a", { active: true }), "b"), [{ id: "E", name: "Later", color: "cyan", spaces: [] }]);
  const view = mount();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:space:a", "row:space:b", "row:group:E"]);
  const row = view.find("row:group:E");
  assert.deepEqual(texts(row), ["Later", "0"]);
  assert.ok(row.calls.some(([k, b]) => k === "on_mouse_down" && b === "left"));
  assert.equal(arg(row, "bg"), "<ansi6>");
  assert.equal(arg(row, "border_color"), "<ansi6>", "never marked as holding the active space");
  assert.ok(row.kids.some((kid) => kid.kind === "svg" && kid.src.endsWith("/chevron-right.svg")));
});

const chevron = (view, key) => view.find(`row:${key}`).kids.find((kid) => kid.kind === "svg").src.split("/").at(-1);

test("a click on an empty group turns its arrow down, and the next one back, with nothing else changed", async () => {
  scene(list("a", "b"), [{ id: "E", name: "Later", color: "cyan", spaces: [] }, { id: "F", name: "Other", color: "red", spaces: [] }]);
  const view = mount();
  await view.advance(50);
  const before = { rows: rowIds(view), writes: host.writes.length, runs: host.runs.length };
  await view.fire("row:group:E", "on_click", {});
  assert.equal(chevron(view, "group:E"), "chevron-down.svg");
  assert.deepEqual(texts(view.find("row:group:E")), ["Later"], "an open group shows no count, as any other");
  assert.equal(chevron(view, "group:F"), "chevron-right.svg", "the other one is left alone");
  await view.fire("row:group:E", "on_click", {});
  assert.equal(chevron(view, "group:E"), "chevron-right.svg");
  assert.deepEqual({ rows: rowIds(view), writes: host.writes.length, runs: host.runs.length }, before);
});

test("the click that ends a drag of an empty group does not turn its arrow", async () => {
  scene(list("a", "b"), [{ id: "E", name: "E", color: "red", spaces: [] }]);
  const view = mount();
  await view.advance(50);
  await dragOnto(view, "group:E", "space:a", "upper");
  await view.fire("row:group:E", "on_click", {});
  assert.equal(chevron(view, "group:E"), "chevron-right.svg");
});

test("in the rail an empty group is a bar with its name: a click does nothing, a right-click opens its editor", async () => {
  scene(list("a"), [{ id: "E", name: "Later", color: "cyan", spaces: [] }]);
  const view = mount();
  await view.advance(50);
  await view.fire("space-groups", "on_size_change", { width: 100, height: 600 });
  const bar = view.find("row:group:E");
  assert.ok(bar.calls.some(([k, v]) => k === "tooltip" && v === "Later"));
  assert.ok(!bar.calls.some(([k]) => k === "on_click"));
  await view.fire("row:group:E", "on_mouse_down", "right", {});
  assert.deepEqual(host.overlays.map((o) => o.props), [{ menu: "group", group: "E", items: groupMenu("E", null, null, "/home/me") }]);
});

test("a space dropped on an empty group comes to it, and the line is under the row while over it", async () => {
  scene(list("a", "b", "c"), [{ id: "E", name: "E", color: "red", spaces: [] }]);
  host.applyMoves = true;
  const view = mount();
  await view.advance(50);
  await dragOnto(view, "space:a", "group:E", "upper", null);
  const line = view.find("drop:group:E");
  assert.ok(line.calls.some(([k]) => k === "bottom") && line.calls.some(([k, v]) => k === "left" && v === 12));
  await view.fire("rows", "on_window_mouse_up", "left", { position: { x: 40, y: 10 }, local_position: { x: 40, y: 10 }, bounds: ROWS_BOX });
  await view.advance(2000);
  assert.deepEqual(host.shared[GROUPS], [{ id: "E", name: "E", color: "red", spaces: ["a"] }]);
  assert.deepEqual(rowIds(view), ["row:space:b", "row:space:c", "row:group:E", "row:space:a"]);
  assert.deepEqual(moves(), [["space.move", { id: "a", index: 3 }]]);
});

test("while another machine is loading, its group is neither drawn nor offered, and is back as it was once it is ready", async () => {
  const remote = { id: "V", name: "Remote", color: "red", spaces: ["v"] };
  scene(list("a"), [remote, { id: "E", name: "Empty", color: "green", spaces: [] }]);
  host.machines = [{ name: null, layout: "ready" }, { name: "vps", layout: "loading" }];
  const view = mount();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:space:a", "row:group:E"]);
  await view.fire("row:space:a", "on_mouse_down", "right", {});
  assert.deepEqual(host.overlays[0].props.items.filter((x) => x.action === "add-to-group").map((x) => x.group), ["E"]);
  host.spaces = list("a", space("v", { machine: "vps" }));
  host.machines = [{ name: null, layout: "ready" }, { name: "vps", layout: "ready" }];
  host.changed();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:machine:", "row:space:a", "row:machine:vps", "row:group:V", "row:space:v", "row:group:E"]);
  assert.deepEqual(host.shared[GROUPS][0], remote);
});

test("a group that becomes empty lets its fold go, so it shows the first space it gets", async () => {
  scene(list("a", "b"), [{ id: "G", name: "G", color: "red", spaces: ["a"] }]);
  localStorage.setItem("groups.folded", JSON.stringify(["G"]));
  const view = mount();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:group:G", "row:space:b"]);
  host.shared[GROUPS] = [{ id: "G", name: "G", color: "red", spaces: [] }];
  host.changed();
  await view.advance(50);
  assert.equal(localStorage.getItem("groups.folded"), JSON.stringify([]));
  host.shared[GROUPS] = [{ id: "G", name: "G", color: "red", spaces: ["b"] }];
  host.changed();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:space:a", "row:group:G", "row:space:b"]);
  assert.deepEqual(moves(), []);
});

test("the group editor saves the name on Enter or on close, sets a color at once, and ungroups", async () => {
  scene(list("a", "b"), [{ id: "G", name: "Group", color: "red", spaces: ["a"] }]);
  const view = await popup({ menu: "group", group: "G" });
  view.view.input.set_value("  Blog ");
  view.view.input.emit("submit");
  assert.equal(host.shared[GROUPS][0].name, "Blog");
  assert.deepEqual(host.closed, ["o-self"]);
  view.view.input.set_value("");
  await view.view.close(view.cx);
  assert.equal(host.shared[GROUPS][0].name, "Blog", "an empty name keeps the old one");

  const again = await popup({ menu: "group", group: "G" });
  await again.fire("color:cyan", "on_click", {});
  assert.equal(host.shared[GROUPS][0].color, "cyan");
  assert.deepEqual(texts(again.find("ungroup")), ["Ungroup"]);
  await again.fire("ungroup", "on_click", {});
  assert.deepEqual(host.shared[GROUPS], []);
});

test("the editor of a group that stores no space offers Delete group, which deletes it", async () => {
  scene(list("a"), [{ id: "E", name: "Later", color: "red", spaces: [] }, { id: "G", name: "G", color: "blue", spaces: ["a"] }]);
  const view = await popup({ menu: "group", group: "E" });
  assert.deepEqual(texts(view.find("ungroup")), ["Delete group"]);
  await view.fire("ungroup", "on_click", {});
  assert.deepEqual(host.shared[GROUPS], [{ id: "G", name: "G", color: "blue", spaces: ["a"] }]);
  assert.deepEqual(host.closed, ["o-self"]);
});

// Herdr makes the space at the end of the list and shows it, then `herdr-app` prints its id.
const herdrMakes = (id, { listed = true, ...more } = {}) => {
  host.herdrApp = async () => {
    if (listed) show(space(id, more));
    return { code: 0, stdout: JSON.stringify({ space: id, tab: "tb", terminal: "t" }), stderr: "" };
  };
};
const show = (made) => {
  host.spaces = list(...host.spaces.map((s) => ({ ...s, active: false })), { ...made, active: true });
  host.changed();
};
const asked = () => host.execs.filter(([command]) => command === "herdr-app").map(([, args]) => [...args.slice(0, 2), JSON.parse(args[2])]);

test("a right-click on a group offers New space above Ungroup, and the popup hands it to the list and closes", async () => {
  scene(list("a", "b"), [{ id: "G", name: "Work", color: "red", spaces: ["a"] }]);
  host.shared[FOLDER] = "/home/me/dev";
  const list_ = mount();
  await list_.advance(50);
  await list_.fire("row:group:G", "on_mouse_down", "right", {});
  const items = groupMenu("G", null, "/home/me/dev", "/home/me");
  assert.deepEqual(host.overlays, [{ mod: "space-groups", kind: "popup", ...editorSize(items), props: { menu: "group", group: "G", items } }]);
  host.runs.length = 0;
  const view = await popup(host.overlays[0].props);
  assert.deepEqual(ids(view.tree()).filter((id) => /^(colors|item:.*|ungroup)$/.test(id)), ["colors", "item:0", "item:1", "ungroup"]);
  assert.deepEqual(texts(view.find("item:0")), ["New space", "~/dev"]);
  assert.deepEqual(texts(view.find("item:1")), ["New space in folder…"]);
  await view.fire("item:0", "on_click", {});
  assert.deepEqual(asked(), [["do", "space.new", { machine: "", folder: "/home/me/dev" }]], "the list made it");
  await view.fire("item:1", "on_click", {});
  assert.equal(host.pickers.length, 1, "the list asked for a folder");
  assert.deepEqual(host.runs, [["space-groups.new-space-in:G", undefined], ["space-groups.pick-space-in:G", undefined]]);
  assert.deepEqual(host.closed, ["o-self", "o-self"]);
});

test("New space in a group opens in the default folder and is the group's last space", async () => {
  scene(list("a", "b", "c"), [{ id: "G", name: "Work", color: "red", spaces: ["a", "b"] }]);
  host.shared[FOLDER] = "/home/me/dev";
  host.applyMoves = true;
  const view = mount();
  await view.advance(50);
  herdrMakes("n");
  await command(view, "new-space-in:G");
  assert.deepEqual(asked(), [["do", "space.new", { machine: "", folder: "/home/me/dev" }]]);
  await view.advance(2000);
  assert.deepEqual(host.shared[GROUPS][0].spaces, ["a", "b", "n"]);
  assert.deepEqual(rowIds(view), ["row:group:G", "row:space:a", "row:space:b", "row:space:n", "row:space:c"]);
  assert.deepEqual(host.spaces.map((s) => s.id), ["a", "b", "n", "c"]);
});

test("without a default folder New space in a group leaves the folder to Herdr", async () => {
  scene(list("a"), [{ id: "G", name: "Work", color: "red", spaces: ["a"] }]);
  const view = mount();
  await view.advance(50);
  herdrMakes("n");
  await command(view, "new-space-in:G");
  assert.deepEqual(asked(), [["do", "space.new", { machine: "" }]]);
});

test("New space in folder… in a group opens in the folder picked, and makes nothing on Cancel", async () => {
  scene(list("a"), [{ id: "G", name: "Work", color: "red", spaces: ["a"] }]);
  const view = mount();
  await view.advance(50);
  herdrMakes("n");
  await command(view, "pick-space-in:G");
  assert.equal(host.pickers.length, 1);
  assert.deepEqual(asked(), [], "cancelled");
  host.pickFolder = async () => "/work/new";
  await command(view, "pick-space-in:G");
  assert.deepEqual(asked(), [["do", "space.new", { machine: "", folder: "/work/new" }]]);
  assert.deepEqual(host.shared[GROUPS][0].spaces, ["a", "n"]);
});

test("a space whose id is known before Herdr lists it joins its group once it is listed", async () => {
  scene(list("a", "b"), [{ id: "G", name: "Work", color: "red", spaces: ["a"] }]);
  const view = mount();
  await view.advance(50);
  herdrMakes("n", { listed: false });
  await command(view, "new-space-in:G");
  await view.advance(500);
  assert.deepEqual(host.shared[GROUPS][0].spaces, ["a"]);
  show(space("n"));
  await view.advance(500);
  assert.deepEqual(host.shared[GROUPS][0].spaces, ["a", "n"]);
  host.shared[GROUPS] = [{ id: "G", name: "Work", color: "red", spaces: ["a"] }];
  host.changed();
  await view.advance(500);
  assert.deepEqual(host.shared[GROUPS][0].spaces, ["a"], "it joins once: taken out later, it stays out");
});

test("a folded group unfolds for its new space and the list scrolls to it, though it was shown before its id was known", async () => {
  scene(list("a", "b", "c"), [{ id: "G", name: "Work", color: "red", spaces: ["a"] }, { id: "H", name: "Other", color: "blue", spaces: ["b"] }]);
  localStorage.setItem("groups.folded", JSON.stringify(["G", "H"]));
  const view = mount();
  await view.advance(50);
  let answer;
  host.herdrApp = () => new Promise((resolve) => { answer = resolve; });
  await command(view, "new-space-in:G");
  show(space("n"));
  await view.advance(500);
  assert.deepEqual(rowIds(view), ["row:group:G", "row:group:H", "row:space:c", "row:space:n"]);
  host.scrolled.length = 0;
  answer({ code: 0, stdout: '{"space":"n"}', stderr: "" });
  await view.advance(500);
  assert.deepEqual(rowIds(view), ["row:group:G", "row:space:a", "row:space:n", "row:group:H", "row:space:c"]);
  assert.equal(localStorage.getItem("groups.folded"), JSON.stringify(["H"]));
  assert.deepEqual(host.scrolled, [2]);
});

test("an empty group stays where it is when a space is made in it", async () => {
  scene(list("a", "b"), [{ id: "E", name: "Later", color: "cyan", spaces: [], place: { before: "b", after: "a" } }]);
  host.applyMoves = true;
  const view = mount();
  await view.advance(50);
  herdrMakes("n");
  await command(view, "new-space-in:E");
  await view.advance(2000);
  assert.deepEqual(rowIds(view), ["row:space:a", "row:group:E", "row:space:n", "row:space:b"]);
});

test("a group on another computer gets its new space there, with no folder of this one", async () => {
  scene(list("a", space("v", { machine: "vps" })), [{ id: "V", name: "Remote", color: "red", spaces: ["v"] }]);
  host.machines = [{ name: null, layout: "ready" }, { name: "vps", layout: "ready" }];
  host.shared[FOLDER] = "/home/me/dev";
  const view = mount();
  await view.advance(50);
  await view.fire("row:group:V", "on_mouse_down", "right", {});
  assert.deepEqual(host.overlays[0].props.items, [{ action: "new-space-in", label: "New space", group: "V" }]);
  herdrMakes("w", { machine: "vps" });
  await command(view, "new-space-in:V");
  await view.advance(500);
  assert.deepEqual(asked(), [["do", "space.new", { machine: "vps" }]]);
  assert.deepEqual(rowIds(view), ["row:machine:", "row:space:a", "row:machine:vps", "row:group:V", "row:space:v", "row:space:w"]);
});

test("a space that cannot be made says why and changes no group", async () => {
  const groups = [{ id: "G", name: "Work", color: "red", spaces: ["a"] }];
  scene(list("a"), groups);
  const view = mount();
  await view.advance(50);
  host.herdrApp = async () => ({ code: 1, stdout: '{"error":"no such folder"}', stderr: "" });
  await command(view, "new-space-in:G");
  host.herdrApp = async () => { throw new Error("herdr-app not found"); };
  await command(view, "new-space-in:G");
  assert.deepEqual(host.notes.map((n) => [n.level, n.body]), [["error", "no such folder"], ["error", "herdr-app not found"]]);
  assert.equal(host.shared[GROUPS], groups);
});

test("a group deleted while its folder is picked: the space is made and stays outside groups", async () => {
  scene(list("a", "b"), [{ id: "G", name: "Work", color: "red", spaces: ["a"] }]);
  const view = mount();
  await view.advance(50);
  herdrMakes("n");
  host.pickFolder = async () => {
    host.shared[GROUPS] = [];
    return "/work/new";
  };
  await command(view, "pick-space-in:G");
  await view.advance(500);
  assert.deepEqual(rowIds(view), ["row:space:a", "row:space:b", "row:space:n"]);
  assert.deepEqual(host.shared[GROUPS], []);
});

test("the list takes the keyboard only while a drag is under way", async () => {
  scene(list("a", "b", "c"));
  const view = mount();
  await view.advance(50);
  const focusable = () => view.find("space-groups").calls.some(([k]) => k === "track_focus");
  assert.equal(focusable(), false);
  await dragOnto(view, "space:c", "space:a", "upper", null);
  assert.equal(focusable(), true);
  await view.fire("rows", "on_window_mouse_up", "left", { position: { x: 40, y: 10 }, local_position: { x: 40, y: 10 }, bounds: ROWS_BOX });
  assert.equal(focusable(), false);
});


test("a worktree whose git could not be asked once waits for one retry, then nests, and nothing moves meanwhile", async () => {
  scene(list("p", "c", "q"), [{ id: "G", name: "G", color: "red", spaces: ["p", "q"] }]);
  repo("/work/p");
  host.git["/work/c"] = "unreachable";
  const view = mount();
  await view.advance(100);
  assert.deepEqual(moves(), [], "c's facts are unknown after one failure, so nothing moves on a guess");
  repo("/work/c", "/work/p/.git");
  await view.advance(RETRY_AFTER);
  assert.deepEqual(rowIds(view), ["row:group:G", "row:space:p", "row:space:c", "row:space:q"]);
  await view.advance(5000);
  assert.deepEqual(moves(), []);
});

test("a worktree whose git keeps failing falls back after the retry, and is put right on the slow tick once git answers", async () => {
  scene(list("p", "c", "q"), [{ id: "G", name: "G", color: "red", spaces: ["p", "q"] }]);
  host.applyMoves = true;
  repo("/work/p");
  host.git["/work/c"] = "unreachable";
  const view = mount();
  await view.advance(100);
  assert.deepEqual(moves(), []);
  await view.advance(RETRY_AFTER);
  assert.deepEqual(moves(), [["space.move", { id: "q", index: 2 }]], "after the retry fails too, a guess stands");
  repo("/work/c", "/work/p/.git");
  await view.advance(30_000);
  assert.deepEqual(host.spaces.map((x) => x.id), ["p", "c", "q"]);
  assert.deepEqual(rowIds(view), ["row:group:G", "row:space:p", "row:space:c", "row:space:q"]);
});

test("a counts refresh that cannot reach git keeps the counts it had", async () => {
  scene(list("a"));
  repo("/work/a", "/work/a/.git", "2\t1");
  const view = mount();
  await view.advance(100);
  assert.equal(view.view.facts.a.ahead, 2);
  host.git["/work/a"].counts = "unreachable";
  const before = host.execs.length;
  await view.advance(30_000);
  assert.ok(host.execs.length > before);
  assert.deepEqual(view.view.facts.a, { repo: "/work/a/.git", linked: false, ahead: 2, behind: 1, branch: "main", changed: 0 });
});

test("changed files and commits never pushed are asked with the rest and again on the slow tick", async () => {
  scene(list("a"));
  repo("/work/a");
  Object.assign(host.git["/work/a"], {
    counts: { code: 128, stdout: "", stderr: "fatal: no upstream" }, remotes: ok("1f3c commit\trefs/remotes/origin/main\n"),
    unpushed: ok("2\n"), changes: ok(" M x\n?? y\n"),
  });
  const view = mount();
  await view.advance(100);
  assert.deepEqual(view.view.facts.a, { repo: "/work/a/.git", linked: false, ahead: 2, behind: 0, branch: "main", changed: 2 });
  Object.assign(host.git["/work/a"], { unpushed: ok("3\n"), changes: ok("") });
  await view.advance(30_000);
  assert.equal(view.view.facts.a.ahead, 3);
  assert.equal(view.view.facts.a.changed, 0);
  host.git["/work/a"].changes = "unreachable";
  await view.advance(30_000);
  assert.equal(view.view.facts.a.changed, 0, "the number it had");
});

test("while git still looks for changed files, everything else known of a space shows", async () => {
  scene(list("a", "w"));
  repo("/work/a", "/work/a/.git", "2\t0");
  repo("/work/w", "/work/a/.git");
  host.git["/work/w"].branch = ok("fix/login\n");
  for (const folder of ["/work/a", "/work/w"]) host.git[folder].changes = "stuck";
  const view = mount();
  await view.advance(100);
  assert.deepEqual(texts(view.find("row:space:a")), ["a", "↑2"]);
  assert.deepEqual(texts(view.find("row:space:w")), ["fix/login"]);
  assert.ok(view.find("branch:space:w"), "it hangs from the main checkout");
});

test("on the slow tick, too, the counts do not wait for the changed files", async () => {
  scene(list("a"));
  repo("/work/a", "/work/a/.git", "2\t0");
  const view = mount();
  await view.advance(100);
  Object.assign(host.git["/work/a"], { counts: ok("3\t0"), changes: "stuck" });
  await view.advance(30_000);
  assert.deepEqual(texts(view.find("row:space:a")), ["a", "↑3"]);
});

test("slow ticks while git is stuck do not grow the queue", async () => {
  scene(list("a", "b", "c", "d", "e"));
  for (const id of ["a", "b", "c", "d", "e"]) repo(`/work/${id}`);
  const view = mount();
  await view.advance(100);
  for (const id of ["a", "b", "c", "d", "e"]) host.git[`/work/${id}`].counts = "stuck";
  const before = host.execs.length;
  for (let i = 0; i < 4; i++) await view.advance(30_000);
  assert.equal(host.execs.length, before + 3, "three stuck processes at most");
  assert.equal(view.view.queue.length, 2);
});

test("after a drag that ends elsewhere, the next click on a machine header folds it", async () => {
  scene(list("a", "b", space("v", { machine: "vps" })));
  const view = mount();
  await view.advance(50);
  await dragOnto(view, "space:b", "space:a", "upper");
  await view.fire("row:machine:vps", "on_click", { click_count: 1 });
  assert.ok(!rowIds(view).includes("row:space:v"));
});

test("when rows change during a drag, the line and the drop follow the target row, not its old place", async () => {
  scene(list("a", "b", "c"));
  const view = mount();
  await view.advance(50);
  await dragOnto(view, "space:c", "space:b", "upper", null);
  assert.ok(view.find("drop:space:b"));
  host.spaces = list("n", "a", "b", "c");
  host.changed();
  await view.advance(50);
  assert.ok(view.find("drop:space:b"), "the line stays above b");
  assert.equal(view.find("drop:space:a"), null);
  await view.fire("rows", "on_window_mouse_up", "left", { position: { x: 40, y: 10 }, local_position: { x: 40, y: 10 }, bounds: ROWS_BOX });
  await view.advance(50);
  assert.deepEqual(moves(), [["space.move", { id: "c", index: 3 }]]);
});

test("rows listen to pointer moves only while a press or drag is under way", async () => {
  scene(list("a", "b"));
  const view = mount();
  await view.advance(50);
  const listens = () => view.find("row:space:a").calls.some(([k]) => k === "on_mouse_move");
  assert.equal(listens(), false);
  await view.fire("row:space:b", "on_mouse_down", "left", { position: { x: 40, y: 60 } });
  assert.equal(listens(), true);
  await view.fire("rows", "on_window_mouse_up", "left", { position: { x: 40, y: 60 }, local_position: { x: 40, y: 24 }, bounds: ROWS_BOX });
  assert.equal(listens(), false);
});

test("after a drop the keyboard goes back to the pane that had it", async () => {
  scene(list("a", "b", "c"));
  host.focused = { space: "a", tab: "t", pane: "p1", terminal: "t1", shown: null, agent: null, cwd: null };
  const view = mount();
  await view.advance(50);
  await dragOnto(view, "space:c", "space:a", "upper", null);
  assert.equal(host.keyboard, "list");
  await view.fire("rows", "on_window_mouse_up", "left", { position: { x: 40, y: 10 }, local_position: { x: 40, y: 10 }, bounds: ROWS_BOX });
  assert.deepEqual(host.keyboard, { pane: "p1" });
});

test("a drag ends, and the keyboard goes back, when the window stops being the active one", async () => {
  scene(list("a", "b", "c"));
  host.focused = { space: "a", tab: "t", pane: null, terminal: "t9", shown: null, agent: null, cwd: null };
  const view = mount();
  await view.advance(50);
  await dragOnto(view, "space:c", "space:a", "upper", null);
  host.window.active = false;
  await view.advance(500);
  assert.deepEqual(host.keyboard, { terminal: "t9" });
  assert.equal(view.find("drop:space:a"), null);
  assert.equal(view.find("rows").calls.some(([k]) => k === "on_window_mouse_up"), false);
  assert.deepEqual(moves(), []);
});

test("any key during a drag ends it and gives the keyboard back", async () => {
  scene(list("a", "b", "c"));
  host.focused = { space: "a", tab: "t", pane: "p1", terminal: "t1", shown: null, agent: null, cwd: null };
  const view = mount();
  await view.advance(50);
  await dragOnto(view, "space:c", "space:a", "upper", null);
  await view.fire("space-groups", "on_key_down", { key: "k", keystroke: "k" });
  assert.deepEqual(host.keyboard, { pane: "p1" });
  assert.equal(view.find("drop:space:a"), null);
});

test("dragging a group row moves the whole group", async () => {
  scene(list("a", "b", "c", "x"), [{ id: "G", name: "G", color: "red", spaces: ["b", "c"] }]);
  host.applyMoves = true;
  const view = mount();
  await view.advance(50);
  await dragOnto(view, "group:G", "space:a", "upper");
  await view.advance(2000);
  assert.deepEqual(host.spaces.map((x) => x.id), ["b", "c", "a", "x"]);
  assert.deepEqual(rowIds(view), ["row:group:G", "row:space:b", "row:space:c", "row:space:a", "row:space:x"]);
});

test("in the rail a group is a bar that folds on click into one cell showing its count", async () => {
  scene(list("a", "b", "c"), [{ id: "G", name: "Work", color: "red", spaces: ["a", "b"] }]);
  const view = mount();
  await view.advance(50);
  await view.fire("space-groups", "on_size_change", { width: 100, height: 600 });
  const bar = view.find("row:group:G");
  assert.ok(bar.calls.some(([k, v]) => k === "tooltip" && v === "Work"));
  assert.deepEqual(texts(bar), []);
  assert.ok(view.find("line:space:a"), "members carry the group's line");
  await view.fire("row:group:G", "on_click", { click_count: 1 });
  assert.deepEqual(rowIds(view), ["row:group:G", "row:space:c"]);
  assert.deepEqual(texts(view.find("row:group:G")), ["2"]);
});

test("the space menu closes itself when its space is gone, and does nothing for a gone space", async () => {
  const groups = [{ id: "G", name: "G", color: "red", spaces: ["a"] }];
  scene(list("a", "b"), groups);
  const items = [{ action: "rename", label: "Rename" }, { action: "remove-from-group", label: "Remove from group" }];
  const view = await popup({ menu: "space", id: "a", items });
  host.spaces = list("b");
  await view.fire("item:1", "on_click", {});
  assert.deepEqual(host.runs, []);
  assert.equal(host.shared[GROUPS], groups);
  host.closed.length = 0;
  host.changed();
  await view.advance(10);
  assert.deepEqual(host.closed, ["o-self"]);
});

test("the group editor closes itself when its group is removed, and draws nothing after close", async () => {
  scene(list("a"), [{ id: "G", name: "G", color: "red", spaces: ["a"] }]);
  const view = await popup({ menu: "group", group: "G" });
  await view.view.close(view.cx);
  view.render();
  host.shared[GROUPS] = [];
  host.changed();
  await view.advance(10);
  assert.ok(host.closed.includes("o-self"));
});

const MINUTE = 60_000;
// Space "a" in a repository, made `ago` before now by its only terminal.
function aged(ago, more = {}) {
  scene(list(space("a", { tabs: [{ id: "t1" }], ...more })));
  host.panes = [{ pane: "p1", tab: "t1", terminal: "x", cwd: "/work/a", branch: null }];
  host.terminals = [{ address: "x", created_ms: Date.now() - ago }];
  repo("/work/a", "/work/a/.git", "2\t1");
  host.git["/work/a"].changes = ok(" M x\n?? y\n?? z\n");
}
const timeOf = (view, id) => below(view.find(`row:space:${id}`)).find((el) => arg(el, "w") === 26);

test("a row ends with the work left in its space and how long ago it was made", async () => {
  aged(130 * MINUTE);
  const view = mount();
  await view.advance(100);
  const row = view.find("row:space:a");
  assert.deepEqual(texts(row), ["a", "±3", "↑2", "↓1", "2h"]);
  assert.deepEqual(["±3", "↑2", "↓1", "2h"].map((text) => arg(holding(row, text), "text_color")), ["<ansi3>", "<ansi2>", "<ansi1>", "<dim>"]);
  assert.equal(arg(row, "tooltip"), "a · main\n3 uncommitted files\n2 commits to push\n1 commit to pull\nCreated 2 hours ago");
});

test("the time has a column of its own, there even while it is unknown, so the work left lines up", async () => {
  aged(130 * MINUTE);
  host.spaces = [...host.spaces, ...list("b")];
  const view = mount();
  await view.advance(100);
  assert.deepEqual(texts(timeOf(view, "a")), ["2h"]);
  assert.deepEqual(texts(timeOf(view, "b")), []);
  assert.ok(timeOf(view, "a").calls.some(([key]) => key === "text_right"));
  assert.equal(arg(view.find("row:space:b"), "tooltip"), undefined, "nothing is known of it");
});

test("a space with no work left leaves its name the room", async () => {
  aged(130 * MINUTE);
  Object.assign(host.git["/work/a"], { counts: ok("0\t0"), changes: ok("") });
  const view = mount();
  await view.advance(100);
  const row = view.find("row:space:a");
  assert.deepEqual(texts(row), ["a", "2h"]);
  assert.equal(row.kids.length, 4, "icon, name, spacer and time, with no empty box between them");
});

test("the time moves on by itself", async () => {
  aged(59 * MINUTE + 30_000);
  const view = mount();
  await view.advance(100);
  assert.deepEqual(texts(timeOf(view, "a")), ["59m"]);
  await view.advance(29_000);
  assert.deepEqual(texts(timeOf(view, "a")), ["59m"]);
  await view.advance(1_000);
  assert.deepEqual(texts(timeOf(view, "a")), ["1h"]);
});

test("the time a space was made is kept after that terminal closed and the sidebar was hidden", async () => {
  aged(130 * MINUTE);
  await mount().advance(100);
  host.terminals = [{ address: "y", created_ms: Date.now() }];
  host.panes = [{ ...host.panes[0], terminal: "y" }];
  const view = mount();
  await view.advance(100);
  assert.deepEqual(texts(timeOf(view, "a")), ["2h"]);
});

test("the time of a closed space is forgotten, but not while another machine is still loading", async () => {
  aged(130 * MINUTE);
  localStorage.setItem("spaces.created", JSON.stringify({ gone: 5 }));
  host.machines = [{ name: null, layout: "ready" }, { name: "vps", layout: "loading" }];
  const view = mount();
  await view.advance(100);
  const kept = () => Object.keys(JSON.parse(localStorage.getItem("spaces.created"))).sort();
  assert.deepEqual(kept(), ["a", "gone"]);
  host.machines = [{ name: null, layout: "ready" }, { name: "vps", layout: "ready" }];
  host.changed();
  await view.advance(100);
  assert.deepEqual(kept(), ["a"]);
});

test("a space whose terminal Herdr lists only later gets its time then, and terminals are not read after that", async () => {
  aged(130 * MINUTE);
  const listed = host.terminals;
  host.terminals = [];
  const view = mount();
  await view.advance(100);
  assert.deepEqual(texts(timeOf(view, "a")), []);
  host.terminals = listed;
  host.changed();
  await view.advance(100);
  assert.deepEqual(texts(timeOf(view, "a")), ["2h"]);
  const reads = host.terminalReads;
  host.changed();
  await view.advance(100);
  assert.equal(host.terminalReads, reads);
});

test("the hover text stays away while a row is dragged", async () => {
  aged(130 * MINUTE);
  host.spaces = [...host.spaces, ...list("b")];
  const view = mount();
  await view.advance(100);
  await dragOnto(view, "space:b", "space:a", "upper", null);
  assert.equal(arg(view.find("row:space:a"), "tooltip"), undefined);
});

test("in the rail an unnamed worktree's label is its branch, as in the list", async () => {
  scene(list("a", "w"));
  repo("/work/a");
  repo("/work/w", "/work/a/.git");
  host.git["/work/w"].branch = ok("fix/login\n");
  const view = mount();
  await view.advance(100);
  assert.deepEqual(texts(view.find("row:space:w")), ["fix/login"]);
  await view.fire("space-groups", "on_size_change", { width: 120, height: 600 });
  assert.equal(arg(view.find("row:space:w"), "tooltip"), "fix/login");
});

test("the hover text names the branch git gives for the space's folder, even when Herdr reports none", async () => {
  scene(list(space("a", { branch: null })));
  repo("/work/a", "/work/a/.git", "0\t24");
  host.git["/work/a"].branch = ok("adaptive\n");
  const view = mount();
  await view.advance(100);
  assert.equal(arg(view.find("row:space:a"), "tooltip"), "a · adaptive\n24 commits to pull");
  host.git["/work/a"].branch = { code: 1, stdout: "", stderr: "" };
  await view.advance(30_000);
  assert.equal(arg(view.find("row:space:a"), "tooltip"), "a · (detached)\n24 commits to pull");
});

test("a grouped worktree that becomes a child of a newly opened main checkout keeps its group, and is back in it when that closes", async () => {
  const client = { id: "G", name: "Client", color: "cyan", spaces: ["L"] };
  scene(list("x", "L"), [client]);
  host.applyMoves = true;
  repo("/work/L", "/work/M/.git");
  const view = mount();
  await view.advance(100);
  assert.deepEqual(rowIds(view), ["row:space:x", "row:group:G", "row:space:L"]);
  repo("/work/M");
  host.spaces = list("x", "L", "M");
  host.changed();
  await view.advance(2000);
  assert.deepEqual(host.spaces.map((s) => s.id), ["x", "M", "L"]);
  assert.deepEqual(rowIds(view), ["row:space:x", "row:space:M", "row:space:L", "row:group:G"], "a group with no top-level member is an empty group");
  assert.deepEqual(host.shared[GROUPS], [{ ...client, place: { before: null, after: "M" } }]);
  host.spaces = list("x", "L");
  host.changed();
  await view.advance(2000);
  assert.deepEqual(host.shared[GROUPS], [client]);
  assert.deepEqual(rowIds(view), ["row:space:x", "row:group:G", "row:space:L"]);
});

test("a fold written to localStorage keeps only groups that exist", async () => {
  scene(list("a", "b", "c"), [{ id: "G", name: "G", color: "red", spaces: ["a", "b"] }]);
  localStorage.setItem("groups.folded", JSON.stringify(["gone", "G"]));
  const view = mount();
  await view.advance(50);
  await view.fire("row:group:G", "on_click", { click_count: 1 });
  assert.equal(localStorage.getItem("groups.folded"), JSON.stringify([]));
  await view.fire("row:group:G", "on_click", { click_count: 1 });
  assert.equal(localStorage.getItem("groups.folded"), JSON.stringify(["G"]));
});

test("an order someone else keeps changing is put right only up to the budget, and a drop after that is still sent", async () => {
  scene(list("a", "x", "b"), [{ id: "G", name: "G", color: "red", spaces: ["a", "b"] }]);
  host.applyMoves = true;
  const view = mount();
  await view.advance(50);
  for (let i = 0; i < 12; i++) {
    host.spaces = list("a", "x", "b");
    host.changed();
    await view.advance(2000);
  }
  assert.equal(moves().length, BUDGET);
  assert.deepEqual(host.spaces.map((s) => s.id), ["a", "x", "b"]);
  await dragOnto(view, "group:G", "space:x", "lower");
  assert.deepEqual(moves().at(-1), ["space.move", { id: "x", index: 1 }]);
  assert.deepEqual(host.spaces.map((s) => s.id), ["x", "a", "b"]);
});

test("a checkout in the space's first terminal is asked about at once, even when Herdr reports no branch for the space", async () => {
  scene(list(space("a", { branch: null, tabs: [{ id: "t1" }] })));
  host.panes = [{ pane: "p1", tab: "t1", terminal: "x", cwd: "/work/a", branch: "main" }];
  repo("/work/a");
  const view = mount();
  await view.advance(100);
  assert.equal(view.view.facts.a.branch, "main");
  host.git["/work/a"].branch = ok("dev\n");
  host.panes = [{ ...host.panes[0], branch: "dev" }];
  host.changed();
  await view.advance(100);
  assert.equal(view.view.facts.a.branch, "dev");
});

test("the color dots are named in Herdr's tone", async () => {
  scene(list("a"), [{ id: "G", name: "Group", color: "red", spaces: ["a"] }]);
  const view = await popup({ menu: "group", group: "G" });
  const tips = ["red", "green", "yellow", "blue", "magenta", "cyan"]
    .map((c) => view.find(`color:${c}`).calls.find(([k]) => k === "tooltip")[1]);
  assert.deepEqual(tips, ["Red", "Green", "Yellow", "Blue", "Magenta", "Cyan"]);
});


test("a group row is filled with the group's color, with its name in the ink that reads on it", async () => {
  scene(list("a", "b"), [{ id: "G", name: "Work", color: "blue", spaces: ["a"] }]);
  host.theme = { ansi4: "#6baffa" };
  const view = mount();
  await view.advance(50);
  let row = view.find("row:group:G");
  assert.equal(arg(row, "bg"), "#6baffa");
  assert.equal(arg(holding(row, "Work"), "text_color"), MARK_DARK);
  assert.deepEqual(below(row).filter((el) => arg(el, "bg") === "#6baffa"), [], "the row is the color: no dot of it besides");
  const hovered = arg(row, "hover")(element("style"));
  assert.match(arg(hovered, "bg"), /^#[0-9a-f]{6}$/);
  assert.notEqual(arg(hovered, "bg"), "#6baffa", "hovering still shows");

  host.theme = { ansi4: "#0d6abb" };
  view.render();
  row = view.find("row:group:G");
  assert.equal(arg(row, "bg"), "#0d6abb");
  assert.equal(arg(holding(row, "Work"), "text_color"), "#ffffff");
});

test("a folded group that holds the active space keeps its color and gets a border in the text color", async () => {
  scene(list(space("a", { active: true }), "b", "c"), [
    { id: "G", name: "G", color: "red", spaces: ["a", "b"] },
    { id: "H", name: "H", color: "green", spaces: ["c"] },
  ]);
  const view = mount();
  await view.advance(50);
  assert.equal(arg(view.find("row:group:G"), "border_color"), "<ansi1>", "open, it shows no border");
  await view.fire("row:group:G", "on_click", { click_count: 1 });
  const row = view.find("row:group:G");
  assert.equal(arg(row, "bg"), "<ansi1>");
  assert.equal(arg(row, "border_color"), "<foreground>");
  assert.equal(arg(view.find("row:group:H"), "border_color"), "<ansi2>");
});

test("a folded group's status dot sits on a disc of the sidebar's color, so it shows on any group color", async () => {
  scene(list(space("a", { status: "blocked" }), "b"), [{ id: "G", name: "G", color: "red", spaces: ["a"] }]);
  localStorage.setItem("groups.folded", JSON.stringify(["G"]));
  const view = mount();
  await view.advance(50);
  const disc = below(view.find("row:group:G")).find((el) => arg(el, "bg") === "<chrome>");
  assert.ok(disc, "a disc of the sidebar's color");
  assert.ok(below(disc).some((el) => arg(el, "bg") === "<blocked>"), "with the status dot on it");
});

test("a group row keeps room above and below it, so two filled rows next to each other do not read as one block", async () => {
  scene(list("a", "b"), [
    { id: "G", name: "G", color: "blue", spaces: ["a"] },
    { id: "H", name: "H", color: "blue", spaces: ["b"] },
  ]);
  localStorage.setItem("groups.folded", JSON.stringify(["G", "H"]));
  const view = mount();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:group:G", "row:group:H"]);
  assert.ok(arg(view.find("row:group:G"), "my") > 0, "room around the first");
  assert.ok(arg(view.find("row:group:H"), "my") > 0, "room around the second");
});

const UP = { position: { x: 40, y: 10 }, local_position: { x: 40, y: 10 }, bounds: ROWS_BOX };

test("an empty group dragged above a space is drawn there from then on, with its place stored and no space moved", async () => {
  scene(list("a", "b", "c"), [{ id: "E", name: "E", color: "red", spaces: [] }]);
  const view = mount();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:space:a", "row:space:b", "row:space:c", "row:group:E"]);
  await dragOnto(view, "group:E", "space:b", "upper", null);
  assert.ok(view.find("drop:space:b"), "the drop line shows above b");
  await view.fire("rows", "on_window_mouse_up", "left", UP);
  await view.advance(2000);
  assert.deepEqual(host.shared[GROUPS], [{ id: "E", name: "E", color: "red", spaces: [], place: { before: "b", after: "a" } }]);
  assert.deepEqual(rowIds(view), ["row:space:a", "row:group:E", "row:space:b", "row:space:c"]);
  assert.deepEqual(moves(), []);
});

test("a space dropped on an empty group that was put somewhere goes there, and the group stays", async () => {
  scene(list("a", "b", "c"), [{ id: "E", name: "E", color: "red", spaces: [], place: { before: "b", after: "a" } }]);
  const view = mount();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:space:a", "row:group:E", "row:space:b", "row:space:c"]);
  await dragOnto(view, "space:c", "group:E", "lower");
  await view.advance(10);
  assert.deepEqual(host.shared[GROUPS], [{ id: "E", name: "E", color: "red", spaces: ["c"] }]);
  assert.deepEqual(moves(), [["space.move", { id: "c", index: 2 }]]);
  assert.deepEqual(rowIds(view), ["row:space:a", "row:group:E", "row:space:c", "row:space:b"]);
});

test("a space that joins such a group from its menu, or in another window, is brought to the group's place too", async () => {
  scene(list("a", "b", "c"), [{ id: "E", name: "E", color: "red", spaces: [], place: { before: "a", after: null } }]);
  const view = mount();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:group:E", "row:space:a", "row:space:b", "row:space:c"]);
  host.shared[GROUPS] = [{ id: "E", name: "E", color: "red", spaces: ["c"], place: { before: "a", after: null } }];
  view.render();
  await view.advance(50);
  assert.deepEqual(host.shared[GROUPS], [{ id: "E", name: "E", color: "red", spaces: ["c"] }]);
  assert.deepEqual(moves(), [["space.move", { id: "c", index: 1 }]]);
  assert.deepEqual(rowIds(view), ["row:group:E", "row:space:c", "row:space:a", "row:space:b"]);
});

const newSpace = (id) => {
  host.spaces = list(...host.spaces, id);
  host.changed();
};

test("a new space is drawn last, below an empty group, from its first frame on", async () => {
  scene(list("a", "b"), [{ id: "G", name: "G", color: "red", spaces: ["a", "b"] }, { id: "E", name: "E", color: "yellow", spaces: [] }]);
  const view = mount();
  await view.advance(50);
  const git = host.git;
  host.git = { ...git, "/work/new": "stuck" };
  newSpace("new");
  view.render();
  const want = ["row:group:G", "row:space:a", "row:space:b", "row:group:E", "row:space:new"];
  assert.deepEqual(rowIds(view), want, "before git has answered for it");
  await view.advance(2000);
  assert.deepEqual(rowIds(view), want);
  assert.deepEqual(moves(), []);
});

test("an empty group stays above a newer space when the space above the group closes", async () => {
  scene(list("a", "b"), [{ id: "E", name: "E", color: "yellow", spaces: [] }]);
  const view = mount();
  await view.advance(50);
  newSpace("new");
  await view.advance(50);
  host.spaces = list("a", "new");
  host.changed();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:space:a", "row:group:E", "row:space:new"]);
});

test("a group dragged across an empty one leaves the empty one next to the space it was next to", async () => {
  scene(list("b", "x", "y", "z"), [{ id: "G", name: "G", color: "red", spaces: ["x", "y", "z"] }, { id: "E", name: "E", color: "yellow", spaces: [], place: { before: null, after: "b" } }]);
  host.applyMoves = true;
  const view = mount();
  await view.advance(50);
  assert.deepEqual(rowIds(view), ["row:space:b", "row:group:E", "row:group:G", "row:space:x", "row:space:y", "row:space:z"]);
  await dragOnto(view, "group:G", "space:b", "upper");
  await view.advance(2000);
  assert.deepEqual(rowIds(view), ["row:group:G", "row:space:x", "row:space:y", "row:space:z", "row:space:b", "row:group:E"]);
});

const ASIDE = "space-groups.aside";
const agent = (pane, spaceId, status) => ({ pane, space: spaceId, status });
const fades = (el) => arg(el, "opacity") === ASIDE_OPACITY;
const iconOf = (view, id) => below(view.find(`row:space:${id}`)).find((el) => arg(el, "size") === 14);

async function agentsBecome(view, agents) {
  host.agents = agents;
  host.changed();
  await view.advance(10);
}

test("a space set aside is drawn faded: its icon, its name, the work left in it and its time, and no other row", async () => {
  aged(130 * MINUTE, { status: "idle" });
  host.spaces = [...host.spaces, ...list(space("b", { status: "idle" }))];
  host.shared[ASIDE] = ["a"];
  repo("/work/b", "/work/b/.git", "2\t1");
  const view = mount();
  await view.advance(100);
  const row = view.find("row:space:a");
  assert.deepEqual(texts(row), ["a", "±3", "↑2", "↓1", "2h"]);
  for (const text of texts(row)) assert.ok(fades(holding(row, text)), text);
  assert.ok(fades(iconOf(view, "a")), "the icon of a space at rest");
  assert.equal(arg(row, "opacity"), undefined, "the row itself keeps its ground and its group line");
  const other = view.find("row:space:b");
  assert.deepEqual([other, ...below(other)].filter((el) => arg(el, "opacity") !== undefined), []);
});

test("a space set aside keeps its icon at full strength while its agent asks or is done", async () => {
  scene(list(space("a", { status: "blocked" }), space("b", { status: "done" }), space("c", { status: "working" }), "d"));
  host.shared[ASIDE] = ["a", "b", "c", "d"];
  const view = mount();
  await view.advance(100);
  assert.deepEqual(["a", "b", "c", "d"].map((id) => fades(iconOf(view, id))), [false, false, true, true]);
  for (const id of ["a", "b", "c", "d"]) assert.ok(fades(holding(view.find(`row:space:${id}`), id)), `the name of ${id}`);
});

test("in the rail the mark of a space set aside fades", async () => {
  scene(list(space("a", { name: "alpha" }), space("b", { name: "beta" })));
  host.shared[ASIDE] = ["b"];
  const view = mount();
  await view.advance(100);
  await view.fire("space-groups", "on_size_change", { width: 120, height: 600 });
  const tile = (id, letter) => holding(view.find(`row:space:${id}`), letter);
  assert.equal(arg(tile("a", "A"), "opacity"), undefined);
  assert.ok(fades(tile("b", "B")));
});

test("the row's menu offers Set aside, and Bring back once the space is set aside", async () => {
  scene(list("a", "b"));
  host.shared[ASIDE] = ["b"];
  const view = mount();
  await view.advance(50);
  const second = async (id) => {
    host.overlays.length = 0;
    await view.fire(`row:space:${id}`, "on_mouse_down", "right", { position: { x: 40, y: 20 } });
    return host.overlays[0].props.items[1];
  };
  assert.deepEqual(await second("a"), { action: "set-aside", label: "Set aside", spaces: ["a"] });
  assert.deepEqual(await second("b"), { action: "bring-back", label: "Bring back", spaces: ["b"] });
});

test("the menu's Set aside and Bring back store the mark, and write nothing when it is already so", async () => {
  scene(list("a", "b"));
  const items = [{ action: "set-aside", label: "Set aside", spaces: ["a"] }, { action: "bring-back", label: "Bring back", spaces: ["a"] }];
  const view = await popup({ menu: "space", id: "a", items });
  await view.fire("item:0", "on_click", {});
  assert.deepEqual(host.shared[ASIDE], ["a"]);
  await view.fire("item:0", "on_click", {});
  assert.equal(writesOf(ASIDE).length, 1);
  await view.fire("item:1", "on_click", {});
  assert.deepEqual(host.shared[ASIDE], []);
  assert.deepEqual(host.runs, [], "no space is selected, closed or moved");
  assert.deepEqual(host.closed, ["o-self", "o-self", "o-self"]);
});

test("the set-aside command flips the shown space and stays in it; without a shown space it writes nothing", async () => {
  scene(list("a", space("b", { active: true })));
  const view = mount();
  await view.advance(50);
  await command(view, "set-aside");
  assert.deepEqual(host.shared[ASIDE], ["b"]);
  assert.ok(fades(holding(view.find("row:space:b"), "b")));
  await command(view, "set-aside");
  assert.deepEqual(host.shared[ASIDE], []);
  assert.deepEqual(host.runs.filter(([name]) => name !== "space.move"), []);
  host.spaces = list("a", "b");
  host.changed();
  await view.advance(10);
  const before = host.writes.length;
  await command(view, "set-aside");
  assert.equal(host.writes.length, before);
});

// a is the main checkout of v and w; b is on its own.
async function withTrees(active, aside) {
  scene(["a", "v", "b", "w"].map((id, i) => space(id, { index: i + 1, active: id === active, named: true })));
  repo("/work/a");
  repo("/work/v", "/work/a/.git");
  repo("/work/w", "/work/a/.git");
  repo("/work/b");
  host.shared[ASIDE] = aside;
  const view = mount();
  await view.advance(100);
  return view;
}

test("the menu's Set aside on a main checkout covers its worktrees and no other space, and so does Bring back", async () => {
  const view = await withTrees("b", ["w"]);
  const pick = async (id) => {
    host.overlays.length = 0;
    await view.fire(`row:space:${id}`, "on_mouse_down", "right", { position: { x: 40, y: 20 } });
    const redrawList = host.changed;
    const menu = await popup(host.overlays[0].props);
    await menu.fire("item:1", "on_click", {});
    host.changed = redrawList;
    host.changed();
    await view.advance(10);
  };
  await pick("a");
  assert.deepEqual([...host.shared[ASIDE]].sort(), ["a", "v", "w"]);
  for (const id of ["a", "v", "w"]) assert.ok(fades(holding(view.find(`row:space:${id}`), id)), id);
  await pick("v");
  assert.deepEqual([...host.shared[ASIDE]].sort(), ["a", "w"], "a worktree comes back alone");
  await pick("a");
  assert.deepEqual(host.shared[ASIDE], []);
});

test("the set-aside command in a main checkout covers its worktrees, and in a worktree only that one", async () => {
  const view = await withTrees("a", ["w"]);
  await command(view, "set-aside");
  assert.deepEqual([...host.shared[ASIDE]].sort(), ["a", "v", "w"]);
  assert.equal(writesOf(ASIDE).length, 1);
  await command(view, "set-aside");
  assert.deepEqual(host.shared[ASIDE], []);
  const other = await withTrees("v", []);
  await command(other, "set-aside");
  assert.deepEqual(host.shared[ASIDE], ["v"]);
});

test("new work for an agent in a worktree brings back that worktree alone, and a worktree opened later is not set aside", async () => {
  const view = await withTrees("b", ["a", "v", "w"]);
  await agentsBecome(view, [agent("p1", "a", "idle"), agent("p2", "v", "idle")]);
  await agentsBecome(view, [agent("p1", "a", "idle"), agent("p2", "v", "working")]);
  assert.deepEqual(host.shared[ASIDE], ["a", "w"]);
  repo("/work/n", "/work/a/.git");
  host.spaces = [...host.spaces, space("n", { index: 5 })];
  host.changed();
  await view.advance(100);
  assert.ok(view.find("branch:space:n"), "it hangs from the main checkout");
  assert.deepEqual(host.shared[ASIDE], ["a", "w"]);
});

test("a space set aside comes back when one of its agents is given new work", async () => {
  scene(list("a", "b", "c"));
  host.shared[ASIDE] = ["a", "b", "c"];
  host.agents = [agent("p1", "a", "idle"), agent("p2", "b", "done"), agent("p3", "c", "idle")];
  const view = mount();
  await view.advance(50);
  assert.equal(writesOf(ASIDE).length, 0);
  await agentsBecome(view, [agent("p1", "a", "working"), agent("p2", "b", "done"), agent("p3", "c", "idle")]);
  assert.deepEqual(host.shared[ASIDE], ["b", "c"]);
  await agentsBecome(view, [agent("p1", "a", "working"), agent("p2", "b", "working"), agent("p3", "c", "idle")]);
  assert.deepEqual(host.shared[ASIDE], ["c"]);
  assert.equal(arg(holding(view.find("row:space:a"), "a"), "opacity"), undefined);
});

test("a space set aside stays so through an answer, through work that was under way, and when its work ends", async () => {
  scene(list("a", "b", "c"));
  host.shared[ASIDE] = ["a", "b", "c"];
  host.agents = [agent("p1", "a", "blocked"), agent("p2", "b", "working")];
  const view = mount();
  await view.advance(50);
  await agentsBecome(view, [agent("p1", "a", "working"), agent("p2", "b", "working"), agent("p3", "c", "working")]);
  await agentsBecome(view, [agent("p1", "a", "done"), agent("p2", "b", "idle"), agent("p3", "c", "blocked")]);
  await agentsBecome(view, [agent("p1", "a", "idle"), agent("p2", "b", "idle"), agent("p3", "c", "working")]);
  assert.equal(writesOf(ASIDE).length, 0);
});

test("new work for one agent brings its space back though another agent there is blocked, and touches no other space", async () => {
  scene(list("a", "b"));
  host.shared[ASIDE] = ["a", "b"];
  host.agents = [agent("p1", "a", "blocked"), agent("p2", "a", "idle"), agent("p3", "b", "idle")];
  const view = mount();
  await view.advance(50);
  await agentsBecome(view, [agent("p1", "a", "blocked"), agent("p2", "a", "working"), agent("p3", "b", "idle")]);
  assert.deepEqual(host.shared[ASIDE], ["b"]);
});

test("a closed space is taken out of the spaces set aside, but none while another machine is still loading", async () => {
  scene(list("a", "b"));
  host.shared[ASIDE] = ["a", "b", "v"];
  host.machines = [{ name: null, layout: "ready" }, { name: "vps", layout: "loading" }];
  const view = mount();
  await view.advance(50);
  assert.equal(writesOf(ASIDE).length, 0);
  host.machines = [{ name: null, layout: "ready" }, { name: "vps", layout: "ready" }];
  host.spaces = list("a", "b", space("v", { machine: "vps" }));
  host.changed();
  await view.advance(50);
  assert.equal(writesOf(ASIDE).length, 0);
  host.spaces = list("b", space("v", { machine: "vps" }));
  host.changed();
  await view.advance(50);
  assert.deepEqual(host.shared[ASIDE], ["b", "v"]);
});

test("a garbage value for the spaces set aside is read as none, and is not written over", async () => {
  scene(list("a"));
  host.shared[ASIDE] = { a: true };
  const view = mount();
  await view.advance(100);
  assert.equal(arg(holding(view.find("row:space:a"), "a"), "opacity"), undefined);
  assert.equal(writesOf(ASIDE).length, 0);
});
