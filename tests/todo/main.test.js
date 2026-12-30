import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, reset, run, setShared } from "../fake/herdr.js";
import { mount, ids } from "../fake/todo.js";
import { stamp } from "../../mods/todo/file.js";
import { space, list } from "../space-groups/fixtures.js";

const DIR = "/home/me/.local/share/herdr-todo";
const APP = "/dev/app";
const OTHER = "/dev/other";
const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const repo = (root) => ({ common: ok(`${root}/.git\n`), toplevel: ok(`${root}\n`) });
const tabs = (...names) => names.map((id) => ({ id }));
const pane = (tab, cwd) => ({ pane: `p-${tab}`, tab, terminal: `term-${tab}`, cwd });
const projectFile = (folder, ...lines) => [`# ${folder.slice(folder.lastIndexOf("/") + 1)}`, `<!-- project: ${folder} -->`, "", ...lines, ""].join("\n");
const doneAt = (text, hour) => `- [x] ${text} <!-- done: 2026-12-30T${String(hour).padStart(2, "0")}:00:00+09:00 -->`;
const path = (name) => `${DIR}/${name}`;
const fileOf = (name) => host.files[path(name)];
const nowStamp = () => stamp(Date.now(), new Date(Date.now()).getTimezoneOffset());

const tree = (hidden) => ({
  id: "root", type: "row",
  children: [{ id: "work", type: "column", children: [{ id: "main", type: "block" }] }, { id: "todo", type: "block", hidden }],
});

const APP_SPACE = () => space("w1", { name: "app", active: true, tabs: tabs("t1") });
const TWO_FILES = () => ({
  "app.md": projectFile(APP, "- [ ] one", "- [ ] two", doneAt("old", 9)),
  "other.md": projectFile(OTHER, "- [ ] elsewhere", doneAt("their old", 10)),
});

async function start({ files = {}, spaces = list(APP_SPACE()), panes = [pane("t1", APP)], git = { [APP]: repo(APP) }, hidden = false, before } = {}) {
  host.files = Object.fromEntries(Object.entries(files).map(([name, text]) => [path(name), text]));
  host.spaces = spaces;
  host.panes = panes;
  host.git = git;
  host.layout = tree(hidden);
  before?.();
  const m = mount();
  await m.advance(0);
  return m;
}

const words = (el) => (typeof el === "string" ? [el] : el ? el.kids.flatMap(words) : []);
const read = (m, id) => words(m.find(id)).join(" ");
const styleOf = (el, key) => el.calls.find(([name]) => name === key)?.[1];
const within = (el, test) => (!el || typeof el !== "object" ? [] : [...(test(el) ? [el] : []), ...el.kids.flatMap((kid) => within(kid, test))]);
const fieldIn = (m, id) => within(m.find(id), (el) => el.kind === "input")[0].src;
const rowTexts = (m, prefix) => ids(m.tree()).filter((id) => new RegExp(`^${prefix}-\\d+$`).test(id)).map((id) => read(m, id));

async function type(m, text, id = "add") {
  const field = fieldIn(m, id);
  field.set_value(text);
  field.emit("change", m.cx);
  await m.advance(0);
  return field;
}

async function enter(m, text, id = "add") {
  const field = await type(m, text, id);
  field.emit("submit", m.cx);
  await m.advance(0);
  return field;
}

beforeEach(() => {
  reset({});
  localStorage.clear();
});

test("the header counts the open to-dos of the shown tab, and the tabs name the project and All", async () => {
  const m = await start({ files: TWO_FILES() });
  assert.deepEqual(words(m.find("todo")).slice(0, 2), ["To-do", "2 open"]);
  assert.equal(read(m, "tab-project"), "app 2");
  assert.equal(read(m, "tab-all"), "All 3");
  assert.equal(styleOf(m.find("tab-project"), "bg"), "<selected>");
  assert.deepEqual(rowTexts(m, "item"), ["one", "two"]);
});

test("the All tab shows every list, and stays chosen after a restart", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("tab-all", "on_click");
  assert.equal(read(m, "open-count"), "3 open");
  assert.deepEqual(rowTexts(m, "item"), ["one app", "two app", "elsewhere other"]);
  assert.equal(styleOf(m.find("tab-all"), "bg"), "<selected>");
  assert.equal(localStorage.getItem("todo.tab"), "all");
  const again = await start({ files: TWO_FILES() });
  assert.equal(styleOf(again.find("tab-all"), "bg"), "<selected>");
  await again.fire("tab-project", "on_click");
  assert.equal(localStorage.getItem("todo.tab"), "project");
  assert.deepEqual(rowTexts(again, "item"), ["one", "two"]);
});

test("a worktree's space shows the main checkout's list", async () => {
  const m = await start({
    files: TWO_FILES(),
    spaces: list(space("w2", { name: "feature", active: true, tabs: tabs("t1") })),
    panes: [pane("t1", "/worktrees/app/feature")],
    git: { "/worktrees/app/feature": { common: ok(`${APP}/.git\n`), toplevel: ok("/worktrees/app/feature\n") } },
  });
  assert.equal(read(m, "tab-project"), "app 2");
  assert.deepEqual(rowTexts(m, "item"), ["one", "two"]);
});

test("a space whose second tab is in the repository shows the repository's list", async () => {
  const m = await start({
    files: TWO_FILES(),
    spaces: list(space("w3", { name: "blog", active: true, tabs: tabs("t1", "t2") })),
    panes: [pane("t1", "/workspace"), pane("t2", `${APP}/src`)],
    git: { [`${APP}/src`]: repo(APP) },
  });
  assert.equal(read(m, "tab-project"), "app 2");
});

test("git is asked once for each folder, in that folder", async () => {
  await start({ files: TWO_FILES() });
  const asked = host.execs.filter(([command]) => command === "git").map(([, args]) => args.slice(0, 2).join(" "));
  assert.deepEqual(asked, [`-C ${APP}`]);
});

test("a space with no terminal in a repository has its own list, made under its name", async () => {
  const m = await start({
    spaces: list(space("w7", { name: "JUMBO-APP", active: true, tabs: tabs("t1") })),
    panes: [pane("t1", "/workspace")],
    git: {},
  });
  assert.equal(read(m, "tab-project"), "JUMBO-APP 0");
  await enter(m, "first");
  assert.equal(fileOf("JUMBO-APP.md"), "# JUMBO-APP\n<!-- space: w7 -->\n\n- [ ] first\n");
  assert.deepEqual(rowTexts(m, "item"), ["first"]);
});

test("a renamed space keeps its list, and the next write fixes the title line", async () => {
  const m = await start({
    files: { "JUMBO-APP.md": "# JUMBO-APP\n<!-- space: w7 -->\n\n- [ ] first\n" },
    spaces: list(space("w7", { name: "JUMBO-APP", active: true, tabs: tabs("t1") })),
    panes: [pane("t1", "/workspace")],
    git: {},
  });
  host.spaces = list(space("w7", { name: "Jumbo", named: true, active: true, tabs: tabs("t1") }));
  host.changed();
  await m.advance(0);
  assert.equal(read(m, "tab-project"), "Jumbo 1");
  await enter(m, "second");
  assert.equal(fileOf("JUMBO-APP.md"), "# Jumbo\n<!-- space: w7 -->\n\n- [ ] first\n- [ ] second\n");
  assert.deepEqual(Object.keys(host.files), [path("JUMBO-APP.md")]);
});

test("Enter adds the to-do to the end of the project's file and empties the field", async () => {
  const m = await start({ files: TWO_FILES() });
  const field = await enter(m, "  three\n");
  assert.equal(fileOf("app.md"), projectFile(APP, "- [ ] one", "- [ ] two", doneAt("old", 9), "- [ ] three"));
  assert.equal(field.value(), "");
  assert.deepEqual(rowTexts(m, "item"), ["one", "two", "three"]);
  assert.equal(read(m, "open-count"), "3 open");
});

test("a project's first to-do makes its file with the title and the owner", async () => {
  const m = await start();
  assert.equal(read(m, "tab-project"), "app 0");
  await enter(m, "first");
  assert.equal(fileOf("app.md"), "# app\n<!-- project: /dev/app -->\n\n- [ ] first\n");
  assert.deepEqual(host.fileWrites.map(([file, , expected]) => [file, expected]), [[path("app.md"), null]]);
});

test("in the All tab a to-do still goes to the shown project", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("tab-all", "on_click");
  await enter(m, "three");
  assert.match(fileOf("app.md"), /- \[ \] three\n$/);
  assert.equal(fileOf("other.md"), TWO_FILES()["other.md"]);
});

test("#name sends the to-do to that project's file, without the #name", async () => {
  const m = await start({ files: TWO_FILES() });
  await enter(m, "#other fix it");
  assert.match(fileOf("other.md"), /- \[ \] fix it\n$/);
  assert.equal(fileOf("app.md"), TWO_FILES()["app.md"]);
  await enter(m, "close #123");
  assert.match(fileOf("app.md"), /- \[ \] close #123\n$/);
});

test("#name of an open space with no list yet makes that space's list", async () => {
  const m = await start({
    spaces: list(APP_SPACE(), space("w7", { name: "JUMBO-APP", tabs: tabs("t2") })),
    panes: [pane("t1", APP), pane("t2", "/workspace")],
  });
  await enter(m, "#jumbo-app ship");
  assert.equal(fileOf("JUMBO-APP.md"), "# JUMBO-APP\n<!-- space: w7 -->\n\n- [ ] ship\n");
});

test("white space alone, or a #name alone, adds nothing", async () => {
  const m = await start({ files: TWO_FILES() });
  await enter(m, "   ");
  const field = await enter(m, "#other");
  assert.deepEqual(host.fileWrites, []);
  assert.equal(field.value(), "#other");
});

test("while a #name is typed, the projects it could mean are listed under the field", async () => {
  const m = await start({ files: TWO_FILES() });
  assert.equal(m.find("sug-0"), null);
  await type(m, "fix #o");
  assert.deepEqual(rowTexts(m, "sug"), ["other"]);
  await type(m, "fix #");
  assert.deepEqual(rowTexts(m, "sug"), ["app", "other"]);
  await type(m, "fix #zz");
  assert.equal(m.find("sug-0"), null);
});

test("a click on a suggestion finishes the name and leaves the keyboard in the field", async () => {
  const m = await start({ files: TWO_FILES() });
  const field = await type(m, "fix #o");
  await m.fire("sug-0", "on_click");
  assert.equal(field.value(), "fix #other ");
  assert.equal(host.typing, field);
  assert.deepEqual(field.range, { start: 11, end: 11 });
  assert.equal(m.find("sug-0"), null);
});

test("a space on another computer: the project tab says so, All is shown, and a to-do needs a #name", async () => {
  const m = await start({
    files: TWO_FILES(),
    spaces: list(space("vps/w1", { name: "far", machine: "vps", active: true, tabs: tabs("vps/t1") })),
    panes: [pane("vps/t1", "/srv/app")],
    git: {},
  });
  assert.equal(read(m, "tab-project"), "Other computer");
  assert.equal(m.find("tab-project").calls.some(([name]) => name === "on_click"), false);
  assert.equal(styleOf(m.find("tab-all"), "bg"), "<selected>");
  assert.equal(read(m, "open-count"), "3 open");
  assert.equal(host.execs.some(([command]) => command === "git"), false);
  const field = await enter(m, "do it");
  assert.deepEqual(host.fileWrites, []);
  assert.equal(read(m, "note"), "This space is on another computer. Name a project with #name.");
  assert.equal(field.value(), "do it");
  await type(m, "do it #app");
  assert.equal(m.find("note"), null);
  await enter(m, "do it #app");
  assert.match(fileOf("app.md"), /- \[ \] do it\n$/);
});

test("a click on the circle writes the done time and moves the row to Done", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("tick-0", "on_click");
  assert.equal(fileOf("app.md"), projectFile(APP, `- [x] one <!-- done: ${nowStamp()} -->`, "- [ ] two", doneAt("old", 9)));
  assert.deepEqual(rowTexts(m, "item"), ["two"]);
  assert.deepEqual(rowTexts(m, "done"), ["old", "one"]);
  assert.equal(read(m, "open-count"), "1 open");
});

test("a click on a Done check opens the to-do again and removes the time", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("untick-0", "on_click");
  assert.equal(fileOf("app.md"), projectFile(APP, "- [ ] one", "- [ ] two", "- [ ] old"));
  assert.deepEqual(rowTexts(m, "item"), ["one", "two", "old"]);
  assert.equal(m.find("done-head"), null);
});

test("the cross shows only on the row under the pointer, and removes the to-do at once", async () => {
  const m = await start({ files: TWO_FILES() });
  assert.equal(m.find("del-1"), null);
  await m.fire("item-1", "on_hover", true);
  assert.notEqual(m.find("del-1"), null);
  assert.equal(m.find("del-0"), null);
  await m.fire("del-1", "on_click");
  assert.equal(fileOf("app.md"), projectFile(APP, "- [ ] one", doneAt("old", 9)));
  await m.fire("item-0", "on_hover", true);
  await m.fire("item-0", "on_hover", false);
  assert.equal(m.find("del-0"), null);
});

test("of two to-dos with the same text, a click on the second changes the second", async () => {
  const m = await start({ files: { "app.md": projectFile(APP, "- [ ] same", "- [ ] other", "- [ ] same") } });
  await m.fire("tick-2", "on_click");
  assert.equal(fileOf("app.md"), projectFile(APP, "- [ ] same", "- [ ] other", `- [x] same <!-- done: ${nowStamp()} -->`));
});

test("a done row has the cross too, and it removes that row only", async () => {
  const m = await start({ files: TWO_FILES() });
  assert.equal(m.find("done-del-0"), null);
  await m.fire("done-0", "on_hover", true);
  await m.fire("done-del-0", "on_click");
  assert.equal(fileOf("app.md"), projectFile(APP, "- [ ] one", "- [ ] two"));
});

test("a row shows its whole text when the pointer rests on it", async () => {
  const m = await start({ files: { "app.md": projectFile(APP, "- [ ] a very long to-do that does not fit in one line of the panel") } });
  assert.equal(styleOf(m.find("item-0"), "tooltip"), "a very long to-do that does not fit in one line of the panel");
  assert.equal(m.find("text-0").calls.some(([name]) => name === "truncate"), true);
});

test("in All a row names its project, and a click changes that row's file", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("tab-all", "on_click");
  assert.equal(read(m, "item-2"), "elsewhere other");
  await m.fire("tick-2", "on_click");
  assert.equal(fileOf("other.md"), projectFile(OTHER, `- [x] elsewhere <!-- done: ${nowStamp()} -->`, doneAt("their old", 10)));
  assert.equal(fileOf("app.md"), TWO_FILES()["app.md"]);
});

test("a double press on an open to-do's text turns the row into a field holding the text", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("text-0", "on_mouse_down", "left", { click_count: 1 });
  assert.equal(m.find("edit"), null);
  await m.fire("text-0", "on_mouse_down", "left", { click_count: 2 });
  const field = fieldIn(m, "edit");
  assert.equal(field.value(), "one");
  await m.advance(0);
  assert.equal(host.typing, field);
  assert.deepEqual(rowTexts(m, "item"), ["two"]);
});

test("Enter in the edit field saves the new text", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("text-0", "on_mouse_down", "left", { click_count: 2 });
  await enter(m, "one, changed", "edit");
  assert.equal(fileOf("app.md"), projectFile(APP, "- [ ] one, changed", "- [ ] two", doneAt("old", 9)));
  assert.equal(m.find("edit"), null);
  assert.deepEqual(rowTexts(m, "item"), ["one, changed", "two"]);
});

test("Escape in the edit field leaves the old text", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("text-0", "on_mouse_down", "left", { click_count: 2 });
  const field = await type(m, "thrown away", "edit");
  await m.fire("edit", "on_key_down", { keystroke: "escape" });
  assert.equal(m.find("edit"), null);
  assert.deepEqual(host.fileWrites, []);
  assert.equal(host.typing, null);
  field.emit("blur", m.cx);
  await m.advance(0);
  assert.deepEqual(host.fileWrites, []);
});

test("an emptied edit field leaves the old text", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("text-0", "on_mouse_down", "left", { click_count: 2 });
  await enter(m, "  ", "edit");
  assert.deepEqual(host.fileWrites, []);
  assert.deepEqual(rowTexts(m, "item"), ["one", "two"]);
});

test("a press outside the edit field, or the keyboard leaving it, saves", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("text-0", "on_mouse_down", "left", { click_count: 2 });
  await type(m, "by a press", "edit");
  await m.fire("edit", "on_mouse_down_out", {});
  assert.match(fileOf("app.md"), /- \[ \] by a press\n/);
  await m.fire("text-1", "on_mouse_down", "left", { click_count: 2 });
  const field = await type(m, "by leaving", "edit");
  field.emit("blur", m.cx);
  await m.advance(0);
  assert.match(fileOf("app.md"), /- \[ \] by leaving\n/);
  assert.equal(host.fileWrites.length, 2);
});

test("a done to-do does not edit", async () => {
  const m = await start({ files: TWO_FILES() });
  assert.deepEqual(within(m.find("done-0"), (el) => el.calls.some(([name]) => name === "on_mouse_down")), []);
});

const MANY_DONE = () => ({ "app.md": projectFile(APP, "- [ ] open", ...Array.from({ length: 17 }, (_, i) => doneAt(`d${i}`, i))) });

test("Done shows its count and the newest five, then ten more at a time", async () => {
  const m = await start({ files: MANY_DONE() });
  assert.equal(read(m, "done-head"), "Done 17 Clear");
  assert.deepEqual(rowTexts(m, "done"), ["d16", "d15", "d14", "d13", "d12"]);
  assert.equal(read(m, "more"), "Show 10 more");
  await m.fire("more", "on_click");
  assert.equal(rowTexts(m, "done").length, 15);
  await m.fire("more", "on_click");
  assert.equal(rowTexts(m, "done").length, 17);
  assert.equal(m.find("more"), null);
});

test("Done goes back to five rows when the tab or the project changes", async () => {
  const m = await start({
    files: { ...MANY_DONE(), "other.md": projectFile(OTHER, doneAt("theirs", 1)) },
    spaces: list(APP_SPACE(), space("w2", { name: "other", tabs: tabs("t2") })),
    panes: [pane("t1", APP), pane("t2", OTHER)],
    git: { [APP]: repo(APP), [OTHER]: repo(OTHER) },
  });
  await m.fire("more", "on_click");
  await m.fire("tab-all", "on_click");
  assert.equal(rowTexts(m, "done").length, 5);
  await m.fire("more", "on_click");
  await m.fire("tab-project", "on_click");
  assert.equal(rowTexts(m, "done").length, 5);
  await m.fire("more", "on_click");
  host.spaces = list({ ...APP_SPACE(), active: false }, space("w2", { name: "other", active: true, tabs: tabs("t2") }));
  host.changed();
  await m.advance(0);
  assert.deepEqual(rowTexts(m, "done"), ["theirs"]);
  host.spaces = list(APP_SPACE(), space("w2", { name: "other", tabs: tabs("t2") }));
  host.changed();
  await m.advance(0);
  assert.equal(rowTexts(m, "done").length, 5);
});

test("Done folds, and stays folded after a restart", async () => {
  const m = await start({ files: MANY_DONE() });
  await m.fire("fold", "on_click");
  assert.deepEqual(rowTexts(m, "done"), []);
  assert.equal(m.find("more"), null);
  assert.equal(read(m, "done-head"), "Done 17 Clear");
  assert.equal(localStorage.getItem("todo.folded"), "1");
  const again = await start({ files: MANY_DONE() });
  assert.deepEqual(rowTexts(again, "done"), []);
  await again.fire("fold", "on_click");
  assert.equal(rowTexts(again, "done").length, 5);
  assert.equal(localStorage.getItem("todo.folded"), "0");
});

test("Clear asks once more, then removes the shown project's done to-dos only", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("clear", "on_click");
  assert.equal(read(m, "clear"), "Clear 1?");
  assert.deepEqual(host.fileWrites, []);
  await m.fire("clear", "on_click");
  assert.equal(fileOf("app.md"), projectFile(APP, "- [ ] one", "- [ ] two"));
  assert.equal(fileOf("other.md"), TWO_FILES()["other.md"]);
  assert.equal(m.find("done-head"), null);
});

test("Clear in All removes the done to-dos of every file", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("tab-all", "on_click");
  await m.fire("clear", "on_click");
  assert.equal(read(m, "clear"), "Clear 2?");
  await m.fire("clear", "on_click");
  assert.equal(fileOf("app.md"), projectFile(APP, "- [ ] one", "- [ ] two"));
  assert.equal(fileOf("other.md"), projectFile(OTHER, "- [ ] elsewhere"));
});

test("Clear not confirmed within 3 seconds is Clear again, and nothing was removed", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("clear", "on_click");
  await m.advance(2999);
  assert.equal(read(m, "clear"), "Clear 1?");
  await m.advance(1);
  assert.equal(read(m, "clear"), "Clear");
  await m.fire("clear", "on_click");
  assert.equal(read(m, "clear"), "Clear 1?");
  assert.deepEqual(host.fileWrites, []);
});

test("a Clear asked in one tab is not confirmed by a click in the other", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("clear", "on_click");
  await m.fire("tab-all", "on_click");
  assert.equal(read(m, "clear"), "Clear");
  await m.fire("clear", "on_click");
  assert.deepEqual(host.fileWrites, []);
});

test("a file changed outside shows without a click", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.advance(1000);
  host.files[path("app.md")] = projectFile(APP, "- [ ] from the editor");
  host.files[path("new.md")] = projectFile("/dev/new", "- [ ] brand new");
  host.touch([path("app.md"), path("new.md")]);
  await m.advance(0);
  assert.deepEqual(rowTexts(m, "item"), ["from the editor"]);
  assert.equal(read(m, "tab-all"), "All 3");
});

test("the folder is watched from before each read, so no change falls between", async () => {
  await start({ files: TWO_FILES() });
  assert.deepEqual(host.watches.map((w) => w.dir), [DIR]);
});

test("a folder that cannot be watched is tried again every 5 seconds", async () => {
  const m = await start({ files: TWO_FILES(), before: () => { host.watchFails = true; } });
  assert.deepEqual(rowTexts(m, "item"), ["one", "two"]);
  host.files[path("app.md")] = projectFile(APP, "- [ ] later");
  await m.advance(4999);
  assert.deepEqual(rowTexts(m, "item"), ["one", "two"]);
  host.watchFails = false;
  await m.advance(1);
  assert.deepEqual(rowTexts(m, "item"), ["later"]);
  assert.equal(host.watches.length, 1);
});

test("the panel's own change shows at once even while the folder cannot be watched", async () => {
  const m = await start({ before: () => { host.watchFails = true; } });
  await enter(m, "first");
  assert.deepEqual(rowTexts(m, "item"), ["first"]);
  await m.fire("tick-0", "on_click");
  assert.deepEqual(rowTexts(m, "done"), ["first"]);
});

test("an edit field is freed once the row is drawn without it", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("text-0", "on_mouse_down", "left", { click_count: 2 });
  const field = fieldIn(m, "edit");
  field.set_value("changed");
  field.emit("submit", m.cx);
  assert.equal(field.released, undefined);
  await m.advance(0);
  assert.equal(field.released, true);
});

test("a file that cannot be read is shown as an error, and no new list is made while it is there", async () => {
  const m = await start({ files: { "big.md": { error: "larger than 1 MiB" }, "other.md": TWO_FILES()["other.md"] } });
  assert.equal(read(m, "error-0"), "big.md could not be read: larger than 1 MiB");
  const field = await enter(m, "first");
  assert.deepEqual(host.fileWrites, []);
  assert.equal(read(m, "note"), "big.md could not be read. Fix or remove it, then add again.");
  assert.equal(field.value(), "first");
  await enter(m, "#other still works");
  assert.match(fileOf("other.md"), /- \[ \] still works\n$/);
  assert.deepEqual(fileOf("big.md"), { error: "larger than 1 MiB" });
});

test("a file that keeps changing under the panel: one notification, the file left alone, the text given back", async () => {
  const m = await start({ files: TWO_FILES() });
  let n = 0;
  host.afterRead = (file) => {
    if (file === path("app.md")) host.files[file] += `- [ ] outside ${++n}\n`;
  };
  const field = await enter(m, "mine");
  assert.deepEqual(host.notes.map((note) => [note.title, note.level]), [["The to-do was not saved", "error"]]);
  assert.doesNotMatch(fileOf("app.md"), /mine/);
  assert.equal(field.value(), "mine");
  assert.deepEqual(host.fileWrites, []);
});

test("a file that is gone when a row is clicked changes nothing and the row goes", async () => {
  const m = await start({ files: TWO_FILES() });
  delete host.files[path("app.md")];
  await m.fire("tick-0", "on_click");
  assert.deepEqual(host.fileWrites, []);
  assert.deepEqual(host.notes, []);
  assert.deepEqual(rowTexts(m, "item"), []);
});

test("opened by the button just now, the panel takes the keyboard into the add field", async () => {
  const m = await start({ before: () => { host.shared["todo.opened"] = Date.now() - 100; } });
  assert.equal(host.typing, fieldIn(m, "add"));
});

test("a panel that comes back open at start does not take the keyboard", async () => {
  await start({ before: () => { host.shared["todo.opened"] = Date.now() - 2001; } });
  assert.equal(host.typing, null);
});

test("opened again by the button, the panel takes the keyboard once it is shown", async () => {
  const m = await start({ hidden: true });
  setShared("todo.opened", Date.now());
  await m.advance(0);
  assert.equal(host.typing, null);
  run("layout.show", { id: "todo" });
  await m.advance(0);
  assert.equal(host.typing, fieldIn(m, "add"));
});

test("Escape in the add field gives the keyboard back", async () => {
  const m = await start({ before: () => { host.shared["todo.opened"] = Date.now(); } });
  await m.fire("add", "on_key_down", { keystroke: "a" });
  assert.equal(host.typing, fieldIn(m, "add"));
  await m.fire("add", "on_key_down", { keystroke: "escape" });
  assert.equal(host.typing, null);
});

test("the blur command and the panel going hidden give the keyboard back", async () => {
  const m = await start({ before: () => { host.shared["todo.opened"] = Date.now(); } });
  run("todo.blur");
  await m.advance(0);
  assert.equal(host.typing, null);
  fieldIn(m, "add").focus();
  run("layout.hide", { id: "todo" });
  await m.advance(0);
  assert.equal(host.typing, null);
});

test("the panel reads the folder again when it is shown again", async () => {
  const m = await start({ files: TWO_FILES() });
  run("layout.hide", { id: "todo" });
  await m.advance(0);
  host.watches.length = 0;
  host.files[path("app.md")] = projectFile(APP, "- [ ] changed while hidden");
  run("layout.show", { id: "todo" });
  await m.advance(0);
  assert.deepEqual(rowTexts(m, "item"), ["changed while hidden"]);
});

test("a folder git could not be asked about counts as no repository, and is asked again when the panel shows again", async () => {
  const m = await start({ files: TWO_FILES(), git: { [APP]: "unreachable" } });
  assert.equal(read(m, "tab-project"), "app 0");
  assert.deepEqual(rowTexts(m, "item"), []);
  host.git = { [APP]: repo(APP) };
  run("layout.hide", { id: "todo" });
  await m.advance(0);
  run("layout.show", { id: "todo" });
  await m.advance(0);
  assert.equal(read(m, "tab-project"), "app 2");
  assert.deepEqual(rowTexts(m, "item"), ["one", "two"]);
});

test("a circle takes the color of the topmost space that uses its project, and is dim with none", async () => {
  const m = await start({ files: TWO_FILES(), before: () => { host.shared["space.colors"] = { w1: "#d9534f" }; } });
  await m.fire("tab-all", "on_click");
  const ring = (id) => styleOf(within(m.find(id), (el) => el.kind === "svg")[0], "text_color");
  assert.equal(ring("tick-0"), "#d9534f");
  assert.equal(ring("tick-2"), "<dim>");
});

test("an empty list says so, but not before the folder was read", async () => {
  host.files = {};
  host.spaces = list(APP_SPACE());
  host.panes = [pane("t1", APP)];
  host.git = { [APP]: repo(APP) };
  host.layout = tree(false);
  const m = mount();
  assert.equal(m.find("empty"), null);
  await m.advance(0);
  assert.equal(read(m, "empty"), "No to-dos yet");
});

test("under herdr-app check nothing is run, read, written or watched", async () => {
  const m = await start({ files: TWO_FILES(), before: () => { host.checking = true; } });
  assert.deepEqual([host.execs, host.fileReads, host.fileWrites, host.watches, host.waiting], [[], [], [], [], []]);
  assert.equal(read(m, "open-count"), "0 open");
});

test("the panel and the button read the layout with the same code", () => {
  const text = (mod) => readFileSync(new URL(`../../mods/${mod}/shown.js`, import.meta.url), "utf8");
  assert.equal(text("todo").replace("mods/todo-button/shown.js", "X"), text("todo-button").replace("mods/todo/shown.js", "X"));
});

const finds = () => host.execs.filter(([command]) => command === "find").length;
const handler = (m, id, name) => m.find(id).calls.find(([key]) => key === name).at(-1);

test("a change that comes right after a read is shown a moment later, not lost", async () => {
  const m = await start({ files: TWO_FILES() });
  host.files[path("app.md")] = projectFile(APP, "- [ ] from the editor");
  host.touch([path("app.md")]);
  await m.advance(249);
  assert.deepEqual(rowTexts(m, "item"), ["one", "two"]);
  await m.advance(1);
  assert.deepEqual(rowTexts(m, "item"), ["from the editor"]);
});

test("a watch that answers without waiting does not make the panel read the folder in a busy loop", async () => {
  const m = await start({ files: TWO_FILES(), before: () => { host.watchNow = 40; } });
  assert.equal(finds(), 1);
  await m.advance(1000);
  assert.equal(finds(), 5);
});

test("while git is asked about a new folder, the space stays on its project: an open edit and the Done rows stay", async () => {
  const m = await start({
    files: MANY_DONE(),
    spaces: list(space("w1", { name: "app", active: true, tabs: tabs("t1", "t2") })),
    panes: [pane("t2", APP)],
    git: { [APP]: repo(APP), "/elsewhere": "stuck" },
  });
  await m.fire("more", "on_click");
  await m.fire("text-0", "on_mouse_down", "left", { click_count: 2 });
  await type(m, "half typed", "edit");
  host.panes = [pane("t1", "/elsewhere"), pane("t2", APP)];
  host.changed();
  await m.advance(0);
  assert.equal(read(m, "tab-project"), "app 1");
  assert.equal(fieldIn(m, "edit").value(), "half typed");
  assert.equal(rowTexts(m, "done").length, 15);
  assert.deepEqual(host.fileWrites, []);
});

test("when git cannot answer for a new folder, the space stays on its project and a to-do goes there", async () => {
  const m = await start({ files: TWO_FILES() });
  host.panes = [pane("t1", `${APP}/src`)];
  host.git = { [APP]: repo(APP), [`${APP}/src`]: "unreachable" };
  host.changed();
  await m.advance(0);
  assert.equal(read(m, "tab-project"), "app 2");
  await enter(m, "typed while git is down");
  assert.match(fileOf("app.md"), /- \[ \] typed while git is down\n$/);
  assert.deepEqual(Object.keys(host.files).sort(), [path("app.md"), path("other.md")]);
  host.git = { [APP]: repo(APP), [`${APP}/src`]: repo(APP) };
  run("layout.hide", { id: "todo" });
  await m.advance(0);
  run("layout.show", { id: "todo" });
  await m.advance(0);
  assert.equal(read(m, "tab-project"), "app 3");
  assert.equal(host.execs.filter(([command, args]) => command === "git" && args[1] === `${APP}/src`).length, 2);
});

test("until git answers for a space's first folder, the project tab waits and a to-do is not taken", async () => {
  const m = await start({ files: TWO_FILES(), git: { [APP]: "stuck" } });
  assert.equal(read(m, "tab-project"), "…");
  assert.equal(read(m, "open-count"), "0 open");
  assert.deepEqual(rowTexts(m, "item"), []);
  assert.equal(m.find("empty"), null);
  const field = await enter(m, "too early");
  assert.equal(read(m, "note"), "Still finding this space's project. Press Enter again.");
  assert.equal(field.value(), "too early");
  assert.deepEqual(host.fileWrites, []);
});

test("with no space in view, All is shown and a to-do needs a #name", async () => {
  const m = await start({ files: TWO_FILES(), spaces: list({ ...APP_SPACE(), active: false }) });
  assert.equal(read(m, "tab-project"), "No space");
  assert.equal(read(m, "open-count"), "3 open");
  await enter(m, "where to");
  assert.equal(read(m, "note"), "No space is shown. Name a project with #name.");
  assert.deepEqual(host.fileWrites, []);
});

test("a folder that cannot be listed is shown as an error, and no list file is made blind", async () => {
  const m = await start({ files: TWO_FILES(), before: () => { host.findFails = true; } });
  assert.equal(read(m, "error-0"), "The list folder could not be read");
  assert.equal(m.find("empty"), null);
  const field = await enter(m, "first");
  assert.equal(read(m, "note"), "The list folder could not be read. Press Enter again.");
  assert.equal(field.value(), "first");
  assert.deepEqual(host.fileWrites, []);
});

test("a list file removed just before the write is made again with the to-do", async () => {
  const m = await start({ files: { "app.md": projectFile(APP, "- [ ] one") } });
  let reads = 0;
  host.afterRead = (file) => {
    if (file === path("app.md") && ++reads === 1) delete host.files[file];
  };
  await enter(m, "two");
  assert.equal(fileOf("app.md"), "# app\n<!-- project: /dev/app -->\n\n- [ ] two\n");
  assert.deepEqual(host.notes, []);
});

test("a click whose file keeps changing posts one notification and leaves the file", async () => {
  const m = await start({ files: TWO_FILES() });
  let n = 0;
  host.afterRead = (file) => {
    if (file === path("app.md")) host.files[file] += `- [ ] outside ${++n}\n`;
  };
  await m.fire("tick-0", "on_click");
  assert.deepEqual(host.notes.map((note) => note.title), ["The to-do was not saved"]);
  assert.doesNotMatch(fileOf("app.md"), /\[x\]  ?one/);
  assert.deepEqual(host.fileWrites, []);
});

test("an edit whose to-do was removed outside closes without writing", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("text-0", "on_mouse_down", "left", { click_count: 2 });
  const field = await type(m, "half typed", "edit");
  await m.advance(1000);
  host.files[path("app.md")] = projectFile(APP, "- [ ] two");
  host.touch([path("app.md")]);
  await m.advance(0);
  assert.equal(m.find("edit"), null);
  assert.deepEqual(rowTexts(m, "item"), ["two"]);
  assert.equal(field.released, true);
  await m.advance(1000);
  host.files[path("app.md")] = TWO_FILES()["app.md"];
  host.touch([path("app.md")]);
  await m.advance(0);
  assert.equal(m.find("edit"), null);
  assert.deepEqual(rowTexts(m, "item"), ["one", "two"]);
  assert.deepEqual(host.fileWrites, []);
});

test("text typed while a to-do was being saved is not replaced when the save fails", async () => {
  const m = await start({ files: TWO_FILES() });
  let n = 0;
  host.afterRead = (file) => {
    if (file === path("app.md")) host.files[file] += `- [ ] outside ${++n}\n`;
  };
  const field = await type(m, "mine");
  field.emit("submit", m.cx);
  field.set_value("next thought");
  await m.advance(0);
  assert.equal(field.value(), "next thought");
  assert.equal(host.notes.length, 1);
});

test("a file that is gone between the listing and the read is passed over", async () => {
  const m = await start({ files: { ...TWO_FILES(), "gone.md": null } });
  assert.equal(m.find("error-0"), null);
  assert.deepEqual(rowTexts(m, "item"), ["one", "two"]);
  assert.equal(read(m, "tab-all"), "All 3");
});

test("a click that changes nothing does not write a space's list just to bring its title up to date", async () => {
  const old = "# Old name\n<!-- space: w7 -->\n\n- [ ] first\n";
  const m = await start({
    files: { "notes.md": old },
    spaces: list(space("w7", { name: "JUMBO-APP", active: true, tabs: tabs("t1") })),
    panes: [pane("t1", "/workspace")],
    git: {},
  });
  host.files[path("notes.md")] = "# Old name\n<!-- space: w7 -->\n\n- [ ] reworded outside\n";
  await m.fire("tick-0", "on_click");
  assert.deepEqual(host.fileWrites, []);
  assert.match(fileOf("notes.md"), /^# Old name\n/);
});

test("a double press on another row while one is edited saves the first and opens the second", async () => {
  const m = await start({ files: TWO_FILES() });
  await m.fire("text-0", "on_mouse_down", "left", { click_count: 2 });
  await type(m, "one, changed", "edit");
  // One press, as Herdr delivers it: it lands outside the first field and on the second row's text before any blur.
  handler(m, "edit", "on_mouse_down_out")({}, m.cx);
  handler(m, "text-1", "on_mouse_down")({ click_count: 2 }, m.cx);
  await m.advance(0);
  assert.match(fileOf("app.md"), /- \[ \] one, changed\n/);
  assert.equal(fieldIn(m, "edit").value(), "two");
  assert.equal(host.typing, fieldIn(m, "edit"));
  assert.equal(host.fileWrites.length, 1);
});
