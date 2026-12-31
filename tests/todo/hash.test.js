import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host, reset } from "../fake/herdr.js";
import { ids } from "../fake/todo.js";
import { space, list } from "../space-groups/fixtures.js";
import { APP, OTHER, repo, tabs, pane, projectFile, fileOf, start, read, styleOf, fieldIn, rowTexts, type, enter, submit, key } from "./panel.js";

beforeEach(() => {
  reset({});
  localStorage.clear();
});

const FOUR = (more = {}) => ({
  files: { "app.md": projectFile(APP, "- [ ] one"), "other.md": projectFile(OTHER), "old-landing.md": projectFile("/dev/old-landing") },
  spaces: list(space("w2", { name: "other", tabs: tabs("t2") }), space("w1", { name: "app", active: true, tabs: tabs("t1") }), space("w3", { name: "api", tabs: tabs("t3") })),
  panes: [pane("t1", APP), pane("t2", OTHER), pane("t3", "/dev/api")],
  git: { [APP]: repo(APP), [OTHER]: repo(OTHER), "/dev/api": repo("/dev/api") },
  ...more,
});
const lit = (m) => ids(m.tree()).filter((id) => /^name-\d+$/.test(id) && styleOf(m.find(id), "bg") === "<selected>").map((id) => read(m, id));

test("typing # lists the open projects under the field, the shown one first and lit", async () => {
  const m = await start(FOUR());
  assert.equal(m.find("names"), null);
  await type(m, "fix #");
  assert.deepEqual(rowTexts(m, "name"), ["app current", "other", "api"]);
  assert.deepEqual(lit(m), ["app current"]);
  assert.match(read(m, "names"), /↑ ↓ move · Enter pick · Esc close$/);
});

test("letters narrow the list to the names that hold them, closed projects included", async () => {
  const m = await start(FOUR());
  await type(m, "fix #a");
  assert.deepEqual(rowTexts(m, "name"), ["app current", "api", "old-landing closed"]);
  await type(m, "fix #land");
  assert.deepEqual(rowTexts(m, "name"), ["old-landing closed"]);
  await type(m, "fix #land it");
  assert.equal(m.find("names"), null);
});

test("the arrows move through the list and around its ends, and typing starts at the top again", async () => {
  const m = await start(FOUR());
  await type(m, "fix #");
  await key(m, "down");
  assert.deepEqual(lit(m), ["other"]);
  await key(m, "up");
  await key(m, "up");
  assert.deepEqual(lit(m), ["api"]);
  await key(m, "down");
  assert.deepEqual(lit(m), ["app current"]);
  await key(m, "down");
  await type(m, "fix #a");
  assert.deepEqual(lit(m), ["app current"]);
});

test("Enter fills in the lit name and adds nothing, and the next Enter adds the to-do there", async () => {
  const m = await start(FOUR());
  await type(m, "fix #");
  await key(m, "down");
  const field = await submit(m);
  assert.equal(field.value(), "fix #other ");
  assert.deepEqual(field.range, { start: 11, end: 11 });
  assert.equal(m.find("names"), null);
  assert.deepEqual(host.fileWrites, []);
  await submit(m);
  assert.match(fileOf("other.md"), /- \[ \] fix\n$/);
  assert.equal(field.value(), "");
});

test("Tab fills in the lit name too", async () => {
  const m = await start(FOUR());
  const field = await type(m, "fix #ap");
  await key(m, "down");
  await key(m, "tab");
  assert.equal(field.value(), "fix #api ");
  assert.deepEqual(host.fileWrites, []);
});

test("a click fills in a name and leaves the keyboard in the field", async () => {
  const m = await start(FOUR());
  const field = await type(m, "fix #");
  await m.fire("name-1", "on_click");
  assert.equal(field.value(), "fix #other ");
  assert.equal(host.typing, field);
  assert.equal(m.find("names"), null);
});

test("Esc closes the list only, and the next Esc gives the keyboard back", async () => {
  const m = await start(FOUR());
  const field = await type(m, "fix #");
  field.focus();
  await key(m, "escape");
  assert.equal(m.find("names"), null);
  assert.deepEqual([field.value(), host.typing === field], ["fix #", true]);
  await key(m, "escape");
  assert.equal(host.typing, null);
});

test("a press outside the list closes it, and typing opens it again", async () => {
  const m = await start(FOUR());
  await type(m, "fix #");
  await m.fire("names", "on_mouse_down_out", {});
  assert.equal(m.find("names"), null);
  await type(m, "fix #a");
  assert.notEqual(m.find("names"), null);
});

test("a # that fits no project says it stays text, and Enter adds it as typed", async () => {
  const m = await start(FOUR());
  await type(m, "fix #zz");
  assert.equal(read(m, "no-name"), "No project matches #zz · it stays as text");
  await submit(m);
  assert.match(fileOf("app.md"), /- \[ \] fix #zz\n$/);
});

test("a number that a project's name holds is kept by closing the list first", async () => {
  const more = { files: { "app.md": projectFile(APP), "v12.md": projectFile("/dev/site-12") } };
  const m = await start(FOUR(more));
  await type(m, "fix #12");
  assert.deepEqual(rowTexts(m, "name"), ["site-12 closed"]);
  await key(m, "escape");
  await submit(m);
  assert.match(fileOf("app.md"), /- \[ \] fix #12\n$/);
});

test("with no open project, a bare # asks for letters", async () => {
  const m = await start(FOUR({ spaces: list(space("vps/w1", { name: "far", machine: "vps", active: true, tabs: tabs("vps/t1") })), panes: [], git: {} }));
  await type(m, "fix #");
  assert.equal(read(m, "no-name"), "Type a letter of the project's name");
});

test("the arrows reach nothing while no list is open", async () => {
  const m = await start(FOUR());
  let passed = 0;
  await type(m, "fix");
  for (const name of ["up", "down", "tab"]) m.find("add").calls.find(([k]) => k === "on_key_down")[1]({ keystroke: name }, { ...m.cx, stop_propagation: () => { passed += 1; } });
  assert.equal(passed, 0);
});

test("more than eight names scroll inside the list, and the lit one is brought into view", async () => {
  const folders = Array.from({ length: 11 }, (_, i) => `/dev/p${String(i).padStart(2, "0")}`);
  const m = await start({
    spaces: list(...folders.map((folder, i) => space(`w${i}`, { active: i === 0, tabs: tabs(`t${i}`) }))),
    panes: folders.map((folder, i) => pane(`t${i}`, folder)), git: Object.fromEntries(folders.map((folder) => [folder, repo(folder)])),
  });
  await type(m, "#");
  assert.equal(rowTexts(m, "name").length, 11);
  assert.equal(styleOf(m.find("name-list"), "h"), 8 * 28);
  await key(m, "up");
  assert.deepEqual(lit(m), ["p10"]);
  assert.equal(host.scrolled.at(-1), 10);
});
