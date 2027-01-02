import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isShown } from "../../mods/todo-button/shown.js";
import { host, reset, run } from "../fake/herdr.js";
import { mount } from "../fake/todo-button.js";

const tree = (hidden) => ({
  id: "root", type: "row",
  children: [
    { id: "sidebar", type: "column", hidden: true, children: [{ id: "spaces", type: "block" }] },
    {
      id: "work", type: "column",
      children: [{ id: "tabs", type: "row", children: [{ id: "tab-list", type: "block" }, { id: "todo-button", type: "block" }] }, { id: "main", type: "block" }],
    },
    { id: "todo", type: "block", hidden },
  ],
});

const styleOf = (el, key) => el.calls.find(([name]) => name === key)?.[1];
const runsOf = (name) => host.runs.filter(([n]) => n === name).map(([, args]) => args);

beforeEach(() => {
  reset({});
});

test("a block is shown unless it or a node above it is hidden", () => {
  assert.equal(isShown(tree(false), "todo"), true);
  assert.equal(isShown(tree(undefined), "todo"), true);
  assert.equal(isShown(tree(true), "todo"), false);
  assert.equal(isShown(tree(false), "spaces"), false);
  assert.equal(isShown(tree(false), "todo-button"), true);
});

test("a block the layout does not have is not shown", () => {
  assert.equal(isShown(tree(false), "panel"), false);
  assert.equal(isShown({ theme: null }, "todo"), false);
  assert.equal(isShown(null, "todo"), false);
});

test("the layout puts the button at the right end of the tab row, and the panel hidden at the right of the window", () => {
  const layout = JSON.parse(readFileSync(new URL("../../layouts/seasons-lab.json", import.meta.url), "utf8"));
  const work = layout.children.find((node) => node.id === "work");
  const [row] = work.children;
  assert.deepEqual({ id: row.id, type: row.type, size: row.size, resizable: row.resizable }, { id: "tabs", type: "row", size: { px: 30 }, resizable: false });
  assert.deepEqual(row.children.map((node) => [node.id, node.type, node.content.mod]), [["tab-list", "block", "tabs"], ["todo-button", "block", "todo-button"]]);
  assert.equal(row.children[0].size, undefined);
  assert.equal(typeof row.children[1].size.px, "number");
  assert.deepEqual(layout.children.at(-1), { id: "todo", type: "block", size: { px: 368 }, min: 280, max: 900, hidden: true, content: { mod: "todo" } });
  assert.equal(isShown(layout, "todo"), false);
  assert.equal(isShown(layout, "todo-button"), true);
});

test("with the panel closed the button looks like Herdr's Files button at rest", () => {
  host.layout = tree(true);
  const button = mount().find("todo-button");
  assert.deepEqual(
    ["h", "px", "gap", "rounded", "text_size", "bg", "text_color"].map((key) => styleOf(button, key)),
    [26, 8, 5, 6, 12, "<chrome>", "<muted>"],
  );
  assert.deepEqual(button.kids.map((kid) => (typeof kid === "string" ? kid : [kid.kind, kid.src, styleOf(kid, "size")])), [
    ["svg", "mods/todo-button/icons/todo.svg", 14], "Todo",
  ]);
});

test("the bar behind the button continues the tab row's", () => {
  host.layout = tree(true);
  const bar = mount().tree();
  assert.deepEqual(["bg", "border_b", "border_color"].map((key) => styleOf(bar, key)), ["<chrome>", 1, "<border>"]);
});

test("a click opens the panel and says when, so the panel can take the keyboard", async () => {
  host.layout = tree(true);
  const m = mount();
  await m.fire("todo-button", "on_click");
  assert.deepEqual(host.writes, [["todo.opened", Date.now()]]);
  assert.deepEqual(runsOf("layout.show"), [{ id: "todo" }]);
  assert.deepEqual(runsOf("layout.hide"), []);
  assert.deepEqual(["bg", "text_color"].map((key) => styleOf(m.find("todo-button"), key)), ["<selected>", "<foreground>"]);
});

test("a second click asks the panel to give the keyboard back, then closes it", async () => {
  host.layout = tree(true);
  const m = mount();
  await m.fire("todo-button", "on_click");
  host.runs.length = 0;
  await m.fire("todo-button", "on_click");
  assert.deepEqual(host.runs, [["todo.blur", undefined], ["layout.hide", { id: "todo" }]]);
  assert.equal(host.writes.length, 1);
  assert.equal(styleOf(m.find("todo-button"), "bg"), "<chrome>");
});

test("the toggle command does what a click does", async () => {
  host.layout = tree(true);
  const m = mount();
  run("todo-button.toggle");
  await m.advance(0);
  assert.deepEqual(runsOf("layout.show"), [{ id: "todo" }]);
  run("todo-button.toggle");
  await m.advance(0);
  assert.deepEqual(runsOf("layout.hide"), [{ id: "todo" }]);
});

test("the button follows a panel closed some other way", async () => {
  host.layout = tree(false);
  const m = mount();
  assert.equal(styleOf(m.find("todo-button"), "bg"), "<selected>");
  run("layout.toggle", { id: "todo" });
  await m.advance(0);
  assert.equal(styleOf(m.find("todo-button"), "bg"), "<chrome>");
});

test("a press on the button goes no further", () => {
  host.layout = tree(true);
  const press = mount().find("todo-button").calls.find(([name, button]) => name === "on_mouse_down" && button === "left");
  let stopped = false;
  press[2]({}, { stop_propagation: () => { stopped = true; } });
  assert.equal(stopped, true);
});

test("under herdr-app check the button waits for no command", () => {
  host.layout = tree(true);
  host.checking = true;
  mount();
  assert.equal(host.waiting.length, 0);
});
