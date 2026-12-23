import { test } from "node:test";
import assert from "node:assert/strict";
import { SPACE_PALETTE, ANSI_SQUARES, spaceColors } from "../../mods/space-groups/colors.js";
import { list, READY } from "./fixtures.js";

const P = SPACE_PALETTE;

test("the palette is distinct #rrggbb colors", () => {
  assert.ok(P.length >= 8);
  assert.ok(P.every((c) => /^#[0-9a-f]{6}$/.test(c)));
  assert.equal(new Set(P).size, P.length);
});

test("every space without a color gets one, in Herdr's order, preferring colors not in use", () => {
  const out = spaceColors({ b: P[0] }, list("a", "b", "c"), READY);
  assert.equal(out.changed, true);
  assert.deepEqual(out.colors, { b: P[0], a: P[1], c: P[2] });
});

test("colors set by others, ansi names included, are kept and count as in use", () => {
  const out = spaceColors({ a: "ansi4", b: P[0] }, list("a", "b", "c"), READY);
  assert.deepEqual(out.colors, { a: "ansi4", b: P[0], c: P[1] });
});

test("once every palette color is used, the least used, earliest on a tie", () => {
  const ids = P.map((_, i) => `s${i}`);
  const full = Object.fromEntries(ids.map((id, i) => [id, P[i]]));
  full.extra = P[0];
  const out = spaceColors(full, list(...ids, "extra", "new"), READY);
  assert.equal(out.colors.new, P[1]);
});

test("entries of closed spaces are dropped", () => {
  const out = spaceColors({ a: P[0], gone: P[1] }, list("a"), READY);
  assert.deepEqual(out, { colors: { a: P[0] }, changed: true });
});

test("nothing is dropped while the list could be incomplete", () => {
  const colors = { a: P[0], gone: P[1] };
  assert.deepEqual(spaceColors(colors, [], READY), { colors, changed: false });
  const loading = [...READY, { name: "vps", layout: "loading" }];
  assert.deepEqual(spaceColors(colors, list("a"), loading), { colors, changed: false });
  const out = spaceColors(colors, list("a", "b"), loading);
  assert.deepEqual(out.colors, { a: P[0], gone: P[1], b: P[2] });
});

test("unchanged colors come back as the same object, so the key is written only on change", () => {
  const colors = { a: P[0] };
  const out = spaceColors(colors, list("a"), READY);
  assert.equal(out.colors, colors);
  assert.equal(out.changed, false);
});

test("a missing or broken shared value starts empty", () => {
  assert.deepEqual(spaceColors(undefined, list("a"), READY).colors, { a: P[0] });
  assert.deepEqual(spaceColors([1, 2], list("a"), READY).colors, { a: P[0] });
  assert.deepEqual(spaceColors({ a: 5 }, list("a"), READY).colors, { a: P[0] });
});

test("each stored ansi1..ansi6 has a fixed palette entry", () => {
  assert.deepEqual(ANSI_SQUARES, { ansi1: P[0], ansi2: P[3], ansi3: P[1], ansi4: P[5], ansi5: P[7], ansi6: P[4] });
});

test("a stored ansi name counts as using the palette entry it is drawn with", () => {
  const spaces = list("a", "b", "c", "d", "e", "f", "new");
  const stored = { a: "ansi1", b: "ansi2", c: "ansi3", d: "ansi4", e: "ansi5", f: "ansi6" };
  const out = spaceColors(stored, spaces, READY);
  assert.equal(out.changed, true);
  assert.ok(!Object.values(ANSI_SQUARES).includes(out.colors.new), `new got ${out.colors.new}, already drawn`);
  assert.equal(out.colors.new, P[2]);
  assert.equal(out.colors.a, "ansi1", "stored names are kept");
});
