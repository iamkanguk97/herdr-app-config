import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, checking, closeOverlay, props, run, setShared, shared, theme, window } from "herdr";
import { CARDS_KEY, cardFrom, add, remove, stateOf, taskOf, ageOf } from "./cards.js";

const WIDTH = 420;
const MOST = 4;
const TICK = 1000;
// Not the theme's "done": some themes make that blue.
const LOOK = {
  asks: { text: "도움을 주세요", color: "blocked", icon: "blocked" },
  finished: { text: "작업이 끝났습니다", color: "ansi2", icon: "done" },
};
const icon = (name) => `mods/agent-cards/icons/${name}.svg`;
const DOTS = { error: "blocked", warning: "working", success: "done" };
// A card renders once off to the side before it gets its place, so the move is animated.
const ENTER_AFTER = 30;
const ENTER = { duration: 200, easing: "ease-out" };
const ENTER_FROM = 12;

// Herdr opens one copy for each notification, with props().overlay. The copy in the layout draws the cards.
export default class AgentCards extends View {
  init(_props, cx) {
    this.shown = new Map();
    this.drawn = [];
    this.entered = new Set();
    this.ticker = null;
    this.hovered = null;
    this.ages = "";
    const note = props();
    if (checking() || !note?.overlay) return;
    const card = cardFrom(note, Date.now());
    if (!card) return;
    setShared(CARDS_KEY, add(saved(), card));
    // Closed here, Herdr's own notification is never drawn.
    closeOverlay(note.overlay);
  }

  render(cx) {
    const note = props();
    return note?.overlay ? drawNote(note) : this.drawCards(cx);
  }

  drawCards(cx) {
    const cards = saved();
    if (cards.length > 0 && !checking()) this.ticker ??= cx.timer.every(TICK, (cx) => this.tick(cx));
    const all = this.withStates(cards).filter(({ state }) => state in LOOK);
    const asks = all.filter(({ state }) => state === "asks");
    const list = [...asks, ...all.filter(({ state }) => state !== "asks")];
    this.ages = agesOf(cards);
    const shown = list.slice(0, MOST);
    this.drawn = shown.map(({ card }) => keyOf(card));
    const root = v_flex().id("agent-cards");
    if (list.length === 0) return root.w(0).h(0);
    const finished = shown.slice(asks.length);
    const more = list.length - shown.length;
    return root.w(WIDTH)
      .children(shown.slice(0, asks.length).map((item) => this.drawAsk(item, cx)))
      .children(finished.length > 0
        ? [v_flex().when(asks.length > 0, (el) => el.border_t(1).border_color(theme().border).pt(3))
          .children(finished.map((item) => this.drawFinish(item, cx)))]
        : [])
      .children(more > 0 ? [div().pl(39).py(6).text_size(12).text_color(theme().muted).child(`외 ${more}개`)] : []);
  }

  drawAsk({ card, agent }, cx) {
    const t = theme();
    const { text, color, icon: mark } = LOOK.asks;
    const task = taskOf(agent);
    return this.drawRow(card, cx).pt(11).pb(13).gap(12)
      .child(div().relative().flex_none().size(34).rounded(8).bg(t.raised)
        .child(h_flex().size_full().items_center().justify_center().child(drawProgram(agent.program, 20)))
        .child(svg(icon(mark)).absolute().right(-6).bottom(-6).size(16).text_color(t[color])))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_size(14).font_semibold().text_color(t.foreground).child(agent.space_name))
        .child(div().truncate().text_size(12).text_color(t.muted).child(task ? `${text} · ${task}` : text)))
      // No handler of its own: a click goes on to the row.
      .child(h_flex().flex_none().h(28).px(12).rounded(6).items_center().bg(t.solid).hover((s) => s.opacity(0.88))
        .text_size(12).font_semibold().text_color(t.solid_foreground).child("보러 가기"))
      .child(this.drawEnd(card));
  }

  drawFinish({ card, agent }, cx) {
    const t = theme();
    const { text, color, icon: mark } = LOOK.finished;
    return this.drawRow(card, cx).py(4).gap(9).text_size(12)
      .child(svg(icon(mark)).size(16).flex_none().text_color(t[color]))
      .child(h_flex().flex_1().min_w(0).gap(8)
        .child(div().min_w(0).truncate().font_medium().text_color(t.foreground).child(agent.space_name))
        .child(div().flex_none().text_color(t.muted).child(text)))
      .child(this.drawEnd(card));
  }

  drawRow(card, cx) {
    const key = keyOf(card);
    const entered = this.entered.has(key);
    if (!entered) {
      cx.timer.after(ENTER_AFTER, (cx) => {
        this.entered.add(key);
        cx.notify();
      });
    }
    return h_flex().id(`card:${key}`).relative().w_full().px(14).items_center().cursor_pointer()
      .hover((s) => s.bg(theme().hover))
      .left(entered ? 0 : ENTER_FROM).opacity(entered ? 1 : 0).transition("left", ENTER).transition("opacity", ENTER)
      .on_hover((on, cx) => {
        if (on) this.hovered = key;
        else if (this.hovered === key) this.hovered = null;
        cx.notify();
      })
      .on_click(() => {
        run("agent.focus", { terminal: card.terminal });
        drop(card);
      });
  }

  // As wide and high with the cross as with the time, so nothing moves under the pointer.
  drawEnd(card) {
    const t = theme();
    const key = keyOf(card);
    const end = h_flex().flex_none().w(40).h(22).items_center().justify_end();
    if (this.hovered !== key) return end.text_size(12).text_color(t.muted).child(ageOf(Date.now() - card.at));
    return end.child(h_flex().id(`close:${key}`).size(22).rounded(5).items_center().justify_center()
      .hover((s) => s.bg(t.selected))
      .on_click((_event, cx) => {
        cx.stop_propagation();
        drop(card);
      })
      .child(svg(icon("close")).size(14).text_color(t.foreground)));
  }

  withStates(cards) {
    const byAddress = new Map(agents().map((a) => [a.address, a]));
    const active = isActive();
    const now = Date.now();
    return cards.map((card) => {
      const agent = byAddress.get(card.terminal);
      return { card, agent, state: stateOf(card, agent, { active, shown: this.shown.get(keyOf(card)) ?? 0, now }) };
    });
  }

  tick(cx) {
    const cards = saved();
    if (isActive()) for (const key of this.drawn) this.shown.set(key, (this.shown.get(key) ?? 0) + TICK);
    const left = this.withStates(cards).filter(({ state }) => state !== "over").map(({ card }) => card);
    if (left.length < cards.length) setShared(CARDS_KEY, left);
    if (left.length > 0) {
      if (agesOf(left) !== this.ages) cx.notify();
      return;
    }
    this.ticker.cancel();
    this.ticker = null;
    this.shown.clear();
    this.entered.clear();
    this.hovered = null;
  }
}

const keyOf = ({ terminal, at }) => `${terminal}@${at}`;
const agesOf = (cards) => cards.map(({ at }) => ageOf(Date.now() - at)).join();
const isActive = () => window()?.active !== false;
const saved = () => shared(CARDS_KEY) ?? [];
const drop = (card) => setShared(CARDS_KEY, remove(saved(), card));

function drawProgram(program, size) {
  if (!program?.icon) return svg("icons/agent.svg").size(size).text_color(theme().muted);
  return program.tint ? svg(program.icon).size(size).text_color(theme().foreground) : image(program.icon).size(size);
}

function drawNote(note) {
  const t = theme();
  const line = (text) => (note.fitHeight ? div().child(text) : div().truncate().child(text.split("\n", 1)[0]));
  const words = v_flex().flex_1().min_w(0)
    .child(line(note.title ?? "").text_size(13).font_semibold().text_color(t.foreground));
  if (note.body) words.child(line(note.body).text_size(12).text_color(t.muted));
  const box = h_flex().id("note").px(18).gap(12).items_center().bg(t.popover).cursor_pointer()
    .hover((s) => s.bg(t.hover))
    .on_click(() => {
      if (note.action?.name) run(note.action.name, note.action.args ?? {});
      closeOverlay(note.overlay);
    })
    .child(note.icon ? image(note.icon).size(18).flex_none() : div().size(8).rounded(4).flex_none().bg(t[DOTS[note.level] ?? "accent"]))
    .child(words);
  return note.fitHeight ? box.w_full().min_h(70).py(12) : box.size_full();
}
