import { test } from "node:test";
import assert from "node:assert/strict";
import { mount } from "./fake/seasons.js";
import { reset } from "./fake/herdr.js";
import { EFFECTS } from "../mods/seasons/effects/index.js";

const SEASONS = Object.keys(EFFECTS);

async function drawn(season) {
  reset({ season, effects: "normal" });
  const view = mount();
  await view.advance(500);
  return view.particles();
}

const all = (el) => [el, ...el.kids.flatMap(all)];
const motions = (el) =>
  all(el).flatMap((e) => e.calls.filter(([name]) => ["transition", "loop", "spin"].includes(name)))
    .map(([name, what]) => (name === "spin" ? "spin" : `${name}:${what}`))
    .sort();
const opacity = (el) => all(el).reduce((o, e) => o * (e.calls.findLast(([name]) => name === "opacity")?.[1] ?? 1), 1);

for (const season of SEASONS) {
  test(`${season}: each particle is drawn with two elements`, async () => {
    const list = await drawn(season);
    assert.ok(list.length > 0);
    for (const p of list) assert.equal(all(p).length, 2);
  });

  test(`${season}: every moving element is named`, async () => {
    for (const p of await drawn(season)) {
      for (const e of all(p)) {
        if (motions({ calls: e.calls, kids: [] }).length) assert.ok(e.calls.some(([name]) => name === "id"));
      }
    }
  });

  test(`${season}: a shown particle has its layer's opacity`, async () => {
    const layers = EFFECTS[season].layers;
    const allowed = [0, ...layers.map((l) => (l.kind === "float" ? 1 : l.opacity.dark))];
    const seen = new Set((await drawn(season)).map(opacity));
    assert.ok([...seen].some((o) => o > 0));
    for (const o of seen) assert.ok(allowed.some((a) => Math.abs(a - o) < 1e-9), `opacity ${o}`);
  });
}

test("falling and floating particles keep all their motion", async () => {
  const fall = ["loop:left", "transition:left", "transition:opacity", "transition:top"];
  for (const p of await drawn("winter")) {
    const m = motions(p);
    assert.deepEqual(m.filter((x) => x !== "spin"), fall);
  }
  assert.ok((await drawn("winter")).some((p) => motions(p).includes("spin")));
  for (const p of await drawn("summer")) {
    assert.deepEqual(motions(p), ["loop:left", "loop:opacity", "loop:top", "transition:opacity"]);
  }
});
