import { test } from "node:test";
import assert from "node:assert/strict";
import { newest, readLimits, merge } from "../../mods/usage/claude.js";

const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;
const AT = Date.parse("2027-01-04T05:00:00Z");

// As ccstatusline 2.2.34 writes it.
const FILE = {
  sessionUsage: 5, sessionResetAt: "2027-01-01T18:00:00+00:00",
  weeklyUsage: 23, weeklyResetAt: "2027-01-04T05:00:00+00:00",
  extraUsageEnabled: false, weeklySonnetUsage: 0, weeklyOpusUsage: 0,
  fableUsage: 36, fableResetAt: "2027-01-04T05:00:00+00:00",
  tokenHash: "0123",
};
const CC = { path: "/home/me/.cache/ccstatusline/usage-00000000000000aa.json", at: 100 };
const OURS = { path: "/home/me/.cache/herdr-app-config/claude-1f0c2a9e-aaaa.json", at: 200 };
const read = (more = {}) => readLimits(CC, JSON.stringify({ ...FILE, ...more }));
const used = (limits) => Object.fromEntries(limits.map((l) => [l.label, l.used]));

test("the file's three limits come out in the order they are shown", () => {
  assert.deepEqual(read(), [
    { label: "5h", model: null, used: 5, resetAt: Date.parse("2027-01-01T18:00:00Z"), period: 5 * HOUR, at: 100 },
    { label: "Week", model: null, used: 23, resetAt: AT, period: WEEK, at: 100 },
    { label: "Fable", model: "Fable", used: 36, resetAt: AT, period: WEEK, at: 100 },
  ]);
});

test("a limit the file has no number for is left out", () => {
  for (const fableUsage of [null, undefined, "36", Number.NaN]) {
    assert.deepEqual(used(read({ fableUsage })), { "5h": 5, Week: 23 });
  }
});

test("a used share is a whole number from 0 to 100, and 100 only when all is used", () => {
  assert.deepEqual(used(read({ sessionUsage: 120, weeklyUsage: -1, fableUsage: 99.6 })), { "5h": 100, Week: 0, Fable: 99 });
});

test("a limit without a readable reset time keeps its share", () => {
  for (const sessionResetAt of [null, undefined, "soon", 5]) {
    const [first] = read({ sessionResetAt });
    assert.equal(first.used, 5);
    assert.equal(first.resetAt, null);
  }
});

test("a file without limits has none, and a file that is not an object cannot be read", () => {
  for (const file of [CC, OURS]) {
    assert.deepEqual(readLimits(file, "{}"), []);
    for (const text of ["", '{"sess', "[]", "null", "5"]) assert.equal(readLimits(file, text), null, text);
  }
});

// As mods/usage/statusline.sh keeps it.
const passed = (rate_limits) => readLimits(OURS, JSON.stringify({ spent: 2300, rate_limits }));

test("what Claude Code passes holds the two limits on all use, with reset times in seconds", () => {
  const five_hour = { used_percentage: 23.5, resets_at: Date.parse("2027-01-01T18:00:00Z") / 1000 };
  const seven_day = { used_percentage: 41.2, resets_at: AT / 1000 };
  assert.deepEqual(passed({ five_hour, seven_day, spend_limit: { used_percentage: 120, resets_at: 1 } }), [
    { label: "5h", model: null, used: 23, resetAt: Date.parse("2027-01-01T18:00:00Z"), period: 5 * HOUR, at: 200 },
    { label: "Week", model: null, used: 41, resetAt: AT, period: WEEK, at: 200 },
  ]);
  assert.deepEqual(used(passed({ five_hour: null, seven_day })), { Week: 41 });
  for (const resets_at of [null, undefined, "1798790400"]) assert.equal(passed({ five_hour: { used_percentage: 5, resets_at } })[0].resetAt, null);
  for (const odd of [null, [], "no", { five_hour: 5 }, { five_hour: { used_percentage: "5" } }]) assert.deepEqual(passed(odd), []);
});

const listed = (...lines) => newest(lines.map(([seconds, path]) => `${seconds} ${path}`).join("\n"));
const cc = (name) => `/home/my name/.cache/ccstatusline/${name}`;
const ours = (name) => `/home/my name/.cache/herdr-app-config/${name}`;

test("the newest sessions' files and ccstatusline's newest one are read", () => {
  assert.deepEqual(
    listed(
      [1798779000, cc("usage-00000000000000aa.json")],
      [1798779900, cc("usage-00000000000000bb.json")],
      [1798779300, cc("usage-00000000000000cc.json")],
      [1798779100, ours("claude-one.json")],
      [1798779200, ours("claude-two.json")],
    ),
    [
      { path: ours("claude-two.json"), at: 1_798_779_200_000 },
      { path: ours("claude-one.json"), at: 1_798_779_100_000 },
      { path: cc("usage-00000000000000bb.json"), at: 1_798_779_900_000 },
    ],
  );
});

test("other files in those folders are not read, even when newer", () => {
  assert.deepEqual(
    listed(
      [1798779000, cc("usage-00000000000000aa.json")],
      [1798779900, cc("usage-account.json")],
      [1798779900, cc("usage.json")],
      [1798779900, cc("usage-00000000000000aa.credentials.lock")],
      [1798779900, ours("claude-one.json.123")],
      [1798779900, ours("codex-one.json")],
    ).map((file) => file.path),
    [cc("usage-00000000000000aa.json")],
  );
  assert.deepEqual(newest(""), []);
});

test("each limit is the newest one known, in the order they are shown", () => {
  const limit = (label, used, at) => ({ label, used, at });
  const said = (...limits) => merge(limits).map((l) => [l.label, l.used, l.at]);
  const fetched = [limit("Fable", 3, 100), limit("5h", 1, 100), limit("Week", 2, 100)];
  assert.deepEqual(said(limit("5h", 7, 200), limit("Week", 8, 200), ...fetched), [["5h", 7, 200], ["Week", 8, 200], ["Fable", 3, 100]]);
  assert.deepEqual(said(limit("5h", 7, 50), limit("Week", 8, 200), ...fetched), [["5h", 1, 100], ["Week", 8, 200], ["Fable", 3, 100]]);
  assert.deepEqual(said(limit("Week", 8, 200)), [["Week", 8, 200]]);
  assert.deepEqual(said(), []);
});
