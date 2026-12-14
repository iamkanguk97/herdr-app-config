import { View, div, svg } from "gpui-kit";
import {
  layout as layoutTree, layoutOptions, shared, setShared, checking, themes, run, notify, settings, window,
  readTextFile, appHome,
} from "herdr";
import { seasonFor } from "./season.js";
import { themeStep, currentLook } from "./theme.js";
import { EFFECTS, AMOUNT } from "./effects/index.js";
import { createField, markDrawn, arm, step, particles, TICK, FADE } from "./field.js";

const MOD = "seasons";
const SEASON_KEY = "seasons.current";
// Per layout ({ season, before }), because app.theme changes only the shown layout's theme.
const APPLIED_KEY = "seasons.applied";
const HOUR = 60 * 60 * 1000;
// The floating block's corner in the window (edge top, align start); particles are drawn from it.
const ORIGIN = { x: 12, y: 40 };
const FALLBACK = { w: 2560, h: 1600 };
// New particles render once at their start before they get a target, so the move is animated.
const ARM_AFTER = 80;
// Herdr may not re-render when the window becomes active again, so a paused view checks for itself.
const WAKE_POLL = 2000;
// Appearing quickly reads as an answer to a change; leaving slowly reads as calm. Small or dark particles
// are noticed only near full opacity, so the fade-in is short.
const FADE_IN = 200;
// On a season change the old field steps aside quickly so it does not hold the eye over the new one.
const SWAP_OUT = 400;

export default class Seasons extends View {
  init(props, cx) {
    this.size = null;
    this.field = null;
    this.fading = [];
    this.epoch = 0;
    this.ticker = null;
    if (checking()) return;
    // Re-render hourly so "auto" notices a new month.
    cx.timer.every(HOUR, (cx) => cx.notify());
  }

  render(cx) {
    const options = layoutOptions();
    const season = seasonFor(options.season);
    // setShared re-renders every mod, so set it only when it changes.
    if (shared(SEASON_KEY) !== season) setShared(SEASON_KEY, season);
    const root = div().id("seasons").w(0).h(0);
    if (checking()) return root;
    // Only a shown layout that declares season_colors gets its theme changed.
    if ("season_colors" in options) this.followSeason(season, options.season_colors === true);

    const want = wanted(options, season);
    if (!want) this.stop(cx);
    else if (!showing()) this.pause(cx);
    else if (!this.ticker) this.start(cx);
    else if (!fits(this.field, want)) this.tickNow(cx);
    const dark = settings().dark !== false;
    const list = this.fading.flatMap(({ field, ms }) => particles(field, dark).map((p) => ({ ...p, shown: false, out: ms })));
    if (this.field) {
      list.push(...particles(this.field, dark));
      markDrawn(this.field);
    }
    return root.children(list.map(draw));
  }

  start(cx) {
    this.waking?.cancel();
    this.waking = null;
    this.ticker = cx.timer.every(TICK, (cx) => this.tick(cx));
    this.tickNow(cx);
  }

  tickNow(cx) {
    if (this.soon) return;
    this.soon = cx.timer.after(0, (cx) => {
      this.soon = null;
      this.tick(cx);
    });
  }

  stop(cx) {
    this.halt();
    this.waking?.cancel();
    this.waking = null;
    this.fadeOut(cx);
  }

  pause(cx) {
    this.halt();
    this.fadeOut(cx);
    this.waking ??= cx.timer.every(WAKE_POLL, (cx) => {
      if (showing()) cx.notify();
    });
  }

  halt() {
    this.ticker?.cancel();
    this.soon?.cancel();
    this.ticker = this.soon = null;
  }

  // The particles keep moving while they fade, then go.
  fadeOut(cx, ms = FADE) {
    const field = this.field;
    if (!field) return;
    this.field = null;
    this.fading.push({ field, ms });
    cx.timer.after(ms, (cx) => {
      this.fading = this.fading.filter((f) => f.field !== field);
      cx.notify();
    });
  }

  tick(cx) {
    const options = layoutOptions();
    const want = wanted(options, seasonFor(options.season));
    if (!want) {
      this.stop(cx);
      cx.notify();
      return;
    }
    if (!showing()) {
      this.pause(cx);
      cx.notify();
      return;
    }
    cx.spawn(async (cx) => {
      this.size = (await readSize()) ?? this.size ?? FALLBACK;
      this.advance(cx, want);
    });
  }

  advance(cx, want) {
    if (!this.ticker) return;
    if (this.field && this.field.season !== want.season) this.fadeOut(cx, SWAP_OUT);
    if (!this.field) {
      this.field = createField(want.effect, this.size, want.amount, ++this.epoch);
      this.field.season = want.season;
      cx.notify();
      this.armSoon(cx);
      return;
    }
    this.field.amount = want.amount;
    const { changed, armSoon } = step(this.field, Date.now(), this.size);
    if (changed) cx.notify();
    if (armSoon) this.armSoon(cx);
  }

  armSoon(cx) {
    const field = this.field;
    cx.timer.after(ARM_AFTER, (cx) => {
      if (this.field === field && arm(field, Date.now()) > 0) cx.notify();
    });
  }

  followSeason(season, colorsOn) {
    const layout = shared("layout");
    const byLayout = shared(APPLIED_KEY) ?? {};
    const step = themeStep({
      season,
      colorsOn,
      entry: byLayout[layout],
      look: () => currentLook({ theme: layoutTree()?.theme, shown: settings().theme, isLight: isLightTheme }),
      hasTheme: (name) => themes().some((t) => t.name === name),
    });
    for (const name of step.apply) run("app.theme", { name });
    if (step.entry !== byLayout[layout]) {
      const next = { ...byLayout };
      if (step.entry) next[layout] = step.entry;
      else delete next[layout];
      setShared(APPLIED_KEY, next);
    }
    if (step.missing && !this.warnedMissing) {
      this.warnedMissing = true;
      notify({
        title: "Seasonal colors",
        body: `Themes for ${season} not found in themes/. Colors stay as they are; effects still run.`,
        level: "warning",
      });
    }
  }
}

function isLightTheme(name) {
  return themes().find((t) => t.name === name)?.light === true;
}

// A layout without the effects option gets no effects.
function wanted(options, season) {
  const amount = AMOUNT[options.effects];
  const effect = EFFECTS[season];
  if (!amount || !effect) return null;
  return { season, effect, amount };
}

const fits = (field, want) => field?.season === want.season && field.amount === want.amount;

function showing() {
  const w = window();
  return w?.visible !== false && w?.active !== false;
}

async function readSize() {
  try {
    const { bounds } = JSON.parse((await readTextFile(`${appHome()}/window.json`)) ?? "{}");
    const zoom = Number(settings().zoom) || 1;
    if (Array.isArray(bounds) && bounds[2] > 0 && bounds[3] > 0) {
      return { w: Math.round(bounds[2] / zoom), h: Math.round(bounds[3] / zoom) };
    }
  } catch {
    // Keep the last known size.
  }
  return null;
}

// Every moving part is named: an unnamed element is identified by its place in the tree, and a particle
// removed ahead of it would hand its fade, sway or spin to the next particle.
function draw(p) {
  const name = (part) => `${p.id}:${part}`;
  const at = p.to ?? p;
  const anchor = div().id(p.id).absolute().left(at.x - ORIGIN.x).top(at.y - ORIGIN.y).w(0).h(0);
  const fade = div().id(name("fade")).absolute().top(0).left(0)
    .opacity(p.shown ? 1 : 0)
    .transition("opacity", p.shown ? { duration: FADE_IN, easing: "ease-out" } : { duration: p.out ?? FADE, easing: "ease-in-out" });
  if (p.wander) {
    return anchor.child(fade.child(
      div().id(name("wx")).absolute().top(0).loop("left", p.wander.x).child(
        div().id(name("wy")).absolute().left(0).loop("top", p.wander.y).child(body(p, name).loop("opacity", p.blink)),
      ),
    ));
  }
  const motion = { duration: p.duration, delay: p.delay, easing: "linear" };
  return anchor
    .transition("top", motion)
    .transition("left", motion)
    .child(fade.child(
      div().id(name("sway")).absolute().top(0).loop("left", { ...p.sway, easing: "ease-in-out" })
        .child(body(p, name).opacity(p.opacity)),
    ));
}

function body(p, name) {
  if (p.shape === "dot") return div().id(name("body")).absolute().top(0).left(0).size(p.size).rounded_full().bg(p.color);
  const shape = svg(`mods/${MOD}/shapes/${p.shape}.svg`).id(name("shape")).size(p.size).text_color(p.color);
  return div().id(name("body")).absolute().top(0).left(0).child(p.spin ? shape.spin(p.spin) : shape);
}
