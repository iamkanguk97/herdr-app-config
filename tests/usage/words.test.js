import { test } from "node:test";
import assert from "node:assert/strict";
import { left, ago, limitHover } from "../../mods/usage/words.js";
import { HOUR, MINUTE, DAY, NOW, five, week, fable } from "./fixtures.js";

test("time left is said in its two largest units", () => {
  const said = [
    [2 * HOUR + 41 * MINUTE, "2h 41m"], [2 * HOUR, "2h"], [41 * MINUTE + 59_000, "41m"], [MINUTE, "1m"], [59_000, "<1m"],
    [3 * DAY + 6 * HOUR + 50 * MINUTE, "3d 6h"], [3 * DAY + 50 * MINUTE, "3d"],
  ];
  for (const [ms, text] of said) assert.equal(left(ms), text);
});

test("time since is said in its largest unit", () => {
  const said = [
    [0, "Just now"], [59_000, "Just now"], [2 * MINUTE, "2m ago"], [59 * MINUTE, "59m ago"], [3 * HOUR, "3h ago"], [2 * DAY + HOUR, "2d ago"],
  ];
  for (const [ms, text] of said) assert.equal(ago(ms), text);
});

test("a file dated ahead of the clock was just written", () => {
  assert.equal(ago(-5000), "Just now");
});

test("hovering a limit says its name, both shares and when it resets", () => {
  assert.equal(limitHover("Claude Code", week(64), NOW), "Claude Code · Week\n64% used, 54% of the week gone\nResets Mon 17:19, in 3d 6h");
});

test("a model's own limit names the period first", () => {
  assert.equal(limitHover("Claude Code", fable(78), NOW).split("\n")[0], "Claude Code · Week (Fable)");
});

test("a reset later today needs no day", () => {
  assert.equal(limitHover("Claude Code", five(32), NOW), "Claude Code · 5h\n32% used, 46% of the 5 hours gone\nResets 14:00, in 2h 41m");
});

test("hovering a limit without a reset time says what is known", () => {
  assert.equal(limitHover("Claude Code", five(0, null), NOW), "Claude Code · 5h\n0% used");
});

test("hovering a limit that has reset says that the new values are still to come", () => {
  assert.equal(limitHover("Claude Code", five(93, -2 * MINUTE), NOW), "Claude Code · 5h\nReset 2m ago, waiting for new values");
  assert.equal(limitHover("Claude Code", five(93, 0), NOW), "Claude Code · 5h\nReset just now, waiting for new values");
});

test("hovering an old limit says how old it is", () => {
  const old = { ...week(64), at: NOW - 38 * MINUTE };
  assert.equal(limitHover("Claude Code", old, NOW, true).split("\n").at(-1), "Updated 38m ago");
  assert.equal(limitHover("Claude Code", { ...five(93, -DAY), at: NOW - 2 * DAY }, NOW, true), "Claude Code · 5h\nReset 1d ago, waiting for new values\nUpdated 2d ago");
  assert.doesNotMatch(limitHover("Claude Code", old, NOW), /Updated/);
});
