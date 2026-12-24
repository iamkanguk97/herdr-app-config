import { test } from "node:test";
import assert from "node:assert/strict";
import { FOLD_KEYS, readFolded, toggleFold, activeId, followActive, existingFolds } from "../../mods/space-groups/fold.js";
import { space, list, main, linked, plainFacts, g, READY } from "./fixtures.js";


test("fold state lives in this window's localStorage under its two keys", () => {
  assert.deepEqual(FOLD_KEYS, { groups: "groups.folded", machines: "machines.folded" });
});

test("readFolded parses a stored list and ignores anything else", () => {
  assert.deepEqual(readFolded('["g1","g2"]'), ["g1", "g2"]);
  assert.deepEqual(readFolded('[null,"vps",3]'), [null, "vps"]);
  assert.deepEqual(readFolded(null), []);
  assert.deepEqual(readFolded("not json"), []);
  assert.deepEqual(readFolded('{"a":1}'), []);
});

test("toggleFold adds or removes a key without touching the list given", () => {
  const folded = ["g1"];
  assert.deepEqual(toggleFold(folded, "g2"), ["g1", "g2"]);
  assert.deepEqual(toggleFold(folded, "g1"), []);
  assert.deepEqual(toggleFold([], null), [null]);
  assert.deepEqual(folded, ["g1"]);
});

test("activeId is the shown space's id, or null", () => {
  assert.equal(activeId(list("a", space("b", { active: true }))), "b");
  assert.equal(activeId(list("a")), null);
});

const SPACES = list("a", "fa", space("b"), space("x"));
const FACTS = { ...plainFacts(SPACES), a: main("/r/.git"), fa: linked("/r/.git") };
const GROUPS = [g("G", ["a", "b"])];
const at = (id) => SPACES.map((s) => ({ ...s, active: s.id === id }));
const follow = (previous, active, folded) =>
  followActive({ folded, previous, spaces: at(active), groups: GROUPS, facts: FACTS });

test("when the active space changes into a folded group, that group unfolds", () => {
  const folded = { groups: ["G", "H"], machines: [] };
  assert.deepEqual(follow("x", "b", folded), { groups: ["H"], machines: [] });
});

test("a worktree child of a member counts as inside the group", () => {
  const folded = { groups: ["G"], machines: [] };
  assert.deepEqual(follow("x", "fa", folded).groups, []);
});

test("when the active space was closed, the group Herdr moves into stays folded", () => {
  const folded = { groups: ["G"], machines: [] };
  assert.equal(follow("closed", "b", folded), folded);
  assert.equal(follow("closed", "fa", folded), folded);
});

test("a folded machine still unfolds when a close moves the active space into it", () => {
  const spaces = list(space("a"), space("v", { machine: "vps", active: true }));
  const folded = { groups: ["V"], machines: ["vps"] };
  const out = followActive({ folded, previous: "closed", spaces, groups: [g("V", ["v"])], facts: plainFacts(spaces) });
  assert.deepEqual(out, { groups: ["V"], machines: [] });
});

test("folding the group that holds the active space stays folded while the active space stays", () => {
  const folded = { groups: ["G"], machines: [] };
  assert.equal(follow("b", "b", folded), folded);
});

test("no change when the active space is outside folded groups, or before anything was seen", () => {
  const folded = { groups: ["G"], machines: [] };
  assert.equal(follow("b", "x", folded), folded);
  assert.equal(follow(undefined, "b", folded), folded);
  assert.equal(follow("b", null, folded), folded);
});

test("followActive leaves folds alone when the list is empty", () => {
  const folded = { groups: ["G"], machines: [null] };
  assert.equal(followActive({ folded, previous: "a", spaces: [], groups: GROUPS, facts: {} }), folded);
});

test("a folded machine unfolds when the active space changes into it", () => {
  const spaces = list(space("a", { active: false }), space("v", { machine: "vps", active: true }));
  const folded = { groups: [], machines: [null, "vps"] };
  const out = followActive({ folded, previous: "a", spaces, groups: [], facts: plainFacts(spaces) });
  assert.deepEqual(out, { groups: [], machines: [null] });
  assert.equal(out.groups, folded.groups);
});

test("the active space under a group with no top-level member leaves that group's fold alone", () => {
  const folded = { groups: ["H"], machines: [] };
  const groups = [...GROUPS, g("H", ["fa"])];
  assert.equal(followActive({ folded, previous: "x", spaces: at("fa"), groups, facts: FACTS }), folded);
});

test("folds of groups that no longer exist, and of empty groups, are let go", () => {
  const groups = [g("G", ["a"]), g("H", ["fa"]), g("E", [])];
  const keep = (folded, more = {}) => existingFolds({ folded, groups, spaces: SPACES, machines: READY, facts: FACTS, ...more });
  assert.deepEqual(keep(["G", "gone", "H", "E"]), ["G"]);
  const kept = ["G"];
  assert.equal(keep(kept), kept);
});

test("a group whose members sit in a folded machine block keeps its fold", () => {
  const spaces = list(space("a"), space("v", { machine: "vps" }));
  const groups = [g("V", ["v"])];
  const folded = ["V"];
  const machines = [...READY, { name: "vps", layout: "ready" }];
  assert.equal(existingFolds({ folded, groups, spaces, machines, facts: plainFacts(spaces) }), folded);
});

test("while the list may be incomplete, a group storing an id that is not listed keeps its fold; one storing no id has none", () => {
  const groups = [g("G", ["a"]), g("U", ["r1"]), g("E", [])];
  const loading = [...READY, { name: "vps", layout: "loading" }];
  assert.deepEqual(existingFolds({ folded: ["G", "U", "E", "gone"], groups, spaces: SPACES, machines: loading, facts: FACTS }), ["G", "U"]);
  assert.deepEqual(existingFolds({ folded: ["G", "U", "E"], groups, spaces: [], machines: READY, facts: {} }), ["G", "U"]);
  assert.deepEqual(existingFolds({ folded: ["G", "U"], groups, spaces: SPACES, machines: READY, facts: FACTS }), ["G"]);
});
