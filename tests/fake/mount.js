// Runs a mod's view against the fakes on a fake clock, rendering after each cx.notify() and each change
// Herdr would re-render for. Importing this file comes first: it points the mod's imports at the fakes.
import { registerHooks } from "node:module";
import { host } from "./herdr.js";

const FAKES = { "gpui-kit": "./gpui-kit.js", "gpui-base": "./gpui-base.js", herdr: "./herdr.js" };
registerHooks({
  resolve(specifier, context, next) {
    if (specifier in FAKES) return { url: new URL(FAKES[specifier], import.meta.url).href, shortCircuit: true };
    return next(specifier, context);
  },
});

const stored = new Map();
globalThis.localStorage = {
  getItem: (key) => (stored.has(key) ? stored.get(key) : null),
  setItem: (key, value) => stored.set(key, String(value)),
  clear: () => stored.clear(),
};

let now = 1_000_000;
Date.now = () => now;

// Moves the clock without running timers; call it before mounting.
export function setNow(ms) {
  now = ms;
}

export function mountView(ViewClass) {
  let dirty = false;
  let rendering = false;
  let tree = null;
  const timers = new Set();
  const errors = [];
  const add = (ms, fn, repeat) => {
    const t = { ms, fn, repeat, at: now + ms, cancel: () => timers.delete(t) };
    timers.add(t);
    return t;
  };
  const cx = {
    timer: { every: (ms, fn) => add(ms, fn, true), after: (ms, fn) => add(ms, fn, false) },
    // A task is not awaited: a fake exec may never answer, as a stuck machine would not.
    spawn: (fn) => {
      Promise.resolve(fn(cx)).catch((e) => errors.push(e));
    },
    notify: () => {
      if (rendering) throw new Error("cx.notify() during render");
      dirty = true;
    },
    focus_handle: () => ({
      focus: () => {
        host.keyboard = "list";
      },
      is_focused: () => host.keyboard === "list",
      release: () => true,
    }),
    stop_propagation: () => {},
  };
  host.changed = () => {
    dirty = true;
  };
  const view = new ViewClass();
  const render = () => {
    rendering = true;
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
      const events = host.events.splice(0);
      for (const deliver of events) deliver(cx);
      if (events.length > 0) continue;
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
    view,
    cx,
    advance,
    render,
    tree: () => tree,
    find: (id) => find(tree, id),
    // Calls the handlers on the way from the element up to the root, inner first, until one calls
    // cx.stop_propagation(), as GPUI delivers an event to every handler on the path.
    async fire(id, name, ...args) {
      const path = pathTo(tree, id);
      if (!path) throw new Error(`no element ${id}`);
      let stopped = false;
      const local = { ...cx, stop_propagation: () => { stopped = true; } };
      let handled = false;
      for (const el of path.reverse()) {
        const call = el.calls.find(([key, ...rest]) => key === name && (args.length < 2 || rest[0] === args[0]));
        if (!call) continue;
        handled = true;
        call.at(-1)(args.at(-1), local);
        if (stopped) break;
      }
      if (!handled) throw new Error(`${id} has no ${name}`);
      await flush();
    },
    repeating: () => [...timers].filter((t) => t.repeat).map((t) => t.ms),
  };
}

export function ids(el, out = []) {
  if (!el || typeof el !== "object") return out;
  const id = el.calls.find(([key]) => key === "id");
  if (id) out.push(id[1]);
  for (const kid of el.kids) ids(kid, out);
  return out;
}

function pathTo(el, id) {
  if (!el || typeof el !== "object") return null;
  if (el.calls.some(([key, value]) => key === "id" && value === id)) return [el];
  for (const kid of el.kids) {
    const below = pathTo(kid, id);
    if (below) return [el, ...below];
  }
  return null;
}

function find(el, id) {
  return pathTo(el, id)?.at(-1) ?? null;
}
