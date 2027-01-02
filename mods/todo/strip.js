import { div } from "gpui-kit";
import { digits, faded } from "./look.js";

const THIN = 6;
const THICK = 10;
const LABEL_W = 24;

const share = (minute, { from, to }) => Math.max(0, Math.min(100, ((minute - from) / (to - from)) * 100));
const percent = (value) => `${Math.round(value * 100) / 100}%`;
export const leftOf = (minute, range) => percent(share(minute, range));

export function track(t, top) {
  return div().absolute().left(0).right(0).top(top).h(THIN).rounded(THIN / 2).bg(t.raised);
}

// `top` is the thin bar's; a thick one is centered on it.
export function bar(range, { from, to }, top, color, thick = false) {
  const height = thick ? THICK : THIN;
  return div().absolute().left(leftOf(from, range)).w(percent(share(to, range) - share(from, range)))
    .top(top - (height - THIN) / 2).h(height).rounded(3).bg(color);
}

// The first and the last label stay inside the strip; the others are centered on their minute.
export function labels(t, range, ticks, top) {
  return ticks.map((minute) => {
    const label = digits(div()).absolute().top(top).text_size(11).text_color(t.muted).child(String(minute / 60));
    if (minute === range.from) return label.left(0);
    if (minute === range.to) return label.right(0);
    return label.left(leftOf(minute, range)).w(LABEL_W).ml(-LABEL_W / 2).text_center();
  });
}

export function dayStrip(t, strip) {
  const colors = { late: t.blocked, now: t.accent, later: faded(t.foreground, "6b"), overlap: t.blocked };
  return div().id("strip").relative().h(34).mx(14).mt(8).mb(6).flex_none()
    .child(track(t, 4))
    .children(strip.blocks.map((block) => bar(strip, block, 4, colors[block.kind], block.kind === "overlap")))
    .child(div().absolute().left(leftOf(strip.now, strip)).top(0).w(2).h(14).ml(-1).rounded(1).bg(t.foreground))
    .children(labels(t, strip, strip.ticks, 18));
}
