import { View, div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, settings, window, layout, props, home, exec, readTextFile, run, checking } from "herdr";
import { CLAUDE, newest, readLimits, merge } from "./claude.js";
import {
  present, isRail, showsLeft, blockHeight, pxOf, HEADER_H, NAME_H, ROW_H, MESSAGE_H, BOTTOM, AGENT_GAP, RAIL_PAD, RAIL_GAP,
} from "./view.js";

const EVERY = 30_000;
const OLD_OPACITY = 0.5;
// Puts the content 16 px from the edge, with the hovered row's background 6 px around it.
const SIDE = 10;
const INSET = 6;
const DOT = 6;
const DOT_RING = 2;

const SHARE_COLORS = { calm: "foreground", high: "working", critical: "blocked" };
const BAR_COLORS = { calm: "muted", high: "working", critical: "blocked" };

// Mods cannot ask for a file's time, and the values carry none.
const LIST = 'ls -t "$1"/claude-*.json 2>/dev/null | head -n 5 | { cat; ls "$2"/usage-*.json 2>/dev/null; } | while IFS= read -r f; do echo "$(date -r "$f" +%s) $f"; done';

const claude = (limits, problem = null) => ({ ...CLAUDE, limits, problem });

// What cannot be read says nothing new, so the last values stand in for it and grow old.
async function readClaude(last) {
  try {
    const cache = `${home()}/.cache`;
    const { code, stdout } = await exec("sh", ["-c", LIST, "sh", `${cache}/herdr-app-config`, `${cache}/ccstatusline`]);
    if (code !== 0) throw new Error(`the listing ended with ${code}`);
    const read = await Promise.all(newest(stdout).map(async (file) => readLimits(file, (await readTextFile(file.path)) ?? "")));
    if (!read.includes(null)) return claude(merge(read.flat()));
    const known = merge([...read.filter(Boolean).flat(), ...last.limits]);
    if (known.length > 0) return claude(known);
  } catch {
    // The same as a file that cannot be read.
  }
  return last.limits.length > 0 ? last : claude([], "unreadable");
}

export default class Usage extends View {
  init(_props, cx) {
    this.claude = claude([], "loading");
    this.width = null;
    this.drawn = null;
    this.reading = false;
    this.missed = false;
    this.soon = null;
    this.asked = null;
    if (checking()) return;
    this.read(cx);
    cx.timer.every(EVERY, (cx) => {
      if (window()?.visible === false) this.missed = true;
      else this.read(cx);
    });
  }

  view() {
    return present([this.claude], Date.now());
  }

  read(cx) {
    if (this.reading) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      this.claude = await readClaude(this.claude);
      this.reading = false;
      if (JSON.stringify(this.view()) !== this.drawn) cx.notify();
    });
  }

  // Reads and commands run here, after render, never inside it.
  settleSoon(cx) {
    this.soon ??= cx.timer.after(0, (cx) => {
      this.soon = null;
      if (this.missed && window()?.visible !== false) {
        this.missed = false;
        this.read(cx);
      }
      this.keepHeight();
    });
  }

  // Only the copy whose layout names its block sets the height: two copies of different widths would
  // change it in turns without end.
  keepHeight() {
    const id = props()?.block;
    if (id === undefined || this.width === null || this.claude.problem === "loading") return;
    const now = pxOf(layout(), id);
    const px = blockHeight(this.view(), isRail(this.width, settings().zoom));
    if (now === null || now === px) {
      this.asked = null;
      return;
    }
    const ask = `${now} to ${px}`;
    if (this.asked === ask) return;
    this.asked = ask;
    run("layout.resize", { id, px });
  }

  render(cx) {
    const t = theme();
    const view = this.view();
    this.drawn = JSON.stringify(view);
    // Reading `visible` here has Herdr render again when the window is back.
    window()?.visible;
    if (!checking()) this.settleSoon(cx);
    const { zoom } = settings();
    return v_flex().id("usage").size_full().overflow_hidden().bg(t.chrome)
      .on_size_change((size, cx) => {
        if (size.width === this.width) return;
        this.width = size.width;
        cx.notify();
      })
      .when(view.agents.length > 0, (el) => el
        .children(isRail(this.width, zoom) ? [rail(t, view)] : [header(t, view), list(t, view, showsLeft(this.width, zoom))]));
  }
}

function header(t, view) {
  return h_flex().h(HEADER_H).flex_none().px(SIDE + INSET).items_center().justify_between()
    .child(div().text_size(12).text_color(t.dim).child("Usage"))
    .when(view.stamp !== null, (el) => el.child(div().text_size(11).text_color(view.stale ? t.working : t.muted).child(view.stamp)));
}

function list(t, view, withLeft) {
  return v_flex().px(SIDE).pb(BOTTOM).gap(AGENT_GAP).children(view.agents.map((agent) => v_flex()
    .child(nameLine(t, agent))
    .children(agent.rows.map((row) => limitRow(t, agent, row, withLeft)))
    .when(agent.message !== null, (el) => el.child(div().h(MESSAGE_H).px(INSET).pt(4).text_size(12).line_height("17px").text_color(t.muted)
      .child(agent.message)))));
}

function nameLine(t, agent) {
  return h_flex().h(NAME_H).flex_none().px(INSET).gap(8).items_center()
    .child(image(agent.icon).size(14).flex_none())
    .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).child(agent.name))
    .when(agent.status !== null, (el) => el.child(div().flex_none().text_size(12).text_color(t.blocked).child(agent.status)));
}

function limitRow(t, agent, row, withLeft) {
  return h_flex().id(`limit:${agent.id}:${row.label}`).h(ROW_H).flex_none().px(INSET).gap(8).items_center().rounded(4).text_size(12)
    .hover((s) => s.bg(t.hover))
    .when(row.stale, (el) => el.opacity(OLD_OPACITY))
    .when(row.hover !== null, (el) => el.tooltip(row.hover))
    .child(div().w(34).flex_none().text_color(t.muted).child(row.label))
    .child(div().relative().flex_1().min_w(0).h(4).rounded(2).bg(t.input)
      .child(div().w(`${Math.round(row.fill * 100)}%`).h(4).rounded(2).bg(t[BAR_COLORS[row.level] ?? "muted"]))
      .when(row.tick !== null, (el) => el.child(div().absolute().top(-3).left(`${Math.round(row.tick * 100)}%`).w(1).h(10).bg(t.foreground))))
    .child(div().w(32).flex_none().text_right().text_color(shareColor(t, row)).child(row.pct))
    .when(withLeft, (el) => el.child(div().w(48).flex_none().text_right()
      .text_color(row.level === "critical" ? t.foreground : t.muted).child(row.left)));
}

function rail(t, view) {
  return v_flex().py(RAIL_PAD).gap(RAIL_GAP).items_center().children(view.agents.map((agent) => {
    const { pct, label, stale, dot, hover } = agent.rail;
    return v_flex().id(`rail:${agent.id}`).items_center().gap(3).text_size(11).line_height("13px")
      .tooltip(hover)
      .child(div().relative().size(20).child(image(agent.icon).size(20))
        .when(dot, (el) => el.child(div().id(`dot:${agent.id}`).absolute().top(-1 - DOT_RING).right(-4 - DOT_RING)
          .size(DOT + 2 * DOT_RING).rounded_full().border(DOT_RING).border_color(t.chrome).bg(t.blocked))))
      .child(div().text_color(shareColor(t, agent.rail)).when(stale, (el) => el.opacity(OLD_OPACITY)).child(pct))
      .when(label !== null, (el) => el.child(div().text_color(t.muted).child(label)));
  }));
}

function shareColor(t, { level }) {
  return t[SHARE_COLORS[level] ?? "muted"];
}
