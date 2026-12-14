// Loads mods/seasons/main.js against the fakes and runs it on a fake clock, rendering after each
// cx.notify() the way Herdr does.
import { registerHooks } from "node:module";

const FAKES = { "gpui-kit": "./gpui-kit.js", herdr: "./herdr.js" };
registerHooks({
  resolve(specifier, context, next) {
    if (specifier in FAKES) return { url: new URL(FAKES[specifier], import.meta.url).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const { default: Seasons } = await import("../../mods/seasons/main.js");

export function mount() {
  let now = 0;
  let dirty = false;
  let rendering = false;
  let tree = null;
  const timers = new Set();
  const tasks = [];
  const add = (ms, fn, repeat) => {
    const t = { ms, fn, repeat, at: now + ms, cancel: () => timers.delete(t) };
    timers.add(t);
    return t;
  };
  const cx = {
    timer: { every: (ms, fn) => add(ms, fn, true), after: (ms, fn) => add(ms, fn, false) },
    spawn: (fn) => tasks.push(fn(cx)),
    notify: () => {
      if (rendering) throw new Error("cx.notify() during render");
      dirty = true;
    },
  };
  const view = new Seasons();
  const render = () => {
    rendering = true;
    try {
      tree = view.render(cx);
    } finally {
      rendering = false;
    }
  };
  const flush = async () => {
    for (;;) {
      while (tasks.length) await tasks.shift();
      if (!dirty) return;
      dirty = false;
      render();
    }
  };

  view.init({}, cx);
  render();
  return {
    render,
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        await flush();
        const next = [...timers].filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        now = next.at;
        if (next.repeat) next.at += next.ms;
        else timers.delete(next);
        next.fn(cx);
      }
      now = end;
      await flush();
    },
    repeating: () => [...timers].filter((t) => t.repeat).map((t) => t.ms),
    particles: () => tree.kids,
    shown: () => tree.kids.filter((p) => !hidden(p)).length,
  };
}

const hidden = (el) => el.calls.some(([name, value]) => name === "opacity" && value === 0) || el.kids.some(hidden);
