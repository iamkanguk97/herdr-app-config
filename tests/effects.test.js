import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { SEASONS } from "../mods/seasons/season.js";
import { EFFECTS, AMOUNT } from "../mods/seasons/effects/index.js";
import { contrast } from "./color.js";

const HEX = /^#[0-9a-f]{6}$/i;
const layers = () => SEASONS.flatMap((season) => EFFECTS[season].layers.map((def, i) => [`${season}[${i}]`, def]));

test("every season has an effect with at least one layer", () => {
  for (const season of SEASONS) assert.ok(EFFECTS[season]?.layers.length > 0, season);
});

test("every layer has light and dark colors as #rrggbb", () => {
  for (const [name, def] of layers()) {
    for (const mode of ["light", "dark"]) {
      assert.ok(def.colors[mode].length > 0, `${name} ${mode}`);
      for (const c of def.colors[mode]) assert.match(c, HEX, `${name} ${mode}`);
      assert.ok(def.opacity[mode] > 0 && def.opacity[mode] <= 1, `${name} ${mode} opacity`);
    }
  }
});

test("every drawn shape has its svg in shapes/", () => {
  for (const [name, def] of layers()) {
    if (def.shape === "dot") continue;
    assert.ok(existsSync(new URL(`../mods/seasons/shapes/${def.shape}.svg`, import.meta.url)), `${name} ${def.shape}`);
  }
});

test("light colors stand out on a white background", () => {
  for (const [name, def] of layers()) {
    for (const c of def.colors.light) assert.ok(contrast(c, "#ffffff") >= 2, `${name} ${c} ${contrast(c, "#ffffff").toFixed(2)}`);
  }
});

test("dark colors stand out on a near-black background", () => {
  for (const [name, def] of layers()) {
    for (const c of def.colors.dark) assert.ok(contrast(c, "#1e1e1e") >= 3, `${name} ${c} ${contrast(c, "#1e1e1e").toFixed(2)}`);
  }
});

test("ranges run from low to high", () => {
  for (const [name, def] of layers()) {
    const ranges = def.kind === "fall"
      ? [def.size, def.speed, def.sway.amp, def.sway.period, ...(def.spin ? [def.spin] : [])]
      : [def.size, def.wander.amp, def.wander.period, def.blink.period];
    for (const [lo, hi] of ranges) assert.ok(lo > 0 && lo <= hi, `${name} ${lo}..${hi}`);
  }
});

test("the amounts match the layout's Seasonal effect choices besides off", () => {
  const layout = JSON.parse(readFileSync(new URL("../layouts/seasons-lab.json", import.meta.url), "utf8"));
  const values = layout.options.effects.choices.map((c) => c.value);
  assert.deepEqual(values, ["off", ...Object.keys(AMOUNT)]);
  assert.ok(AMOUNT.light < AMOUNT.normal && AMOUNT.normal < AMOUNT.heavy);
});

test("the Seasonal effect starts off", () => {
  const layout = JSON.parse(readFileSync(new URL("../layouts/seasons-lab.json", import.meta.url), "utf8"));
  assert.equal(layout.options.effects.default, "off");
});
