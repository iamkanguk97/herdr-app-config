// Loads mods/usage/main.js against the fakes and runs it on a fake clock, rendering after each
// cx.notify() and each change Herdr would re-render for.
import { registerHooks } from "node:module";
import { host } from "./herdr.js";

const FAKES = { "gpui-kit": "./gpui-kit.js", "gpui-base": "./gpui-base.js", herdr: "./herdr.js" };
registerHooks({
  resolve(specifier, context, next) {
    if (specifier in FAKES) return { url: new URL(FAKES[specifier], import.meta.url).href, shortCircuit: true };
    return next(specifier, context);
  },
});

let now = new Date(2027, 0, 1, 11, 19).getTime();
Date.now = () => now;

const { default: Usage } = await import("../../mods/usage/main.js");

export function mount() {
  let dirty = false;
  let rendering = false;
  let tree = null;
  let renders = 0;
  const timers = new Set();
  const errors = [];
  const add = (ms, fn, repeat) => {
    const t = { ms, fn, repeat, at: now + ms, cancel: () => timers.delete(t) };
    timers.add(t);
    return t;
  };
  const cx = {
    timer: { every: (ms, fn) => add(ms, fn, true), after: (ms, fn) => add(ms, fn, false) },
    spawn: (fn) => {
      if (rendering) throw new Error("cx.spawn() during render");
      Promise.resolve(fn(cx)).catch((e) => errors.push(e));
    },
    notify: () => {
      if (rendering) throw new Error("cx.notify() during render");
      dirty = true;
    },
  };
  host.changed = () => {
    dirty = true;
  };
  const view = new Usage();
  const render = () => {
    rendering = true;
    renders += 1;
    try {
      tree = view.render(cx);
    } finally {
      rendering = false;
    }
  };
  const flush = async () => {
    for (let guard = 0; ; guard++) {
      if (guard > 1000) throw new Error("renders do not settle");
      await new Promise((resolve) => setImmediate(resolve));
      if (errors.length) throw errors[0];
      if (!dirty) return;
      dirty = false;
      render();
    }
  };
  const advance = async (ms) => {
    const end = now + ms;
    for (let fired = 0; ; fired++) {
      if (fired > 10_000) throw new Error("timers do not settle");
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
  };
  view.init(host.props, cx);
  render();
  return {
    advance,
    tree: () => tree,
    renders: () => renders,
    find: (id) => below(tree, [tree]).find((el) => arg(el, "id") === id) ?? null,
    async resize(width) {
      tree.calls.find(([key]) => key === "on_size_change")[1]({ width, height: 122 }, cx);
      await advance(0);
    },
  };
}

export const arg = (el, name) => el.calls.find(([key]) => key === name)?.[1];

export function below(el, out = []) {
  for (const kid of el.kids) {
    if (!kid || typeof kid !== "object") continue;
    out.push(kid);
    below(kid, out);
  }
  return out;
}

export function texts(el, out = []) {
  for (const kid of el.kids) {
    if (typeof kid === "string") out.push(kid);
    else if (kid && typeof kid === "object") texts(kid, out);
  }
  return out;
}
