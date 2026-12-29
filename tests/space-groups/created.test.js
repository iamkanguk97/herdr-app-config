import { test } from "node:test";
import assert from "node:assert/strict";
import { CREATED_KEY, readCreated, lacksRecord, noteCreated, age, ageWords, nextAgeChange } from "../../mods/space-groups/created.js";
import { space, list } from "./fixtures.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = 1_800_000_000_000;

const tabs = (...ids) => ids.map((id) => ({ id }));
const pane = (tab, terminal) => ({ pane: `p-${terminal}`, tab, terminal });
const note = (more) => noteCreated({ created: {}, spaces: [], panes: [], terminals: [], complete: true, ...more });

test("a space was made when the oldest terminal in any of its tabs was", () => {
  const spaces = list(space("a", { tabs: tabs("t1", "t2") }), space("b", { tabs: tabs("t3") }));
  const panes = [pane("t1", "x"), pane("t2", "y"), pane("t3", "z")];
  const terminals = [{ address: "x", created_ms: 500 }, { address: "y", created_ms: 300 }, { address: "z", created_ms: 100 }];
  assert.deepEqual(note({ spaces, panes, terminals }), { a: 300, b: 100 });
});

test("once recorded, the time stays when that terminal closes or an older one moves in", () => {
  const spaces = list(space("a", { tabs: tabs("t1") }));
  const created = { a: 300 };
  assert.equal(note({ created, spaces }), created);
  assert.equal(note({ created, spaces, panes: [pane("t1", "x")], terminals: [{ address: "x", created_ms: 100 }] }), created);
});

test("a space whose terminals say no time has no record, and is looked at again", () => {
  const spaces = list(space("a", { tabs: tabs("t1") }));
  const panes = [pane("t1", "x"), { pane: "m", tab: "t1", terminal: null, mod: "files" }];
  for (const terminals of [[], [{ address: "x" }], [{ address: "x", created_ms: null }], [{ address: "other", created_ms: 5 }]]) {
    assert.deepEqual(note({ spaces, panes, terminals }), {});
  }
  assert.equal(lacksRecord({}, spaces), true);
  assert.equal(lacksRecord({ a: 1 }, spaces), false);
  assert.equal(lacksRecord({}, []), false);
});

test("a closed space is forgotten, but not while another machine is still loading", () => {
  const created = { a: 300, gone: 100 };
  assert.deepEqual(note({ created, spaces: list("a") }), { a: 300 });
  assert.equal(note({ created, spaces: list("a"), complete: false }), created);
});

test("what was stored is read back, and anything that is not a time is left out", () => {
  assert.equal(CREATED_KEY, "spaces.created");
  assert.deepEqual(readCreated('{"a":300,"b":"x","c":null,"d":-1}'), { a: 300 });
  for (const text of [null, "", "{", "[1]", "7", "null"]) assert.deepEqual(readCreated(text), {});
});

test("an age is one number and one unit, with weeks from day 14", () => {
  const cases = [
    [0, "<1m"], [59_999, "<1m"], [MINUTE, "1m"], [59 * MINUTE, "59m"], [HOUR, "1h"], [23 * HOUR, "23h"], [DAY, "1d"],
    [13 * DAY, "13d"], [14 * DAY - 1, "13d"], [14 * DAY, "2w"], [400 * DAY, "57w"],
  ];
  for (const [ms, text] of cases) assert.equal(age(ms), text);
});

test("a space made on a computer whose clock is ahead is new, not older than nothing", () => {
  assert.equal(age(-5 * MINUTE), "<1m");
  assert.equal(ageWords(-5 * MINUTE), "Created just now");
});

test("in words, one of a unit is singular", () => {
  assert.equal(ageWords(30_000), "Created just now");
  assert.equal(ageWords(MINUTE), "Created 1 minute ago");
  assert.equal(ageWords(2 * HOUR), "Created 2 hours ago");
  assert.equal(ageWords(12 * DAY), "Created 12 days ago");
  assert.equal(ageWords(21 * DAY), "Created 3 weeks ago");
});

test("the next change is when the first of the ages reads differently", () => {
  const at = (...ages) => nextAgeChange(ages.map((ms) => NOW - ms), NOW) - NOW;
  assert.equal(nextAgeChange([], NOW), null);
  assert.equal(at(0), MINUTE);
  assert.equal(at(5 * MINUTE + 30_000), 30_000);
  assert.equal(at(59 * MINUTE), MINUTE);
  assert.equal(at(13 * DAY + 23 * HOUR), HOUR);
  assert.equal(at(20 * DAY), DAY);
  assert.equal(at(20 * DAY, 3 * HOUR + 50 * MINUTE), 10 * MINUTE);
  assert.equal(at(-5 * MINUTE), 6 * MINUTE);
});
