// Loads mods/agent-cards/main.js against the fakes. Its two copies, the notification and the block of cards, share `host`.
import { registerHooks } from "node:module";
import { host } from "./herdr.js";

const FAKES = { "gpui-kit": "./gpui-kit.js", "gpui-base": "./gpui-base.js", herdr: "./herdr.js" };
registerHooks({
  resolve(specifier, context, next) {
    if (specifier in FAKES) return { url: new URL(FAKES[specifier], import.meta.url).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const { default: AgentCards } = await import("../../mods/agent-cards/main.js");

const all = (el) => (el && typeof el === "object" ? [el, ...el.kids.flatMap(all)] : []);
export const texts = (el) => all(el).flatMap((e) => e.kids.filter((k) => typeof k === "string"));
export const arg = (el, name) => el.calls.find(([call]) => call === name)?.[1];
const byId = (el, id) => all(el).filter((e) => String(arg(e, "id") ?? "").startsWith(id));

export function notification(props) {
  host.props = { overlay: "o9", ...props };
  const view = new AgentCards();
  view.init({}, { timer: {}, spawn: () => {} });
  const closed = host.closed.includes("o9");
  const tree = closed ? null : view.render({});
  host.props = undefined;
  return { closed, tree, click: () => arg(tree, "on_click")({}, {}) };
}

export function board(clock) {
  host.props = undefined;
  let timers = [];
  let dirty = false;
  let redraws = 0;
  const add = (ms, fn, repeat) => {
    const t = { ms, fn, repeat, at: clock.now + ms, cancel: () => (timers = timers.filter((x) => x !== t)) };
    timers.push(t);
    return t;
  };
  const cx = {
    timer: { every: (ms, fn) => add(ms, fn, true), after: (ms, fn) => add(ms, fn, false) },
    spawn: (fn) => fn(cx),
    notify: () => (dirty = true),
    stop_propagation: () => {},
  };
  const view = new AgentCards();
  view.init({}, cx);
  let tree = null;
  const render = () => {
    do {
      dirty = false;
      redraws += 1;
      tree = view.render(cx);
    } while (dirty);
  };
  host.changed = () => (dirty = true);
  render();
  return {
    render,
    advance(ms) {
      if (dirty) render();
      const end = clock.now + ms;
      for (;;) {
        const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        clock.now = next.at;
        if (next.repeat) next.at += next.ms;
        else next.cancel();
        next.fn(cx);
        if (dirty) render();
      }
      clock.now = end;
      if (dirty) render();
    },
    timers: () => timers.length,
    cards: () => byId(tree, "card:").map(texts),
    statusColors: () => byId(tree, "card:").map((el) => all(el).find((e) => /icons\/(blocked|done)\.svg$/.test(e.src)))
      .map((mark) => arg(mark, "text_color")),
    pictures: () => all(tree).map((e) => e.src).filter(Boolean),
    redraws: () => redraws,
    texts: () => texts(tree),
    click: (i) => (arg(byId(tree, "card:")[i], "on_click")({}, cx), render()),
    hover: (i, on) => (arg(byId(tree, "card:")[i], "on_hover")(on, cx), render()),
    crosses: () => byId(tree, "close:").length,
    dismiss: () => (arg(byId(tree, "close:")[0], "on_click")({}, cx), render()),
  };
}
