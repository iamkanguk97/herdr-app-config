// No herdr import: tests run this file under plain Node.
// shared("space.colors") is read by other mods too, so values they wrote (ansi names) are kept.

import { listed } from "./git.js";

export const SPACE_PALETTE = [
  "#d9534f", "#e07b39", "#c9a227", "#5fa548", "#2e9e8f", "#3a8fd1",
  "#5b6ee1", "#8e5bd6", "#c44fa0", "#a7704a", "#4a9fb5", "#7d8b99",
];

// Each stored ansi1..ansi6 (written by other mods) has a fixed entry of this palette.
const [RED, ORANGE, , GREEN, TEAL, BLUE, , VIOLET] = SPACE_PALETTE;
export const ANSI_SQUARES = { ansi1: RED, ansi2: GREEN, ansi3: ORANGE, ansi4: BLUE, ansi5: VIOLET, ansi6: TEAL };

export function spaceColors(colors, spaces, machines) {
  const given = colors && typeof colors === "object" && !Array.isArray(colors) ? colors : {};
  const complete = listed(spaces, machines);
  const live = new Set(spaces.map((s) => s.id));
  const out = {};
  for (const [id, color] of Object.entries(given)) {
    if (typeof color === "string" && (!complete || live.has(id))) out[id] = color;
  }
  const uses = (c) => Object.values(out).filter((x) => (ANSI_SQUARES[x] ?? x) === c).length;
  for (const s of spaces) {
    if (Object.hasOwn(out, s.id)) continue;
    const counts = SPACE_PALETTE.map(uses);
    out[s.id] = SPACE_PALETTE[counts.indexOf(Math.min(...counts))];
  }
  const same = Object.keys(out).length === Object.keys(given).length && Object.entries(out).every(([id, c]) => given[id] === c);
  return same ? { colors: given, changed: false } : { colors: out, changed: true };
}
