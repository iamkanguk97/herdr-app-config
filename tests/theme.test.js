import { test } from "node:test";
import assert from "node:assert/strict";
import { themeName, themeStep, currentLook } from "../mods/seasons/theme.js";

const all = () => true;
const none = () => false;
const MINE = { light: "paper", dark: "atom-one-dark" };
const WINTER = { light: "seasons-winter-light", dark: "seasons-winter-dark" };
const look = (value) => () => value;
const LIGHT = new Set(["paper", "seasons-winter-light", "my-light"]);
const isLight = (name) => LIGHT.has(name);

test("theme names follow seasons-<season>-<light|dark>", () => {
  assert.equal(themeName("spring", "light"), "seasons-spring-light");
  assert.equal(themeName("winter", "dark"), "seasons-winter-dark");
});

test("turning seasonal colors on applies both halves and remembers the look before", () => {
  assert.deepEqual(themeStep({ season: "winter", colorsOn: true, entry: undefined, look: look(MINE), hasTheme: all }), {
    apply: ["seasons-winter-light", "seasons-winter-dark"],
    entry: { season: "winter", before: MINE },
    missing: false,
  });
});

test("a new season applies its themes and keeps the look from before seasonal colors", () => {
  const entry = { season: "winter", before: MINE };
  assert.deepEqual(themeStep({ season: "spring", colorsOn: true, entry, look: look(WINTER), hasTheme: all }), {
    apply: ["seasons-spring-light", "seasons-spring-dark"],
    entry: { season: "spring", before: MINE },
    missing: false,
  });
});

test("the season already applied changes nothing, keeping the person's own pick", () => {
  const entry = { season: "winter", before: MINE };
  const step = themeStep({ season: "winter", colorsOn: true, entry, look: look(WINTER), hasTheme: all });
  assert.deepEqual(step, { apply: [], entry, missing: false });
  assert.equal(step.entry, entry);
});

test("turning seasonal colors off brings back the look from before", () => {
  const entry = { season: "winter", before: MINE };
  assert.deepEqual(themeStep({ season: "winter", colorsOn: false, entry, look: look(WINTER), hasTheme: all }), {
    apply: ["paper", "atom-one-dark"],
    entry: undefined,
    missing: false,
  });
});

test("turning off keeps a half the person picked while seasonal colors were on", () => {
  const entry = { season: "winter", before: MINE };
  const now = { light: "seasons-winter-light", dark: "my-dark" };
  assert.deepEqual(themeStep({ season: "winter", colorsOn: false, entry, look: look(now), hasTheme: all }), {
    apply: ["paper"],
    entry: undefined,
    missing: false,
  });
});

test("seasonal colors off with nothing applied changes nothing", () => {
  assert.deepEqual(themeStep({ season: "winter", colorsOn: false, entry: undefined, look: look(MINE), hasTheme: all }), {
    apply: [],
    entry: undefined,
    missing: false,
  });
});

test("a missing theme applies neither half and reports it", () => {
  const entry = { season: "winter", before: MINE };
  const onlyLight = (name) => name.endsWith("-light");
  for (const hasTheme of [none, onlyLight]) {
    const step = themeStep({ season: "spring", colorsOn: true, entry, look: look(WINTER), hasTheme });
    assert.deepEqual(step, { apply: [], entry, missing: true });
  }
});

test("availability and the current look are only read when needed", () => {
  const throws = () => assert.fail("called");
  const entry = { season: "winter", before: MINE };
  themeStep({ season: "winter", colorsOn: true, entry, look: throws, hasTheme: throws });
  themeStep({ season: "winter", colorsOn: false, entry: undefined, look: throws, hasTheme: throws });
});

test("the current look takes the layout's picks as they are", () => {
  assert.deepEqual(currentLook({ theme: MINE, shown: "atom-one-dark", isLight }), MINE);
});

test("the current look fills a missing half from what is shown, else Herdr's default", () => {
  assert.deepEqual(currentLook({ theme: undefined, shown: "atom-one-dark", isLight }), {
    light: "paper",
    dark: "atom-one-dark",
  });
  assert.deepEqual(currentLook({ theme: undefined, shown: "my-light", isLight }), {
    light: "my-light",
    dark: "graphite",
  });
  assert.deepEqual(currentLook({ theme: { dark: "atom-one-dark" }, shown: "my-light", isLight }), {
    light: "my-light",
    dark: "atom-one-dark",
  });
});

test("a single theme name counts for its own half only", () => {
  assert.deepEqual(currentLook({ theme: "atom-one-dark", shown: "atom-one-dark", isLight }), {
    light: "paper",
    dark: "atom-one-dark",
  });
});
