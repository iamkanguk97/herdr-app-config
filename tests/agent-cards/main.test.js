import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { notification, board, texts } from "../fake/agent-cards.js";
import { host, reset } from "../fake/herdr.js";

const clock = { now: 0 };
mock.method(Date, "now", () => clock.now);

const agent = (address, status, more) => ({ address, status, focused: false, space_name: `space-${address}`, title: "", ...more });
const tell = (terminal) => notification({
  title: "Claude Code needs you", body: "x / 1", level: "error", action: { name: "agent.focus", args: { terminal } },
});

beforeEach(() => {
  reset({});
  clock.now = 1_000_000;
  host.theme = { blocked: "#f28788", done: "#61afef", ansi2: "#53c48e", foreground: "#eeeeef" };
});

test("a notification about an agent closes before it is drawn and shows as a card", () => {
  host.agents = [agent("t1", "blocked")];
  const view = board(clock);
  assert.equal(tell("t1").closed, true);
  view.render();
  assert.deepEqual(view.cards(), [["space-t1", "도움을 주세요", "보러 가기", "방금"]]);
  assert.deepEqual(view.statusColors(), ["#f28788"]);
});

test("a question also tells the task and shows whose question it is", () => {
  const program = { name: "Claude Code", icon: "icons/claude.svg", tint: false };
  host.agents = [agent("t1", "blocked", { title: "✳ Fix the login", program })];
  const view = board(clock);
  tell("t1");
  view.render();
  assert.equal(view.cards()[0][1], "도움을 주세요 · Fix the login");
  assert.ok(view.pictures().includes("icons/claude.svg"));
});

test("a finish is one line with a green mark that goes after 20 seconds in view", () => {
  host.agents = [agent("t1", "done")];
  const view = board(clock);
  tell("t1");
  view.advance(18_000);
  assert.deepEqual(view.cards(), [["space-t1", "작업이 끝났습니다", "방금"]]);
  assert.deepEqual(view.statusColors(), ["#53c48e"]);
  view.advance(4000);
  assert.deepEqual(view.cards(), []);
});

test("time in another app does not use up a finish's 20 seconds", () => {
  host.agents = [agent("t1", "done")];
  host.window.active = false;
  const view = board(clock);
  tell("t1");
  view.advance(10 * 60_000);
  assert.equal(view.cards().length, 1);
  host.window.active = true;
  view.advance(18_000);
  assert.equal(view.cards().length, 1);
  view.advance(4000);
  assert.equal(view.cards().length, 0);
});

test("a question stays until its agent is looked at, and does not come back", () => {
  host.agents = [agent("t1", "blocked")];
  const view = board(clock);
  tell("t1");
  view.advance(10 * 60_000);
  assert.equal(view.cards().length, 1);
  host.agents = [agent("t1", "blocked", { focused: true })];
  view.advance(2000);
  assert.equal(view.cards().length, 0);
  host.agents = [agent("t1", "blocked")];
  view.advance(2000);
  assert.equal(view.cards().length, 0);
});

test("the time on a card moves on, without a redraw every second", () => {
  host.agents = [agent("t1", "blocked")];
  const view = board(clock);
  tell("t1");
  view.advance(3 * 60_000);
  assert.equal(view.cards()[0].at(-1), "3분");
  const before = view.redraws();
  view.advance(50_000);
  assert.equal(view.redraws(), before);
});

test("under the pointer a card's time gives its place to the cross", () => {
  host.agents = [agent("t1", "done"), agent("t2", "done")];
  const view = board(clock);
  tell("t1");
  tell("t2");
  view.advance(100);
  assert.equal(view.crosses(), 0);
  view.hover(1, true);
  assert.equal(view.crosses(), 1);
  assert.deepEqual(view.cards(), [["space-t2", "작업이 끝났습니다", "방금"], ["space-t1", "작업이 끝났습니다"]]);
  view.hover(1, false);
  assert.equal(view.crosses(), 0);
});

test("clicking a card goes to its agent and takes the card away", () => {
  host.agents = [agent("t1", "blocked"), agent("t2", "blocked")];
  const view = board(clock);
  tell("t1");
  tell("t2");
  view.render();
  view.click(1);
  assert.deepEqual(host.runs, [["agent.focus", { terminal: "t1" }]]);
  assert.deepEqual(view.cards().map(([space]) => space), ["space-t2"]);
});

test("the cross takes the card away and goes nowhere", () => {
  host.agents = [agent("t1", "blocked")];
  const view = board(clock);
  tell("t1");
  view.render();
  view.hover(0, true);
  view.dismiss();
  assert.deepEqual(host.runs, []);
  assert.deepEqual(view.cards(), []);
});

test("questions come before finishes, and past four cards the rest are counted", () => {
  host.agents = ["t1", "t2", "t3", "t4", "t5", "t6"].map((id) => agent(id, id === "t1" ? "blocked" : "done"));
  const view = board(clock);
  for (const { address } of host.agents) tell(address);
  view.render();
  assert.deepEqual(view.cards().map(([space]) => space), ["space-t1", "space-t6", "space-t5", "space-t4"]);
  assert.ok(view.texts().includes("외 2개"));
});

test("a finish that did not fit gets its own 20 seconds once there is room", () => {
  host.agents = ["t1", "t2", "t3", "t4", "t5", "t6"].map((id) => agent(id, "done"));
  const view = board(clock);
  for (const { address } of host.agents) tell(address);
  const spaces = () => view.cards().map(([space]) => space);
  view.advance(18_000);
  assert.deepEqual(spaces(), ["space-t6", "space-t5", "space-t4", "space-t3"]);
  view.advance(4000);
  assert.deepEqual(spaces(), ["space-t2", "space-t1"]);
  view.advance(16_000);
  assert.deepEqual(spaces(), ["space-t2", "space-t1"]);
  view.advance(4000);
  assert.deepEqual(spaces(), []);
});

test("with no card left nothing keeps running", () => {
  host.agents = [agent("t1", "done")];
  const view = board(clock);
  assert.equal(view.timers(), 0);
  tell("t1");
  view.advance(30_000);
  assert.equal(view.timers(), 0);
});

test("any other notification is drawn with its own words and runs its action when clicked", () => {
  const note = notification({ title: "The space was not made", body: "no such folder", level: "error", action: { name: "app.help" } });
  assert.equal(note.closed, false);
  assert.deepEqual(texts(note.tree), ["The space was not made", "no such folder"]);
  note.click();
  assert.deepEqual(host.runs, [["app.help", {}]]);
  assert.deepEqual(host.closed, ["o9"]);
});
