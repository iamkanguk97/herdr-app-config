import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SEASONS } from "../mods/seasons/season.js";
import { themeName } from "../mods/seasons/theme.js";
import { contrast, hue } from "./color.js";

const HEX = /^#[0-9a-f]{6}$/i;
const MODES = ["light", "dark"];
// Programs paint these slots as a background, so they sit close to it.
const BACKGROUND_SLOTS = { light: [7, 15], dark: [0] };

const load = (name) => JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8"));

for (const season of SEASONS) {
  for (const mode of MODES) {
    const name = themeName(season, mode);

    test(`${name}: every color is #rrggbb`, () => {
      const t = load(name);
      for (const key of ["background", "foreground", "selection", "cursor"]) assert.match(t[key], HEX, key);
      assert.equal(t.ansi.length, 16);
      t.ansi.forEach((c, i) => assert.match(c, HEX, `ansi${i}`));
      for (const [key, c] of Object.entries(t.colors ?? {})) assert.match(c, HEX, key);
    });

    test(`${name}: background is ${mode}`, () => {
      const { background } = load(name);
      const isDark = contrast(background, "#ffffff") > contrast(background, "#000000");
      assert.equal(isDark ? "dark" : "light", mode);
    });

    test(`${name}: text reads at 4.5:1 on the background and on a selection`, () => {
      const t = load(name);
      assert.ok(contrast(t.foreground, t.background) >= 4.5, "foreground on background");
      assert.ok(contrast(t.foreground, t.selection) >= 4.5, "foreground on selection");
    });

    test(`${name}: ansi colors, cursor and accent stand out at 3:1`, () => {
      const t = load(name);
      t.ansi.forEach((c, i) => {
        if (BACKGROUND_SLOTS[mode].includes(i)) return;
        const ratio = contrast(c, t.background);
        assert.ok(ratio >= 3, `ansi${i} ${c} is ${ratio.toFixed(2)}:1`);
      });
      assert.ok(contrast(t.cursor, t.background) >= 3, "cursor");
      assert.ok(contrast(t.colors.accent, t.background) >= 3, "accent");
    });

    test(`${name}: accent_foreground reads at 4.5:1 on the accent`, () => {
      const { colors } = load(name);
      assert.ok(contrast(colors.accent_foreground, colors.accent) >= 4.5);
    });
  }
}

test("spring accents are pink", () => {
  for (const mode of MODES) {
    const h = hue(load(themeName("spring", mode)).colors.accent);
    assert.ok(h >= 315 && h <= 350, `${mode} accent hue ${h.toFixed(0)}`);
  }
});
