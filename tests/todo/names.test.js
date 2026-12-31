import { test } from "node:test";
import assert from "node:assert/strict";
import { baseName, fileNameFor, tagOf, parseAdd, typedTag, suggest, complete } from "../../mods/todo/names.js";

const project = (name, key = `project:/r/${name}`, open = true) => ({ key, name, open });
const read = (raw, projects = P, keep) => {
  const { text, key } = parseAdd(raw, projects, keep);
  return { text, key };
};
const timed = (raw, keep) => {
  const { text, key, time, word, rest } = parseAdd(raw, P, keep);
  return { text, key, time, word, rest };
};
const NINE = { start: 540, end: 780 };
const P = [project("herdr-app-config"), project("JUMBO-APP", "space:w7"), project("My App", "space:w8"), project("hello")];

test("a folder's name is its last part", () => {
  assert.equal(baseName("/Users/me/dev/herdr-app-config"), "herdr-app-config");
  assert.equal(baseName("/Users/me/dev/herdr-app-config/"), "herdr-app-config");
  assert.equal(baseName("/"), "/");
});

test("a list file is named after its project", () => {
  assert.equal(fileNameFor("herdr-app-config", []), "herdr-app-config.md");
  assert.equal(fileNameFor("JUMBO-APP", []), "JUMBO-APP.md");
  assert.equal(fileNameFor("할 일 모음", []), "할-일-모음.md");
});

test("letters a file name cannot hold become one dash", () => {
  assert.equal(fileNameFor("a/b: c?", []), "a-b-c.md");
  assert.equal(fileNameFor('x\\y*"<z>|\tw', []), "x-y-z-w.md");
  assert.equal(fileNameFor(".hidden.", []), "hidden.md");
});

test("a name with nothing left is todo", () => {
  assert.equal(fileNameFor("", []), "todo.md");
  assert.equal(fileNameFor("..", []), "todo.md");
  assert.equal(fileNameFor("/", []), "todo.md");
});

test("a long name is cut at 80 letters", () => {
  assert.equal(fileNameFor("a".repeat(200), []), `${"a".repeat(80)}.md`);
});

test("a taken name gets a number, compared without case", () => {
  assert.equal(fileNameFor("jumbo-app", ["JUMBO-APP.md"]), "jumbo-app-2.md");
  assert.equal(fileNameFor("a", ["a.md", "A-2.md", "other.md"]), "a-3.md");
});

test("a project's tag is its name in lower case with dashes for spaces", () => {
  assert.equal(tagOf("JUMBO-APP"), "jumbo-app");
  assert.equal(tagOf(" My  App "), "my-app");
});

test("#name at the very start or the very end files the to-do under that project", () => {
  assert.deepEqual(read("#jumbo-app fix login", P), { text: "fix login", key: "space:w7" });
  assert.deepEqual(read("fix login #JUMBO-APP", P), { text: "fix login", key: "space:w7" });
  assert.deepEqual(read("  fix  login   #herdr-app-config ", P), { text: "fix  login", key: "project:/r/herdr-app-config" });
});

test("a project whose name has a space is named with a dash", () => {
  assert.deepEqual(read("#my-app ship it", P), { text: "ship it", key: "space:w8" });
});

test("#name in the middle is text", () => {
  assert.deepEqual(read("fix #jumbo-app login", P), { text: "fix #jumbo-app login", key: null });
});

test("#name that is no known project stays in the text", () => {
  assert.deepEqual(read("#123 fix", P), { text: "#123 fix", key: null });
  assert.deepEqual(read("fix #123", P), { text: "fix #123", key: null });
  assert.deepEqual(read("#jumbo fix", P), { text: "#jumbo fix", key: null });
});

test("a known #name at both ends: the first one is the project", () => {
  assert.deepEqual(read("#hello greet #jumbo-app", P), { text: "greet #jumbo-app", key: "project:/r/hello" });
});

test("#name alone names a project and no to-do", () => {
  assert.deepEqual(read("#jumbo-app", P), { text: "", key: "space:w7" });
  assert.deepEqual(read("#123", P), { text: "#123", key: null });
});

test("white space alone is nothing", () => {
  assert.deepEqual(read("  \n ", P), { text: "", key: null });
});

test("line breaks in what was typed become spaces", () => {
  assert.deepEqual(read("one\ntwo", P), { text: "one two", key: null });
});

test("@start-end at either end is the time, beside a #name in any order", () => {
  for (const raw of ["fix login @9-13 #my-app", "#my-app fix login @9-13", "@9-13 fix login #my-app", "@9-13 #my-app fix login", "fix login #my-app @9-13"]) {
    const { text, key, time, word } = timed(raw);
    assert.deepEqual({ text, key, time, word }, { text: "fix login", key: "space:w8", time: NINE, word: "@9-13" }, raw);
  }
});

test("a time is read with no project named, and a time alone is no to-do", () => {
  assert.deepEqual(timed("read @22-1:30"), { text: "read", key: null, time: { start: 1320, end: 1530 }, word: "@22-1:30", rest: "read" });
  assert.deepEqual(timed("@9-13"), { text: "", key: null, time: NINE, word: "@9-13", rest: "" });
});

test("numbers without an @, and an @ that is no time, stay text", () => {
  for (const raw of ["15-17페이지 읽기", "read 15-17", "ask @john", "x @9", "x @9-", "x @25-3", "x @9:7-10", "x @9-9", "mail a@9-13"]) {
    assert.deepEqual(timed(raw), { text: raw, key: null, time: null, word: null, rest: raw }, raw);
  }
});

test("a time in the middle, or shut in by an unknown #name, stays text", () => {
  assert.equal(timed("fix @9-13 login").text, "fix @9-13 login");
  assert.deepEqual(timed("fix @9-13 #123"), { text: "fix @9-13 #123", key: null, time: null, word: null, rest: "fix @9-13 #123" });
});

test("one time and one project are taken at most, the front end first", () => {
  assert.deepEqual(timed("@9-13 a @14-15"), { text: "a @14-15", key: null, time: NINE, word: "@9-13", rest: "a @14-15" });
  assert.deepEqual(timed("#hello @9-13 a #jumbo-app @14-15"), {
    text: "a #jumbo-app @14-15", key: "project:/r/hello", time: NINE, word: "@9-13", rest: "#hello a #jumbo-app @14-15",
  });
});

test("an @ word that is kept as text is not read, and a project beside it still is", () => {
  assert.deepEqual(timed("a @9-13 #my-app", "@9-13"), { text: "a @9-13", key: "space:w8", time: null, word: null, rest: "a @9-13 #my-app" });
  assert.deepEqual(timed("a @9-14", "@9-13").time, { start: 540, end: 840 });
});

test("what is left without the time word keeps the rest as it was typed", () => {
  assert.equal(timed("fix  login @9-13 #my-app").rest, "fix  login #my-app");
  assert.equal(timed("#my-app fix @9-13").rest, "#my-app fix");
});

test("of two projects with one tag, the first is meant", () => {
  const twice = [project("app", "project:/a/app"), project("App", "project:/b/App")];
  assert.deepEqual(read("#app x", twice), { text: "x", key: "project:/a/app" });
  assert.deepEqual(suggest("#a", twice), [{ key: "project:/a/app", name: "app", tag: "app", open: true }]);
});

test("while a #name is typed at the end, the projects whose names hold it are listed, those it starts first", () => {
  const all = [project("my-app"), project("api-server"), project("infra"), project("old-landing", "project:/r/old-landing", false)];
  assert.deepEqual(suggest("fix #a", all), [
    { key: "project:/r/api-server", name: "api-server", tag: "api-server", open: true },
    { key: "project:/r/my-app", name: "my-app", tag: "my-app", open: true },
    { key: "project:/r/infra", name: "infra", tag: "infra", open: true },
    { key: "project:/r/old-landing", name: "old-landing", tag: "old-landing", open: false },
  ]);
  assert.deepEqual(suggest("#JU", P).map((s) => s.name), ["JUMBO-APP"]);
  assert.deepEqual(suggest("#zz", P), []);
});

test("a bare # lists every open project in the order known, and no closed one", () => {
  const many = ["a", "b", "c", "d", "e", "f", "g"].map((name) => project(name, `project:/r/${name}`, name !== "c"));
  assert.deepEqual(suggest("#", many).map((s) => s.name), ["a", "b", "d", "e", "f", "g"]);
});

test("nothing is listed once the #name is behind the cursor's word, or when there is none", () => {
  for (const raw of ["#he fix", "#he ", "fix", "a#he", ""]) {
    assert.equal(suggest(raw, P), null, raw);
    assert.equal(typedTag(raw), null, raw);
  }
  assert.equal(typedTag("fix #He"), "He");
  assert.equal(typedTag("fix #"), "");
});

test("picking a suggestion finishes the #name and leaves room to go on typing", () => {
  assert.equal(complete("fix #he", "herdr-app-config"), "fix #herdr-app-config ");
  assert.equal(complete("#", "hello"), "#hello ");
});
