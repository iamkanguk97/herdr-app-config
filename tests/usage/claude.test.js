import { test } from "node:test";
import assert from "node:assert/strict";
import { newest, readLimits } from "../../mods/usage/claude.js";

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
const read = (more = {}) => readLimits(JSON.stringify({ ...FILE, ...more }));
const used = (limits) => Object.fromEntries(limits.map((l) => [l.label, l.used]));

test("the file's three limits come out in the order they are shown", () => {
  assert.deepEqual(read(), [
    { label: "5h", model: null, used: 5, resetAt: Date.parse("2027-01-01T18:00:00Z"), period: 5 * HOUR },
    { label: "Week", model: null, used: 23, resetAt: AT, period: WEEK },
    { label: "Fable", model: "Fable", used: 36, resetAt: AT, period: WEEK },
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
  assert.deepEqual(readLimits("{}"), []);
  for (const text of ["", '{"sess', "[]", "null", "5"]) assert.equal(readLimits(text), null, text);
});

test("the newest account file is the one to read", () => {
  const stdout = [
    "1798779000 /home/me/.cache/ccstatusline/usage-00000000000000aa.json",
    "1798779900 /home/me/.cache/ccstatusline/usage-00000000000000bb.json",
    "1798779300 /home/me/.cache/ccstatusline/usage-00000000000000cc.json",
  ].join("\n");
  assert.deepEqual(newest(stdout), { path: "/home/me/.cache/ccstatusline/usage-00000000000000bb.json", at: 1_798_779_900_000 });
});

test("ccstatusline's other files are not read, even when newer", () => {
  const stdout = [
    "1798779000 /home/my name/.cache/ccstatusline/usage-00000000000000aa.json",
    "1798779900 /home/my name/.cache/ccstatusline/usage-account.json",
    "1798779900 /home/my name/.cache/ccstatusline/usage.json",
    "1798779900 /home/my name/.cache/ccstatusline/usage-00000000000000aa.credentials.lock",
  ].join("\n");
  assert.equal(newest(stdout).path, "/home/my name/.cache/ccstatusline/usage-00000000000000aa.json");
});

test("no account file", () => {
  assert.equal(newest(""), null);
  assert.equal(newest("1798779900 /home/me/.cache/ccstatusline/usage.json\n"), null);
});
