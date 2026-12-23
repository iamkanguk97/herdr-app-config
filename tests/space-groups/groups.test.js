import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GROUP_COLORS, groupThemeKey, readGroups, pickGroupColor, nextGroupId, createGroup, addToGroup,
  removeFromGroup, renameGroup, setGroupColor, ungroup, pruneGroups, placeGroups, unplace,
} from "../../mods/space-groups/groups.js";
import { space, list, READY, g } from "./fixtures.js";


test("six group colors, stored by name, drawn with the matching theme ansi color", () => {
  assert.deepEqual(GROUP_COLORS, ["red", "green", "yellow", "blue", "magenta", "cyan"]);
  assert.deepEqual(GROUP_COLORS.map(groupThemeKey), ["ansi1", "ansi2", "ansi3", "ansi4", "ansi5", "ansi6"]);
});

test("readGroups keeps well-formed groups and repairs or drops the rest", () => {
  assert.deepEqual(readGroups(undefined), []);
  assert.deepEqual(readGroups({ not: "an array" }), []);
  assert.deepEqual(readGroups([
    g("a", ["s1", "s1", 3, "s2"], "green", "Work"),
    { id: "b", name: 7, color: "purple", spaces: "s3" },
    { id: "", name: "x", color: "red", spaces: [] },
    null,
    g("a", ["s9"]),
  ]), [
    g("a", ["s1", "s2"], "green", "Work"),
    { id: "b", name: "Group", color: "blue", spaces: [] },
  ]);
});

test("a new group gets the first color no group uses", () => {
  assert.equal(pickGroupColor([]), "red");
  assert.equal(pickGroupColor([g("a", [], "red"), g("b", [], "yellow")]), "green");
});

test("when all six are used, the least used, earliest in the list on a tie", () => {
  const all = GROUP_COLORS.map((c, i) => g(`g${i}`, [], c));
  assert.equal(pickGroupColor(all), "red");
  assert.equal(pickGroupColor([...all, g("x", [], "red"), g("y", [], "green")]), "yellow");
});

test("nextGroupId comes from the time passed in and never repeats an id", () => {
  assert.equal(nextGroupId([], 1000), "g" + (1000).toString(36));
  const taken = [g("g" + (1000).toString(36), [])];
  assert.equal(nextGroupId(taken, 1000), "g" + (1000).toString(36) + "-2");
});

test("createGroup adds an empty group named Group in the first color no group uses", () => {
  const before = [g("a", ["s1", "s2"], "red")];
  assert.deepEqual(createGroup(before, "n"), [g("a", ["s1", "s2"], "red"), g("n", [], "green", "Group")]);
  assert.deepEqual(before, [g("a", ["s1", "s2"], "red")]);
  assert.deepEqual(createGroup([], "n"), [g("n", [], "red", "Group")]);
});

test("addToGroup moves a space between groups, and the group it leaves stays even when empty", () => {
  const groups = [g("a", ["s1", "s2"]), g("b", ["s3"])];
  assert.deepEqual(addToGroup(groups, "s1", "b"), [g("a", ["s2"]), g("b", ["s3", "s1"])]);
  assert.deepEqual(addToGroup(groups, "s9", "a"), [g("a", ["s1", "s2", "s9"]), g("b", ["s3"])]);
  assert.deepEqual(addToGroup(groups, "s3", "a"), [g("a", ["s1", "s2", "s3"]), g("b", [])]);
});

test("addToGroup gives an empty group its first space", () => {
  assert.deepEqual(addToGroup([g("a", ["s1"]), g("e", [])], "s1", "e"), [g("a", []), g("e", ["s1"])]);
});

test("changes that change nothing return the same array", () => {
  const groups = [g("a", ["s1"]), g("b", ["s2"], "blue")];
  assert.equal(addToGroup(groups, "s1", "a"), groups);
  assert.equal(addToGroup(groups, "s1", "missing"), groups);
  assert.equal(removeFromGroup(groups, "s9"), groups);
  assert.equal(renameGroup(groups, "a", "a"), groups);
  assert.equal(renameGroup(groups, "a", "   "), groups);
  assert.equal(renameGroup(groups, "missing", "x"), groups);
  assert.equal(setGroupColor(groups, "b", "blue"), groups);
  assert.equal(setGroupColor(groups, "b", "purple"), groups);
  assert.equal(ungroup(groups, "missing"), groups);
});

test("removeFromGroup takes the space out and keeps a group left empty", () => {
  const groups = [g("a", ["s1", "s2"]), g("b", ["s3"])];
  assert.deepEqual(removeFromGroup(groups, "s1"), [g("a", ["s2"]), g("b", ["s3"])]);
  assert.deepEqual(removeFromGroup(groups, "s3"), [g("a", ["s1", "s2"]), g("b", [])]);
});

test("renameGroup trims the name; an empty name keeps the old one", () => {
  const groups = [g("a", ["s1"], "red", "Old")];
  assert.deepEqual(renameGroup(groups, "a", "  Work  "), [g("a", ["s1"], "red", "Work")]);
  assert.deepEqual(renameGroup(groups, "a", ""), groups);
});

test("renameGroup ignores a name that is not text", () => {
  const groups = [g("a", ["s1"], "red", "Old")];
  assert.equal(renameGroup(groups, "a", undefined), groups);
  assert.equal(renameGroup(groups, "a", 42), groups);
});

test("createGroup refuses an id that is already taken", () => {
  const groups = [g("a", ["s1"]), g("b", ["s2"])];
  assert.equal(createGroup(groups, "b"), groups);
});

test("setGroupColor takes only the six names", () => {
  const groups = [g("a", ["s1"], "red")];
  assert.deepEqual(setGroupColor(groups, "a", "cyan"), [g("a", ["s1"], "cyan")]);
});

test("ungroup deletes the group and nothing else", () => {
  assert.deepEqual(ungroup([g("a", ["s1"]), g("b", ["s2"])], "a"), [g("b", ["s2"])]);
});

test("pruneGroups drops closed spaces, and a group left with no live member stays", () => {
  const spaces = list("s1", "s3");
  const groups = [g("a", ["s1", "s2"]), g("b", ["s4"]), g("c", ["s3"])];
  assert.deepEqual(pruneGroups(groups, spaces, READY), [g("a", ["s1"]), g("b", []), g("c", ["s3"])]);
});

test("pruneGroups keeps a group that was stored empty", () => {
  const spaces = list("s1");
  const groups = [g("a", []), g("b", ["s1"])];
  assert.equal(pruneGroups(groups, spaces, READY), groups);
});

test("ids that look like object keys are kept like any other", () => {
  const spaces = list("constructor");
  const groups = [g("a", ["constructor"])];
  assert.equal(pruneGroups(groups, spaces, READY), groups);
});

test("pruneGroups drops only closed spaces: a member that is a worktree child now keeps its group, name and color", () => {
  const spaces = list("app", "feat");
  const groups = [g("a", ["app"]), g("b", ["closed", "feat"], "cyan", "Client")];
  assert.deepEqual(pruneGroups(groups, spaces, READY), [g("a", ["app"]), g("b", ["feat"], "cyan", "Client")]);
  const alone = [g("b", ["feat"], "cyan", "Client")];
  assert.equal(pruneGroups(alone, spaces, READY), alone);
});

test("pruneGroups keeps a space only in the first group that lists it", () => {
  const spaces = list("s1", "s2");
  assert.deepEqual(pruneGroups([g("a", ["s1"]), g("b", ["s1", "s2"])], spaces, READY),
    [g("a", ["s1"]), g("b", ["s2"])]);
});

test("pruneGroups changes nothing while it could be a false alarm", () => {
  const spaces = list("s1");
  const groups = [g("a", ["s1", "gone"]), g("b", ["gone2"])];
  assert.equal(pruneGroups(groups, [], READY), groups);
  assert.equal(pruneGroups(groups, spaces, [...READY, { name: "vps", layout: "loading" }]), groups);
  assert.equal(pruneGroups(groups, spaces, [...READY, { name: "vps", layout: "unavailable" }]), groups);
});

test("pruneGroups needs no git facts: a closed space is dropped while they are still unknown", () => {
  const groups = [g("a", ["s1", "gone"]), g("b", ["gone2"])];
  assert.deepEqual(pruneGroups(groups, list("s1"), READY), [g("a", ["s1"]), g("b", [])]);
});

test("pruneGroups returns the same array when nothing is to drop", () => {
  const spaces = list("s1", space("s2", { machine: "vps" }));
  const groups = [g("a", ["s1"]), g("b", ["s2"])];
  assert.equal(pruneGroups(groups, spaces, [...READY, { name: "vps", layout: "ready" }]), groups);
});

const placed = (group, before, after) => ({ ...group, place: { before, after } });

test("readGroups keeps a place that names a space, and drops one that names none", () => {
  assert.deepEqual(readGroups([
    { ...g("a", []), place: { before: "s1", after: "s0" } },
    { ...g("b", []), place: { before: "s1" } },
    { ...g("c", []), place: { before: 3, after: null } },
    { ...g("d", []), place: "top" },
  ]), [placed(g("a", []), "s1", "s0"), placed(g("b", []), "s1", null), g("c", []), g("d", [])]);
});

test("placeGroups stores each seat's place, and puts the placed groups in the order they are drawn in", () => {
  const groups = [g("G", ["x"]), g("E", []), g("H", ["y"]), g("F", [])];
  const out = placeGroups(groups, [{ id: "F", before: "x", after: null }, { id: "E", before: "x", after: null }]);
  assert.deepEqual(out, [g("G", ["x"]), placed(g("F", []), "x", null), g("H", ["y"]), placed(g("E", []), "x", null)]);
  assert.equal(out[0], groups[0]);
  assert.equal(placeGroups(out, [{ id: "F", before: "x", after: null }, { id: "E", before: "x", after: null }]), out, "nothing to change");
  assert.equal(placeGroups(groups, []), groups);
  assert.equal(placeGroups(groups, [{ id: "gone", before: "x", after: null }]), groups);
});

test("a place outlives a rename and a new color, and unplace lets it go", () => {
  const groups = [placed(g("E", []), "x", "w"), g("G", ["x"])];
  assert.deepEqual(setGroupColor(renameGroup(groups, "E", "Later"), "E", "cyan")[0].place, { before: "x", after: "w" });
  assert.deepEqual(unplace(groups, ["E", "G"]), [g("E", []), g("G", ["x"])]);
  assert.equal(unplace(groups, ["G"]), groups);
});
