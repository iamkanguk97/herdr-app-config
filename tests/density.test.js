import { test } from "node:test";
import assert from "node:assert/strict";
import { createField, markDrawn, arm, step, TICK } from "../mods/seasons/field.js";
import { EFFECTS } from "../mods/seasons/effects/index.js";

// Measured at Normal before particles stopped waiting in 60 px bands above and below the window:
// average particles in sight (center inside the window) and how many there were.
const BEFORE = {
  "1512x949": { spring: [21.78, 32], autumn: [12.01, 17], winter: [33.94, 43] },
  "2560x1600": { spring: [69.05, 91], autumn: [38.06, 48], winter: [106.14, 123] },
};

function inSight(def, s, t, area) {
  if (!s.armed || s.leaving !== undefined) return false;
  const fallen = Math.min(s.dist, t > s.startAt ? (s.v * (t - s.startAt)) / 1000 : 0);
  const cx = s.x + (def.drift ?? 0) * fallen + s.size / 2;
  const cy = s.y + fallen + s.size / 2;
  return cx >= 0 && cx <= area.w && cy >= 0 && cy <= area.h;
}

// Runs a field the way the view does (step every tick, then a render) and averages what is in sight.
function simulate(effect, area, epoch) {
  const field = createField(effect, area, 1, epoch);
  const T0 = 1_000_000;
  markDrawn(field);
  arm(field, T0);
  let sum = 0;
  let samples = 0;
  for (let now = T0 + TICK; now < T0 + 30 * 60_000; now += TICK) {
    const { armSoon } = step(field, now, area);
    markDrawn(field);
    if (armSoon) arm(field, now + 80);
    if (now - T0 < 60_000) continue;
    for (const dt of [0, 500, 1000]) {
      for (const { def, slots } of field.layers) sum += slots.filter((s) => inSight(def, s, now + dt, area)).length;
      samples++;
    }
  }
  return { inSight: sum / samples, slots: field.layers.reduce((n, l) => n + l.slots.length, 0) };
}

for (const [size, seasons] of Object.entries(BEFORE)) {
  const [w, h] = size.split("x").map(Number);
  for (const [season, [inSightBefore, slotsBefore]] of Object.entries(seasons)) {
    test(`${size} ${season}: as many particles in sight as before, from fewer particles`, () => {
      const runs = [1, 2, 3].map((epoch) => simulate(EFFECTS[season], { w, h }, epoch));
      const average = runs.reduce((n, r) => n + r.inSight, 0) / runs.length;
      assert.ok(Math.abs(average / inSightBefore - 1) <= 0.05, `in sight ${average.toFixed(2)} vs ${inSightBefore}`);
      assert.ok(runs[0].slots < slotsBefore, `slots ${runs[0].slots} vs ${slotsBefore}`);
    });
  }
}
