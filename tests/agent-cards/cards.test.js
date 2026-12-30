import { test } from "node:test";
import assert from "node:assert/strict";
import { cardFrom, add, remove, stateOf, taskOf, ageOf, FINISHED_FOR, GRACE } from "../../mods/agent-cards/cards.js";

const about = (terminal) => ({ title: "Claude Code finished", action: { name: "agent.focus", args: { terminal } } });
const HERE = { active: true, shown: 0, now: 100_000 };
const card = { terminal: "t1", at: 90_000 };
const agent = (status, more) => ({ address: "t1", status, focused: false, ...more });

test("a notification about an agent becomes a card, any other does not", () => {
  assert.deepEqual(cardFrom(about("t1"), 5), { terminal: "t1", at: 5 });
  assert.equal(cardFrom({ title: "The space was not made" }, 5), null);
  assert.equal(cardFrom({ title: "x", action: { name: "app.settings", args: {} } }, 5), null);
  assert.equal(cardFrom(undefined, 5), null);
});

test("an agent has one card, its newest, and the newest comes first", () => {
  const cards = add(add(add([], { terminal: "t1", at: 1 }), { terminal: "t2", at: 2 }), { terminal: "t1", at: 3 });
  assert.deepEqual(cards, [{ terminal: "t1", at: 3 }, { terminal: "t2", at: 2 }]);
});

test("removing a card leaves a newer one of the same agent", () => {
  assert.deepEqual(remove([{ terminal: "t1", at: 3 }], { terminal: "t1", at: 1 }), [{ terminal: "t1", at: 3 }]);
  assert.deepEqual(remove([{ terminal: "t1", at: 3 }], { terminal: "t1", at: 3 }), []);
});

test("a question stays however long it takes", () => {
  assert.equal(stateOf(card, agent("blocked"), { ...HERE, shown: 60 * 60_000 }), "asks");
});

test("a finish stays for its time on screen", () => {
  assert.equal(stateOf(card, agent("done"), { ...HERE, shown: FINISHED_FOR - 1 }), "finished");
  assert.equal(stateOf(card, agent("done"), { ...HERE, shown: FINISHED_FOR }), "over");
});

test("a card is over once its agent is looked at, works again or is gone", () => {
  assert.equal(stateOf(card, agent("blocked", { focused: true }), HERE), "over");
  assert.equal(stateOf(card, agent("working"), HERE), "over");
  assert.equal(stateOf(card, agent("idle"), HERE), "over");
  assert.equal(stateOf(card, undefined, HERE), "over");
});

test("an agent in the focused pane is not looked at while another app is in front", () => {
  assert.equal(stateOf(card, agent("blocked", { focused: true }), { ...HERE, active: false }), "asks");
});

test("a card waits a moment for the agent's status, which can come after the notification", () => {
  assert.equal(stateOf(card, agent("working"), { ...HERE, now: card.at + GRACE - 1 }), "soon");
});

test("a card's task is the terminal's title without the sign the agent puts before it", () => {
  const named = (title) => taskOf({ title, space_name: "shop-api", program: { name: "Claude Code" } });
  assert.equal(named("✳ Fix the login"), "Fix the login");
  assert.equal(named("⠂ 로그인 오류 고치기"), "로그인 오류 고치기");
  assert.equal(named("Fix the login"), "Fix the login");
});

test("a title that says nothing about the task is left out", () => {
  const named = (title) => taskOf({ title, space_name: "shop-api", program: { name: "Claude Code" } });
  for (const title of ["", undefined, "✳ Claude Code", "claude code", "shop-api", "~/dev/shop-api", "/Users/me/shop-api"]) {
    assert.equal(named(title), "", String(title));
  }
  assert.equal(taskOf({ title: "Fix the login", space_name: "shop-api" }), "Fix the login");
});

test("a card's age is told in its largest unit", () => {
  const MIN = 60_000;
  assert.deepEqual([0, MIN - 1, MIN, 59 * MIN, 60 * MIN, 24 * 60 * MIN - 1, 24 * 60 * MIN].map(ageOf),
    ["방금", "방금", "1분", "59분", "1시간", "23시간", "1일"]);
});
