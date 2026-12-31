import { test } from "node:test";
import assert from "node:assert/strict";
import { readLists, listFor, nameOf, rowsOf, shownDone, knownProjects, colorsOf } from "../../mods/todo/lists.js";
import { space, list } from "../space-groups/fixtures.js";

const DIR = "/home/me/.local/share/herdr-todo";
const file = (name, text) => ({ file: name, path: `${DIR}/${name}`, text });
const projectFile = (name, folder, ...lines) => file(name, [`# ${name}`, `<!-- project: ${folder} -->`, "", ...lines, ""].join("\n"));
const spaceFile = (name, id, title, ...lines) => file(name, [`# ${title}`, `<!-- space: ${id} -->`, "", ...lines, ""].join("\n"));
const done = (text, time) => `- [x] ${text} <!-- done: ${time} -->`;
const project = (folder) => ({ kind: "project", key: `project:${folder}`, folder, name: folder.slice(folder.lastIndexOf("/") + 1) });
const own = (s) => ({ kind: "space", key: `space:${s.id}`, id: s.id, name: s.name });

test("files are read in file-name order, each with its owner's key", () => {
  const lists = readLists([projectFile("b.md", "/r/b", "- [ ] one"), spaceFile("A.md", "w7", "JUMBO-APP")]);
  assert.deepEqual(lists.map((l) => [l.file, l.key, l.title, l.items.length, l.error]), [
    ["A.md", "space:w7", "JUMBO-APP", 0, null], ["b.md", "project:/r/b", "b.md", 1, null],
  ]);
  assert.equal(lists[1].path, `${DIR}/b.md`);
});

test("a file that could not be read is a list with an error and no items", () => {
  const [bad] = readLists([{ file: "big.md", path: `${DIR}/big.md`, error: "larger than 1 MiB" }]);
  assert.deepEqual(bad, { file: "big.md", path: `${DIR}/big.md`, key: null, owner: null, title: null, items: [], error: "larger than 1 MiB" });
});

test("of two files that name one owner, the first by file name is the project's list", () => {
  const lists = readLists([projectFile("app-2.md", "/r/app", "- [ ] second"), projectFile("app.md", "/r/app", "- [ ] first")]);
  assert.equal(listFor(lists, "project:/r/app").file, "app-2.md");
  assert.equal(listFor(lists, "project:/r/other"), null);
  assert.equal(listFor(lists, null), null);
  assert.deepEqual(rowsOf(lists, [], "project:/r/app").open.map((row) => [row.text, row.file]), [["second", "app-2.md"], ["first", "app.md"]]);
});

test("a project's list is called by its folder's name, whatever its title says", () => {
  const [l] = readLists([file("x.md", "# Old title\n<!-- project: /Users/me/dev/herdr-app-config -->\n")]);
  assert.equal(nameOf(l, []), "herdr-app-config");
});

test("a space's list is called by the space's name now, else by its title, else by its file", () => {
  const [l] = readLists([spaceFile("JUMBO-APP.md", "w7", "JUMBO-APP")]);
  assert.equal(nameOf(l, list(space("w7", { name: "Jumbo" }))), "Jumbo");
  assert.equal(nameOf(l, []), "JUMBO-APP");
  const [untitled] = readLists([file("left-over.md", "<!-- space: w9 -->\n")]);
  assert.equal(nameOf(untitled, []), "left-over");
});

test("a file with no owner line, or one that could not be read, is called by its file name", () => {
  const [plain, bad] = readLists([file("notes.md", "- [ ] a\n"), { file: "zz.md", path: `${DIR}/zz.md`, error: "no" }]);
  assert.equal(nameOf(plain, []), "notes");
  assert.equal(nameOf(bad, []), "zz");
});

test("open rows keep their file's order and say where they are from", () => {
  const lists = readLists([projectFile("app.md", "/r/app", "- [ ] one", "- [x] old", "- [ ] two", "- [ ] one")]);
  const { open } = rowsOf(lists, [], "project:/r/app");
  assert.deepEqual(open.map((row) => [row.text, row.nth]), [["one", 0], ["two", 0], ["one", 1]]);
  assert.deepEqual(
    { file: open[0].file, path: open[0].path, key: open[0].key, name: open[0].name, line: open[0].line, done: open[0].done },
    { file: "app.md", path: `${DIR}/app.md`, key: "project:/r/app", name: "app", line: "- [ ] one", done: false },
  );
});

test("in all lists the shown project's rows come first, then the others by name without case", () => {
  const lists = readLists([
    projectFile("alpha.md", "/r/alpha", "- [ ] a"), spaceFile("Beta.md", "w7", "Beta", "- [ ] b"),
    projectFile("current.md", "/r/current", "- [ ] c"), file("zeta.md", "- [ ] z\n"),
  ]);
  assert.deepEqual(rowsOf(lists, [], "project:/r/current").open.map((row) => row.name), ["current", "alpha", "Beta", "zeta"]);
  assert.deepEqual(rowsOf(lists, [], null).open.map((row) => row.name), ["alpha", "Beta", "current", "zeta"]);
});

test("done rows are newest first across lists, with unknown times last", () => {
  const lists = readLists([
    projectFile("a.md", "/r/a", done("early", "2026-12-30T09:00:00+09:00"), "- [x] by hand", done("late", "2026-12-30T12:00:00+09:00")),
    projectFile("b.md", "/r/b", done("middle", "2026-12-30T10:00:00+09:00"), "- [X] also by hand"),
  ]);
  assert.deepEqual(rowsOf(lists, [], null).done.map((row) => row.text), ["late", "middle", "early", "by hand", "also by hand"]);
});

test("Done shows five rows, and ten more each time it is asked", () => {
  const rows = Array.from({ length: 17 }, (_, i) => i);
  assert.deepEqual(shownDone(rows, 0), { rows: [0, 1, 2, 3, 4], rest: 12 });
  assert.deepEqual(shownDone(rows, 10), { rows: rows.slice(0, 15), rest: 2 });
  assert.deepEqual(shownDone(rows, 20), { rows, rest: 0 });
  assert.deepEqual(shownDone([], 0), { rows: [], rest: 0 });
});

test("the known projects are the shown one, the open spaces' on this computer, then the lists by name, closed", () => {
  const spaces = list(
    space("w1", { name: "one" }), space("w2", { name: "two" }), space("w3", { name: "three" }), space("vps/w4", { machine: "vps" }), space("w5"),
  );
  const projects = { w1: project("/r/app"), w2: own(spaces[1]), w3: project("/r/app"), "vps/w4": { kind: "remote" }, w5: { kind: "pending" } };
  const lists = readLists([projectFile("zed.md", "/r/zed"), spaceFile("closed.md", "w0", "Closed one"), projectFile("app.md", "/r/app"), file("notes.md", "")]);
  assert.deepEqual(knownProjects({ lists, spaces, projects, current: projects.w2 }), [
    { key: "space:w2", name: "two", owner: { kind: "space", id: "w2" }, open: true },
    { key: "project:/r/app", name: "app", owner: { kind: "project", folder: "/r/app" }, open: true },
    { key: "space:w0", name: "Closed one", owner: { kind: "space", id: "w0" }, open: false },
    { key: "project:/r/zed", name: "zed", owner: { kind: "project", folder: "/r/zed" }, open: false },
  ]);
});

test("with no project shown, the known projects start with the open spaces'", () => {
  const spaces = list(space("w1"));
  const projects = { w1: project("/r/app") };
  assert.deepEqual(knownProjects({ lists: [], spaces, projects, current: { kind: "remote" } }).map((p) => p.key), ["project:/r/app"]);
  assert.deepEqual(knownProjects({ lists: [], spaces, projects, current: null }).map((p) => p.key), ["project:/r/app"]);
});

test("a project takes the color of the topmost space that uses it", () => {
  const spaces = list(space("w1"), space("w2"), space("w3"), space("w4"));
  const projects = { w1: project("/r/app"), w2: project("/r/app"), w3: own(spaces[2]), w4: { kind: "pending" } };
  const colors = { w1: "#d9534f", w2: "#5fa548", w3: "ansi4", w4: "#000000" };
  assert.deepEqual(colorsOf(spaces, projects, colors, { ansi4: "#3a8fd1" }), { "project:/r/app": "#d9534f", "space:w3": "#3a8fd1" });
});

test("a value that is no color leaves the project without one", () => {
  const spaces = list(space("w1"), space("w2"), space("w3"));
  const projects = { w1: project("/r/a"), w2: project("/r/a"), w3: project("/r/c") };
  assert.deepEqual(colorsOf(spaces, projects, { w1: "red", w2: "#5fa548", w3: "ansi99" }, {}), {});
  assert.deepEqual(colorsOf(spaces, projects, null, {}), {});
  assert.deepEqual(colorsOf(spaces, projects, ["#d9534f"], {}), {});
});
