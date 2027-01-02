import { test } from "node:test";
import assert from "node:assert/strict";
import { CLAUDE } from "../../mods/usage/claude.js";
import { present, isRail, showsLeft, blockHeight } from "../../mods/usage/view.js";
import { HOUR, MINUTE, DAY, NOW, five, week, fable } from "./fixtures.js";

const agent = (limits, more = {}) => ({ ...CLAUDE, at: NOW - 2 * MINUTE, limits, problem: null, ...more });
const show = (limits, more) => present([agent(limits, more)], NOW);
const cells = (view) => view.agents[0].rows.map((r) => [r.label, r.pct, r.left, r.level]);
const SOON = HOUR + 12 * MINUTE;
const LATER = 2 * DAY + 2 * HOUR;

test("plenty left: every limit with its share and the time to its reset", () => {
  const view = show([five(32), week(41), fable(52)]);
  assert.equal(view.stamp, "2m ago");
  assert.equal(view.stale, false);
  const [claude] = view.agents;
  assert.deepEqual([claude.id, claude.name, claude.icon], ["claude", "Claude Code", "icons/claude.svg"]);
  assert.equal(claude.status, null);
  assert.equal(claude.message, null);
  assert.deepEqual(cells(view), [["5h", "32%", "2h 41m", "calm"], ["Week", "41%", "3d 6h", "calm"], ["Fable", "52%", "3d 6h", "calm"]]);
  assert.equal(claude.rows[0].fill, 0.32);
  assert.equal(claude.rows[0].tick, 0.46);
  assert.match(claude.rows[2].hover, /^Claude Code · Week \(Fable\)\n52% used/);
});

test("each limit takes the level of its own share", () => {
  const view = show([five(93, SOON), week(64, LATER), fable(78, LATER)]);
  assert.deepEqual(cells(view), [["5h", "93%", "1h 12m", "critical"], ["Week", "64%", "2d 2h", "calm"], ["Fable", "78%", "2d 2h", "high"]]);
});

test("a used-up limit is named beside the agent", () => {
  assert.equal(show([five(100, SOON), week(66), fable(71)]).agents[0].status, "5h used up");
  assert.equal(show([five(40), week(72), fable(100)]).agents[0].status, "Fable used up");
});

test("loading: the limits to expect, without values", () => {
  const view = present([{ ...CLAUDE, at: null, limits: [], problem: "loading" }], NOW);
  assert.equal(view.stamp, "Loading");
  assert.equal(view.stale, false);
  assert.deepEqual(cells(view), [["5h", "–", "–", null], ["Week", "–", "–", null], ["Fable", "–", "–", null]]);
  for (const row of view.agents[0].rows) assert.deepEqual([row.fill, row.tick, row.hover], [0, null, null]);
});

test("values are old once 10 minutes have passed since the refresh", () => {
  const at = (ms) => show([five(32)], { at: NOW - ms });
  assert.equal(at(10 * MINUTE).stale, false);
  assert.equal(at(10 * MINUTE + 1000).stale, true);
  assert.equal(at(38 * MINUTE).stamp, "38m ago");
  assert.deepEqual(cells(at(38 * MINUTE)), [["5h", "32%", "2h 41m", "calm"]]);
});

test("without values the block says why, and has no refresh time", () => {
  const said = (limits, more) => {
    const view = show(limits, more);
    assert.equal(view.stamp, null);
    assert.equal(view.stale, false);
    assert.deepEqual(view.agents[0].rows, []);
    return view.agents[0].message;
  };
  assert.equal(said([]), "No plan limits to show for this account.");
  assert.equal(said([], { at: NOW - 3 * DAY }), "No plan limits to show for this account.");
  assert.equal(said([], { at: null, problem: "missing" }), "No usage data yet. It comes from ccstatusline.");
  assert.equal(said([], { at: null, problem: "unreadable" }), "The usage data could not be read.");
});

test("a limit that has just reset is at 0% until the file says more", () => {
  const view = show([five(100, -MINUTE), week(66, LATER)]);
  assert.deepEqual(cells(view), [["5h", "0%", "–", "calm"], ["Week", "66%", "2d 2h", "calm"]]);
  assert.deepEqual([view.agents[0].rows[0].fill, view.agents[0].rows[0].tick], [0, null]);
  assert.equal(view.agents[0].status, null);
});

test("a limit that reset after old values were written has no known share", () => {
  const view = show([five(93, -DAY), week(66, LATER)], { at: NOW - 3 * DAY });
  assert.deepEqual(cells(view), [["5h", "–", "–", null], ["Week", "66%", "2d 2h", "calm"]]);
});

test("a limit not started yet has a share but no time left", () => {
  assert.deepEqual(cells(show([five(0, null)])), [["5h", "0%", "–", "calm"]]);
});

test("a narrow sidebar shows one limit, and a dot when another is at 90% or more", () => {
  const rail = (...limits) => show(limits).agents[0].rail;
  const { hover, ...shown } = rail(five(32), week(41), fable(95));
  assert.deepEqual(shown, { pct: "32%", label: "5h", level: "calm", dot: true });
  assert.equal(hover, "Claude Code, 2m ago\n5h: 32%, resets in 2h 41m\nWeek: 41%, resets in 3d 6h\nFable: 95%, resets in 3d 6h");
  assert.equal(rail(five(95), week(41), fable(52)).dot, false);
  assert.equal(rail(five(32), week(89), fable(52)).dot, false);
  assert.equal(rail(five(32), week(95, -MINUTE), fable(52)).dot, false);
  assert.equal(rail(week(41), fable(52)).label, "Week");
});

test("a narrow sidebar without values says why on hover", () => {
  const rail = (more) => present([{ ...CLAUDE, at: null, limits: [], ...more }], NOW).agents[0].rail;
  assert.deepEqual(rail({ problem: "loading" }), { pct: "–", label: "5h", level: null, dot: false, hover: "Claude Code\nLoading" });
  assert.deepEqual(rail({ problem: "missing" }),
    { pct: "–", label: null, level: null, dot: false, hover: "Claude Code\nNo usage data yet. It comes from ccstatusline." });
});

test("a limit without a reset time has none on a narrow sidebar's hover either", () => {
  assert.equal(show([five(0, null)]).agents[0].rail.hover, "Claude Code, 2m ago\n5h: 0%");
});

test("the sidebar's width is measured before zoom", () => {
  assert.deepEqual([isRail(200, 1), isRail(200, 1.5), isRail(159, 1), isRail(null, 1)], [false, true, true, false]);
  assert.deepEqual([showsLeft(200, 1), showsLeft(240, 1.5), showsLeft(199, 1), showsLeft(null, 1)], [true, false, false, true]);
});

test("the block is as high as what it shows", () => {
  assert.equal(blockHeight(show([five(32), week(41), fable(52)]), false), 122);
  assert.equal(blockHeight(show([five(32), week(41)]), false), 102);
  assert.equal(blockHeight(show([]), false), 122);
  assert.equal(blockHeight(show([five(32), week(41), fable(52)]), true), 72);
  assert.equal(blockHeight(show([]), true), 72);
});

test("more agents stand apart", () => {
  const two = present([agent([five(32), week(41), fable(52)]), { ...agent([week(37)]), id: "codex", name: "Codex" }], NOW);
  assert.equal(blockHeight(two, false), 122 + 6 + 24 + 20);
  assert.equal(blockHeight(two, true), 72 + 12 + 52);
});

test("one refresh time stands for all agents: the oldest", () => {
  const two = present([agent([five(32)]), { ...agent([week(37)]), id: "codex", at: NOW - 20 * MINUTE }], NOW);
  assert.equal(two.stamp, "20m ago");
  assert.deepEqual([two.stale, two.agents[0].stale, two.agents[1].stale], [true, false, true]);
});
