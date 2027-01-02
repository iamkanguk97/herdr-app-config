import { test } from "node:test";
import assert from "node:assert/strict";
import { levelOf, gone, hasReset, usedUp, railLimit } from "../../mods/usage/limits.js";
import { HOUR, MINUTE, DAY, NOW, five, week, fable } from "./fixtures.js";

test("a limit is high from 75% and critical from 90%", () => {
  assert.deepEqual([0, 74, 75, 89, 90, 100].map(levelOf), ["calm", "calm", "high", "high", "critical", "critical"]);
});

test("the share of the period that is gone follows from the time left", () => {
  assert.equal(gone(five(0, 5 * HOUR), NOW), 0);
  assert.equal(gone(five(0, HOUR), NOW), 0.8);
  assert.ok(Math.abs(gone(five(32), NOW) - 139 / 300) < 1e-9);
});

test("more time left than the period has counts as its start", () => {
  assert.equal(gone(five(0, 6 * HOUR), NOW), 0);
});

test("nothing is known to be gone without a reset time still to come", () => {
  assert.equal(gone(five(32, null), NOW), null);
  assert.equal(gone(five(32, 0), NOW), null);
  assert.equal(gone(five(32, -MINUTE), NOW), null);
});

test("a limit has reset once its reset time is reached", () => {
  assert.equal(hasReset(five(32, 1), NOW), false);
  assert.equal(hasReset(five(32, 0), NOW), true);
  assert.equal(hasReset(five(32, null), NOW), false);
});

test("the used-up limit that is named is the one that holds back the most for the longest", () => {
  assert.equal(usedUp([five(100), week(100), fable(100)], NOW).label, "Week");
  assert.equal(usedUp([five(100), week(64), fable(100)], NOW).label, "5h");
  assert.equal(usedUp([five(99), week(64), fable(100)], NOW).label, "Fable");
  assert.equal(usedUp([five(99), week(64), fable(99)], NOW), null);
});

test("a used-up limit counts no more once it has reset", () => {
  assert.equal(usedUp([five(100, -MINUTE), week(64)], NOW), null);
});

test("a narrow sidebar shows the 5h limit, else the shortest one", () => {
  assert.equal(railLimit([week(23), five(5), fable(36)]).label, "5h");
  assert.equal(railLimit([fable(36), week(23)]).label, "Week");
  assert.equal(railLimit([{ ...week(23), label: "Month", period: 30 * DAY }, fable(36)]).label, "Fable");
  assert.equal(railLimit([]), null);
});
