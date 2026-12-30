// Loads mods/away-alert/main.js against the fakes and runs it on a fake clock.
import { registerHooks } from "node:module";
import { host } from "./herdr.js";

const FAKES = { "gpui-kit": "./gpui-kit.js", herdr: "./herdr.js" };
registerHooks({
  resolve(specifier, context, next) {
    if (specifier in FAKES) return { url: new URL(FAKES[specifier], import.meta.url).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const { default: AwayAlert } = await import("../../mods/away-alert/main.js");

export function mount() {
  const timers = [];
  const tasks = [];
  const cx = {
    timer: { every: (ms, fn) => timers.push({ ms, fn, at: ms }) },
    spawn: (fn) => tasks.push(fn(cx)),
  };
  let now = 0;
  const view = new AwayAlert();
  view.init({}, cx);
  view.render(cx);
  return {
    // Herdr renders a mod when its live data changes, but only while the window is drawn.
    render: () => view.render(cx),
    async advance(ms) {
      now += ms;
      for (const t of timers) for (; t.at <= now; t.at += t.ms) t.fn(cx);
      await Promise.all(tasks.splice(0));
    },
    opened: () => host.execs.filter(([command]) => command === "open").map(([, args]) => args),
    sent() {
      return this.opened().map((args) => args.slice(args.indexOf("--args") + 1)).filter((args) => args.length === 2);
    },
  };
}
