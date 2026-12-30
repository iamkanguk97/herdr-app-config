import { test } from "node:test";
import assert from "node:assert/strict";
import { baseName, fileNameFor, tagOf, parseAdd, suggest, complete } from "../../mods/todo/names.js";

const project = (name, key = `project:/r/${name}`) => ({ key, name });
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
  assert.deepEqual(parseAdd("#jumbo-app fix login", P), { text: "fix login", key: "space:w7" });
  assert.deepEqual(parseAdd("fix login #JUMBO-APP", P), { text: "fix login", key: "space:w7" });
  assert.deepEqual(parseAdd("  fix  login   #herdr-app-config ", P), { text: "fix  login", key: "project:/r/herdr-app-config" });
});

test("a project whose name has a space is named with a dash", () => {
  assert.deepEqual(parseAdd("#my-app ship it", P), { text: "ship it", key: "space:w8" });
});

test("#name in the middle is text", () => {
  assert.deepEqual(parseAdd("fix #jumbo-app login", P), { text: "fix #jumbo-app login", key: null });
});

test("#name that is no known project stays in the text", () => {
  assert.deepEqual(parseAdd("#123 fix", P), { text: "#123 fix", key: null });
  assert.deepEqual(parseAdd("fix #123", P), { text: "fix #123", key: null });
  assert.deepEqual(parseAdd("#jumbo fix", P), { text: "#jumbo fix", key: null });
});

test("a known #name at both ends: the first one is the project", () => {
  assert.deepEqual(parseAdd("#hello greet #jumbo-app", P), { text: "greet #jumbo-app", key: "project:/r/hello" });
});

test("#name alone names a project and no to-do", () => {
  assert.deepEqual(parseAdd("#jumbo-app", P), { text: "", key: "space:w7" });
  assert.deepEqual(parseAdd("#123", P), { text: "#123", key: null });
});

test("white space alone is nothing", () => {
  assert.deepEqual(parseAdd("  \n ", P), { text: "", key: null });
});

test("line breaks in what was typed become spaces", () => {
  assert.deepEqual(parseAdd("one\ntwo", P), { text: "one two", key: null });
});

test("of two projects with one tag, the first is meant", () => {
  const twice = [project("app", "project:/a/app"), project("App", "project:/b/App")];
  assert.deepEqual(parseAdd("#app x", twice), { text: "x", key: "project:/a/app" });
  assert.deepEqual(suggest("#a", twice), [{ key: "project:/a/app", name: "app", tag: "app" }]);
});

test("while a #name is typed at the end, the projects it could be are listed", () => {
  assert.deepEqual(suggest("fix #he", P), [
    { key: "project:/r/herdr-app-config", name: "herdr-app-config", tag: "herdr-app-config" },
    { key: "project:/r/hello", name: "hello", tag: "hello" },
  ]);
  assert.deepEqual(suggest("#JU", P).map((s) => s.name), ["JUMBO-APP"]);
  assert.deepEqual(suggest("#zz", P), []);
});

test("a bare # lists the first five projects", () => {
  const many = ["a", "b", "c", "d", "e", "f", "g"].map((name) => project(name));
  assert.deepEqual(suggest("#", many).map((s) => s.name), ["a", "b", "c", "d", "e"]);
});

test("nothing is listed once the #name is behind the cursor's word, or when there is none", () => {
  assert.deepEqual(suggest("#he fix", P), []);
  assert.deepEqual(suggest("#he ", P), []);
  assert.deepEqual(suggest("fix", P), []);
  assert.deepEqual(suggest("a#he", P), []);
  assert.deepEqual(suggest("", P), []);
});

test("picking a suggestion finishes the #name and leaves room to go on typing", () => {
  assert.equal(complete("fix #he", "herdr-app-config"), "fix #herdr-app-config ");
  assert.equal(complete("#", "hello"), "#hello ");
});
