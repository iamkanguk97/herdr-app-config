import { svg } from "gpui-kit";
import { settings } from "herdr";

export const icon = (name) => svg(`mods/todo/icons/${name}.svg`);

// The terminals' font has digits of one width, so times line up from row to row.
export function digits(el) {
  const family = settings().font_family;
  return typeof family === "string" && family !== "" ? el.font_family(family) : el;
}

// A theme color with its last two hex digits set: "24" is 14 %. A color that is no #rrggbb is left as it is.
export function faded(color, alpha) {
  return /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(color) ? `${color.slice(0, 7)}${alpha}` : color;
}
