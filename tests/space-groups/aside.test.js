import { test } from "node:test";
import assert from "node:assert/strict";
import { readAside, setAside, pruneAside, agentStatuses, resumed, fadesIcon } from "../../mods/space-groups/aside.js";
import { space, list, READY } from "./fixtures.js";

const agent = (pane, spaceId, status) => ({ pane, space: spaceId, status });

test("readAside keeps the ids, once each, and reads anything else as nothing set aside", () => {
  assert.deepEqual(readAside(["a", "b"]), ["a", "b"]);
  assert.deepEqual(readAside(["a", "a", 3, null, "", "b"]), ["a", "b"]);
  for (const garbage of [undefined, null, "a", 7, { a: true }]) assert.deepEqual(readAside(garbage), []);
});

test("setAside adds or takes out the spaces named, and gives the same list back when nothing changes", () => {
  const aside = ["a", "b"];
  assert.deepEqual(setAside(aside, ["c"], true), ["a", "b", "c"]);
  assert.deepEqual(setAside(aside, ["b", "c", "d"], true), ["a", "b", "c", "d"], "one already in it stays once");
  assert.deepEqual(setAside(aside, ["a", "c"], false), ["b"]);
  assert.equal(setAside(aside, ["b", "a"], true), aside);
  assert.equal(setAside(aside, ["c"], false), aside);
  assert.equal(setAside(aside, [], false), aside);
});

test("pruneAside takes out closed spaces, and gives the same list back when all are open", () => {
  const aside = ["a", "gone", "b"];
  assert.deepEqual(pruneAside(aside, list("a", "b", "c"), READY), ["a", "b"]);
  const open = ["a", "b"];
  assert.equal(pruneAside(open, list("a", "b"), READY), open);
});

test("pruneAside takes nothing out while the list is empty or a machine is not ready", () => {
  const aside = ["a", "v"];
  assert.equal(pruneAside(aside, [], READY), aside);
  for (const layout of ["loading", "unavailable"]) {
    const machines = [...READY, { name: "vps", layout }];
    assert.equal(pruneAside(aside, list("a", space("v", { machine: "vps" })).slice(0, 1), machines), aside);
  }
});

test("resumed names the space of an agent that was at rest or done and now works", () => {
  const before = agentStatuses([agent("p1", "a", "idle"), agent("p2", "b", "done"), agent("p3", "c", "idle")]);
  const now = [agent("p1", "a", "working"), agent("p2", "b", "working"), agent("p3", "c", "idle")];
  assert.deepEqual(resumed(before, now), ["a", "b"]);
});

test("resumed leaves out an answer, work that goes on, and an agent first seen at work", () => {
  const before = agentStatuses([agent("p1", "a", "blocked"), agent("p2", "b", "working")]);
  const now = [agent("p1", "a", "working"), agent("p2", "b", "working"), agent("p3", "c", "working")];
  assert.deepEqual(resumed(before, now), []);
  assert.deepEqual(resumed(null, now), [], "nothing was seen before the first look");
});

test("resumed names a space once, and sees one agent's new work beside another that is blocked", () => {
  const before = agentStatuses([agent("p1", "a", "idle"), agent("p2", "a", "done"), agent("p3", "a", "blocked")]);
  const now = [agent("p1", "a", "working"), agent("p2", "a", "working"), agent("p3", "a", "blocked")];
  assert.deepEqual(resumed(before, now), ["a"]);
});

test("the icon of a space set aside fades unless its agent asks or is done", () => {
  assert.equal(fadesIcon("blocked"), false);
  assert.equal(fadesIcon("done"), false);
  for (const status of ["working", "idle", null]) assert.equal(fadesIcon(status), true);
});
