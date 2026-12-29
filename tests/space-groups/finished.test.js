import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PERIODS, periodOf, readFinished, noteAgents, recentlyFinished } from "../../mods/space-groups/finished.js";

const agent = (pane, status, since = 100, space = "a") => ({ pane, space, status, since });
const note = (records, agents, more = {}) => noteAgents({ records, agents, watching: true, complete: true, now: 900, ...more });
const at = (records, pane) => records[pane].at;

test("work that ends in front of the mod counts from the moment it was seen, not from when it ended", () => {
  const done = note({}, [agent("p", "done")]);
  assert.equal(at(done, "p"), null, "not seen yet");
  assert.equal(at(note(done, [agent("p", "idle")]), "p"), 900);
});

test("work that ends while the person looks on goes from working to idle, and counts too", () => {
  const working = note({}, [agent("p", "working")]);
  assert.equal(at(note(working, [agent("p", "idle", 890)]), "p"), 900);
});

test("the moment stays the same until the agent works again", () => {
  const seen = note(note({}, [agent("p", "done")]), [agent("p", "idle")]);
  assert.equal(note(seen, [agent("p", "idle")], { now: 5000 }), seen, "nothing to save");
  const working = note(seen, [agent("p", "working", 6000)], { now: 6000 });
  assert.equal(at(working, "p"), null);
});

test("an agent that has only just started has finished nothing", () => {
  assert.equal(at(note({}, [agent("p", "idle")]), "p"), null);
});

test("what happened while the mod was not loaded counts from when the agent's state last changed", () => {
  const closed = { watching: false };
  assert.equal(at(note({}, [agent("p", "idle", 300)], closed), "p"), 300, "never seen before");
  const done = note({}, [agent("p", "done", 300)]);
  assert.equal(at(note(done, [agent("p", "idle", 300)], closed), "p"), 300, "looked at meanwhile");
  const idle = note(done, [agent("p", "idle", 300)]);
  assert.equal(at(note(idle, [agent("p", "idle", 700)], closed), "p"), 700, "worked again meanwhile");
  assert.equal(note(idle, [agent("p", "idle", 300)], closed), idle, "nothing happened");
  assert.equal(at(note({}, [agent("p", "idle", null)], closed), "p"), null, "an older core does not say when");
});

test("an agent that is gone is forgotten, but only once every machine has listed its spaces", () => {
  const records = note({}, [agent("p", "done"), agent("q", "done")]);
  assert.equal(note(records, [agent("p", "done")], { complete: false }), records);
  assert.deepEqual(Object.keys(note(records, [agent("p", "done")])), ["p"]);
});

test("a space has recently finished while the period of one of its agents runs, and the first end is known", () => {
  const agents = [agent("p", "idle", 1, "a"), agent("q", "idle", 1, "b"), agent("r", "idle", 1, "c")];
  const records = { p: { idle: true, since: 1, at: 100 }, q: { idle: true, since: 1, at: 150 }, r: { idle: true, since: 1, at: null } };
  const recent = (now) => {
    const { spaces, until } = recentlyFinished({ records, agents, period: 1000, now });
    return [[...spaces], until];
  };
  assert.deepEqual(recent(1099), [["a", "b"], 1100]);
  assert.deepEqual(recent(1100), [["b"], 1150]);
  assert.deepEqual(recent(1150), [[], null]);
});

test("the period is the layout's choice, or an hour in a layout without the option", () => {
  assert.equal(periodOf({ finished_mark: "off" }), 0);
  assert.equal(periodOf({ finished_mark: "30m" }), 1_800_000);
  assert.equal(periodOf({ finished_mark: "1h" }), 3_600_000);
  assert.equal(periodOf({}), 3_600_000);
});

test("the layout offers exactly the periods the mod knows, and starts at an hour", () => {
  const { options } = JSON.parse(readFileSync(new URL("../../layouts/seasons-lab.json", import.meta.url), "utf8"));
  assert.deepEqual(options.finished_mark.choices.map((c) => c.value), ["off", "30m", "1h"]);
  assert.deepEqual(Object.keys(PERIODS), ["off", "30m", "1h"]);
  assert.equal(options.finished_mark.default, "1h");
});

test("readFinished parses what was stored and ignores anything else", () => {
  const records = { p: { idle: true, since: 1, at: 2 } };
  assert.deepEqual(readFinished(JSON.stringify(records)), records);
  for (const text of [null, "not json", "[]", "3"]) assert.deepEqual(readFinished(text), {});
});
