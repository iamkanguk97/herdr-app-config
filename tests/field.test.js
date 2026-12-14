import { test } from "node:test";
import assert from "node:assert/strict";
import {
  rng, countFor, createField, markDrawn, arm, step, particles, TICK, FADE,
} from "../mods/seasons/field.js";

const FALL = {
  kind: "fall", shape: "dot", perMegapixel: 100, size: [2, 4], speed: [40, 80], drift: 0,
  opacity: { dark: 0.5, light: 0.7 }, sway: { amp: [5, 10], period: [2000, 4000] }, spin: null,
  colors: { dark: ["#ffffff"], light: ["#336699", "#224466"] },
};
const FLOAT = {
  kind: "float", shape: "glow", perMegapixel: 20, size: [14, 20],
  opacity: { dark: 1, light: 0.9 }, wander: { amp: [20, 40], period: [6000, 9000] },
  blink: { low: 0.1, period: [2000, 4000] },
  colors: { dark: ["#eeff88"], light: ["#aa8800"] },
};
const AREA = { w: 1000, h: 1000 };
const T0 = 1_000_000;

const fall = (field) => particles(field, true).filter((p) => p.shape === "dot");
const every = (field) => particles(field, true);
// A replacement for one that left the window, placed above it and not started yet.
const waiting = (p) => p.y < 0 && p.to === null;
const ids = (list) => list.map((p) => p.id);
const armed = (layers) => {
  const field = createField({ layers }, AREA, 1, 1);
  markDrawn(field);
  arm(field, T0);
  return field;
};

test("rng repeats for a seed, differs between seeds and stays in [0, 1)", () => {
  const a = rng(42), b = rng(42), c = rng(43);
  const xs = Array.from({ length: 200 }, () => a());
  assert.deepEqual(Array.from({ length: 200 }, () => b()), xs);
  assert.notDeepEqual(Array.from({ length: 200 }, () => c()), xs);
  assert.ok(xs.every((x) => x >= 0 && x < 1));
});

test("countFor scales with area and amount", () => {
  assert.equal(countFor(FALL, AREA, 1), 100);
  assert.equal(countFor(FALL, AREA, 0.5), 50);
  assert.equal(countFor(FALL, { w: 2000, h: 1000 }, 1), 200);
  assert.equal(countFor(FALL, AREA, 0), 0);
});

test("countFor widens the area for sideways drift", () => {
  const drifting = { ...FALL, drift: 0.5 };
  const span = 0.5 * AREA.h;
  assert.equal(countFor(drifting, AREA, 1), Math.round((100 * (AREA.w + span) * AREA.h) / 1e6));
});

test("the same inputs give the same particles", () => {
  const a = createField({ layers: [FALL, FLOAT] }, AREA, 1, 3);
  const b = createField({ layers: [FALL, FLOAT] }, AREA, 1, 3);
  assert.equal(particles(a, true).length, 120);
  assert.deepEqual(particles(a, true), particles(b, true));
});

test("a new epoch gives new element ids", () => {
  const a = createField({ layers: [FALL] }, AREA, 1, 1);
  const b = createField({ layers: [FALL] }, AREA, 1, 2);
  const seen = new Set(ids(particles(a, true)));
  assert.equal(seen.size, 100);
  assert.ok(ids(particles(b, true)).every((id) => !seen.has(id)));
});

test("a new field is spread over the window and just above it, hidden and not moving yet", () => {
  const list = particles(createField({ layers: [FALL, FLOAT] }, AREA, 1, 1), true);
  assert.equal(list.length, 120);
  for (const p of list) {
    assert.ok(p.x >= 0 && p.x <= AREA.w, `x ${p.x}`);
    const top = p.shape === "dot" ? -(80 * 1.5 * TICK) / 1000 : 0;
    assert.ok(p.y >= top && p.y <= AREA.h, `y ${p.y}`);
    assert.equal(p.shown, false);
    if (p.shape === "dot") assert.equal(p.to, null);
  }
});

test("a new field keeps the top of the window filled until the first replacements arrive", () => {
  const at = T0 + 2000;
  let top = 0;
  let middle = 0;
  for (let epoch = 1; epoch <= 6; epoch++) {
    const field = createField({ layers: [FALL] }, AREA, 1, epoch);
    markDrawn(field);
    arm(field, T0);
    for (const p of fall(field)) {
      const y = p.y + ((p.to.y - p.y) * (at - T0 - p.delay)) / p.duration;
      if (y >= 0 && y < 100) top++;
      if (y >= 500 && y < 600) middle++;
    }
  }
  assert.ok(top >= 0.6 * middle, `top ${top}, middle ${middle}`);
});

test("arm shows particles on screen and starts them at once, each at its own speed", () => {
  const field = armed([FALL, FLOAT]);
  assert.ok(particles(field, true).every((p) => p.shown));
  assert.equal(fall(field).length, 100);
  for (const p of fall(field)) {
    assert.ok(p.to.y > 2 * AREA.h, `to.y ${p.to.y}`);
    assert.equal(p.to.x, p.x);
    const speed = ((p.to.y - p.y) / p.duration) * 1000;
    assert.ok(speed >= 40 - 1e-9 && speed <= 80 + 1e-9, `speed ${speed}`);
    assert.equal(p.delay, 0);
  }
});

test("a particle starts only after it has been drawn at its start", () => {
  const field = createField({ layers: [FALL, FLOAT] }, AREA, 1, 1);
  assert.equal(arm(field, T0), 0);
  assert.ok(particles(field, true).every((p) => !p.shown && !p.to));
  markDrawn(field);
  assert.equal(arm(field, T0), 120);
  assert.ok(particles(field, true).every((p) => p.shown));
});

test("a step right after a new field does not start particles that were never drawn", () => {
  const field = createField({ layers: [FALL] }, AREA, 1, 1);
  step(field, T0, AREA);
  assert.equal(fall(field).length, 100);
  assert.ok(fall(field).every((p) => !p.shown && p.to === null));
  markDrawn(field);
  step(field, T0 + 50, AREA);
  assert.ok(fall(field).every((p) => p.shown && p.to !== null));
});

test("particles a step adds wait to be drawn before they start", () => {
  const field = armed([FALL]);
  field.amount = 2;
  step(field, T0 + 100, AREA);
  arm(field, T0 + 180);
  assert.equal(fall(field).filter((p) => p.to === null).length, 100);
  markDrawn(field);
  assert.equal(arm(field, T0 + 200), 100);
});

test("drift moves particles sideways as they fall", () => {
  const field = armed([{ ...FALL, drift: 0.5 }]);
  assert.ok(fall(field).length > 100);
  for (const p of fall(field)) assert.ok(Math.abs(p.to.x - p.x - 0.5 * (p.to.y - p.y)) < 1e-6);
});

test("a step while particles are still on screen changes nothing", () => {
  const field = armed([FALL, FLOAT]);
  const before = particles(field, true);
  assert.equal(before.length, 120);
  const result = step(field, T0 + 100, AREA);
  assert.equal(result.changed, false);
  assert.deepEqual(particles(field, true), before);
});

test("particles that left the window start again above it after spread-out delays", () => {
  const field = armed([FALL]);
  const old = new Set(ids(fall(field)));
  const later = T0 + 120_000;
  assert.equal(step(field, later, AREA).changed, true);
  const placed = fall(field);
  assert.equal(placed.length, 100);
  for (const p of placed) {
    assert.ok(!old.has(p.id));
    assert.ok(p.y < 0, `y ${p.y}`);
    assert.equal(p.to, null);
    assert.equal(p.shown, false);
    assert.ok(p.delay >= 0 && p.delay < TICK, `delay ${p.delay}`);
  }
  assert.ok(new Set(placed.map((p) => p.delay)).size > 10);
  markDrawn(field);
  step(field, later + TICK, AREA);
  assert.ok(fall(field).every((p) => p.to !== null && p.shown));
});

const ONE = { ...FALL, perMegapixel: 1 };
const TURNING = { ...ONE, shape: "petal", spin: [5000, 9000] };
// When an armed particle that started at T0 has fallen `by` pixels.
const after = (p, by) => T0 + p.delay + (by / (p.to.y - p.y)) * p.duration;

test("a particle is replaced as soon as it is out of sight below", () => {
  const field = armed([ONE]);
  const [p] = every(field);
  step(field, after(p, AREA.h - 1 - p.y), AREA);
  assert.deepEqual(ids(every(field)), [p.id]);
  step(field, after(p, AREA.h + 1 - p.y), AREA);
  assert.ok(!ids(every(field)).includes(p.id));
});

test("a turning shape is kept until its corners are out of sight", () => {
  const field = armed([TURNING]);
  const [p] = every(field);
  step(field, after(p, AREA.h + p.size / 4 - 1 - p.y), AREA);
  assert.deepEqual(ids(every(field)), [p.id]);
  step(field, after(p, AREA.h + p.size / 4 + 1 - p.y), AREA);
  assert.ok(!ids(every(field)).includes(p.id));
});

test("a drifting particle is replaced once it and its sway are out of sight to the right", () => {
  const field = armed([{ ...FALL, drift: 2 }]);
  const toRight = (p, px) => (AREA.w + Math.abs(p.sway.from) + px - p.x) / 2;
  const p = fall(field).find((q) => q.x > 0 && toRight(q, 1) < AREA.h - q.y - 100);
  step(field, after(p, toRight(p, -1)), AREA);
  assert.ok(ids(fall(field)).includes(p.id));
  step(field, after(p, toRight(p, 1)), AREA);
  assert.ok(!ids(fall(field)).includes(p.id));
});

test("a particle placed above the window waits just out of sight", () => {
  const field = armed([ONE, TURNING]);
  step(field, T0 + 120_000, AREA);
  assert.equal(every(field).length, 2);
  for (const p of every(field)) {
    const bottom = p.y + p.size * (p.spin ? 1.25 : 1);
    assert.ok(bottom <= 0 && bottom > -1, `bottom ${bottom}`);
  }
});

test("a wider window gets new particles in the added strip that move at once", () => {
  const field = armed([FALL]);
  const before = fall(field);
  const result = step(field, T0 + 100, { w: 1500, h: 1000 });
  assert.equal(result.changed, true);
  assert.equal(result.armSoon, true);
  const after = fall(field);
  assert.equal(after.length, 150);
  assert.deepEqual(after.filter((p) => before.some((b) => b.id === p.id)), before);
  const added = after.filter((p) => !before.some((b) => b.id === p.id));
  assert.equal(added.length, 50);
  for (const p of added) {
    assert.ok(p.x >= 1000 && p.x <= 1500, `x ${p.x}`);
    assert.ok(p.y >= 0 && p.y <= 1000, `y ${p.y}`);
    assert.equal(p.delay, 0);
  }
});

test("a narrower window fades out the extra particles still in it, then drops them", () => {
  const field = armed([FALL]);
  const targets = new Map(fall(field).map((p) => [p.id, p.to]));
  step(field, T0 + 100, { w: 500, h: 1000 });
  const fading = fall(field).filter((p) => !p.shown && p.to);
  assert.ok(fading.length > 10, `fading ${fading.length}`);
  for (const p of fading) {
    assert.ok(p.x <= 500 + Math.abs(p.sway.from), `x ${p.x}`);
    assert.deepEqual(p.to, targets.get(p.id));
  }
  markDrawn(field);
  step(field, T0 + 100 + FADE, { w: 500, h: 1000 });
  assert.equal(fall(field).length, 50);
  assert.ok(fall(field).every((p) => p.shown || waiting(p)));
});

test("a lower amount keeps the remaining particles where they are", () => {
  const field = armed([FALL]);
  const before = new Map(fall(field).map((p) => [p.id, p]));
  field.amount = 0.5;
  assert.equal(step(field, T0 + 100, AREA).changed, true);
  const fading = fall(field);
  assert.equal(fading.length, 100);
  assert.equal(fading.filter((p) => !p.shown).length, 50);
  for (const p of fading) assert.deepEqual({ ...p, shown: true }, before.get(p.id));
  step(field, T0 + 100 + FADE, AREA);
  const kept = fall(field);
  assert.equal(kept.length, 50);
  for (const p of kept) {
    if (before.has(p.id)) assert.deepEqual(p, before.get(p.id));
    else assert.ok(waiting(p));
  }
  assert.ok(kept.filter((p) => before.has(p.id)).length >= 45);
});

test("a higher amount adds particles across the window that move at once", () => {
  const field = armed([FALL]);
  const before = fall(field);
  field.amount = 2;
  assert.equal(step(field, T0 + 100, AREA).armSoon, true);
  const after = fall(field);
  assert.equal(after.length, 200);
  assert.deepEqual(after.filter((p) => before.some((b) => b.id === p.id)), before);
  markDrawn(field);
  arm(field, T0 + 180);
  const added = fall(field).filter((p) => !before.some((b) => b.id === p.id));
  assert.equal(added.length, 100);
  for (const p of added) {
    assert.ok(p.x >= 0 && p.x <= AREA.w && p.y >= 0 && p.y <= AREA.h);
    assert.ok(p.shown && p.to !== null);
    assert.equal(p.delay, 0);
  }
});

test("a taller window does not move the targets of falling particles", () => {
  const field = armed([FALL]);
  const before = new Map(fall(field).map((p) => [p.id, p.to]));
  assert.equal(before.size, 100);
  step(field, T0 + 100, { w: 1000, h: 1400 });
  for (const p of fall(field)) if (before.has(p.id)) assert.deepEqual(p.to, before.get(p.id));
});

test("floating particles wander and blink in place and are never replaced", () => {
  const field = armed([FLOAT]);
  const before = particles(field, true);
  assert.equal(before.length, 20);
  for (const p of before) {
    assert.ok(p.x >= 0 && p.x <= AREA.w && p.y >= 0 && p.y <= AREA.h);
    assert.ok(p.wander.x.period >= 6000 && p.wander.y.period <= 9000);
    assert.equal(Math.max(p.blink.from, p.blink.to), 1);
    assert.ok(Math.abs(Math.min(p.blink.from, p.blink.to) - 0.1) < 1e-9);
    assert.equal(p.to, undefined);
  }
  step(field, T0 + 3_600_000, AREA);
  assert.deepEqual(particles(field, true), before);
});

test("fewer floating particles fade out before they go", () => {
  const field = armed([FLOAT]);
  field.amount = 0.5;
  step(field, T0 + 100, AREA);
  assert.equal(particles(field, true).length, 20);
  assert.equal(particles(field, true).filter((p) => !p.shown).length, 10);
  step(field, T0 + 100 + FADE, AREA);
  assert.equal(particles(field, true).length, 10);
});

test("colors and opacity follow the mode", () => {
  const field = createField({ layers: [FALL] }, AREA, 1, 1);
  assert.ok(particles(field, true).every((p) => p.color === "#ffffff" && p.opacity === 0.5));
  const light = particles(field, false);
  assert.ok(light.every((p) => FALL.colors.light.includes(p.color) && p.opacity === 0.7));
  assert.equal(new Set(light.map((p) => p.color)).size, 2);
});
