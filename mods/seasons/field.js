// No herdr import: tests run this file under plain Node.
// Positions are window pixels; y grows downward.

export const TICK = 1500;
export const FADE = 800;
// A new field also starts particles above the window, as far as they fall while a replacement waits there
// (a tick, then half a tick of delay on average), so the top does not empty before replacements arrive.
const LEAD = 1.5 * TICK;
// Far enough that a falling particle never stops on screen, even if the window grows.
const MIN_DIST = 3000;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (r, [lo, hi]) => lo + r() * (hi - lo);

const driftSpan = (def, h) => (def.kind === "fall" ? (def.drift ?? 0) * h : 0);
// How far past its box a particle still shows: a turning shape's corners reach out about a quarter of its size.
const reach = (def, size) => (def.spin ? size / 4 : 0);

export function countFor(def, area, amount) {
  return Math.round((def.perMegapixel * amount * (area.w + driftSpan(def, area.h)) * area.h) / 1e6);
}

export function createField(effect, area, amount, epoch) {
  const field = {
    epoch,
    amount,
    seq: 0,
    cover: { w: area.w, h: area.h },
    layers: effect.layers.map((def) => ({ def, slots: [] })),
  };
  const all = { x0: 0, x1: area.w, y0: 0, y1: area.h, lead: true };
  field.layers.forEach((layer, li) => {
    const n = countFor(layer.def, area, amount);
    for (let i = 0; i < n; i++) layer.slots.push(place(field, li, i, all));
  });
  return field;
}

function place(field, li, i, region) {
  const def = field.layers[li].def;
  const seq = ++field.seq;
  const r = rng(field.epoch * 7919 + seq * 104729 + li * 31);
  const slot = { i, id: `${field.epoch}-${seq}`, size: between(r, def.size), tone: Math.floor(r() * 1e6) };
  if (def.kind === "float") {
    slot.x = between(r, [region.x0, region.x1]);
    slot.y = between(r, [region.y0, region.y1]);
    slot.wander = {
      x: swing(r, def.wander.amp, def.wander.period),
      y: swing(r, def.wander.amp, def.wander.period),
    };
    slot.blink = { period: Math.round(between(r, def.blink.period)), dim: r() < 0.5 };
    slot.armed = false;
    return slot;
  }
  const span = driftSpan(def, field.cover.h);
  slot.x = between(r, [region.x0 - span, region.x1]);
  const along = region.above ? 0 : r();
  slot.v = between(r, def.speed);
  const top = region.y0 - (region.lead ? (slot.v * LEAD) / 1000 : 0);
  slot.y = region.above ? -(slot.size + reach(def, slot.size)) : top + along * (region.y1 - top);
  slot.dist = Math.max(MIN_DIST, 3 * field.cover.h);
  slot.duration = Math.round((slot.dist / slot.v) * 1000);
  // Only a particle out of sight waits; spread over a tick, the ones placed together don't start as a row.
  slot.delay = region.above ? Math.floor(r() * TICK) : 0;
  slot.sway = swing(r, def.sway.amp, def.sway.period);
  slot.spin = def.spin ? Math.round(between(r, def.spin)) : null;
  slot.armed = false;
  return slot;
}

function swing(r, amp, period) {
  const a = between(r, amp);
  const flip = r() < 0.5;
  return { from: flip ? a : -a, to: flip ? -a : a, period: Math.round(between(r, period)) };
}

// Called when the field is rendered. A particle given its target before it was ever drawn would appear
// at the target, far below the window, so arm() starts only drawn particles.
export function markDrawn(field) {
  for (const { slots } of field.layers) for (const s of slots) s.drawn = true;
}

// Shows what was placed and drawn since the last call and starts the falling ones.
export function arm(field, now) {
  let n = 0;
  for (const { def, slots } of field.layers) {
    for (const s of slots) {
      if (s.armed || !s.drawn || s.leaving !== undefined) continue;
      s.armed = true;
      if (def.kind === "fall") s.startAt = now + s.delay;
      n++;
    }
  }
  return n;
}

function gone(def, s, now, cover) {
  if (!s.armed) return false;
  const t = now - s.startAt;
  if (t <= 0) return false;
  if (t >= s.duration) return true;
  const fallen = (s.v * t) / 1000;
  const r = reach(def, s.size);
  return s.y + fallen - r > cover.h || s.x + (def.drift ?? 0) * fallen - Math.abs(s.sway.from) - r > cover.w;
}

// Called every TICK and when the amount changes: starts what the last step placed above the window,
// replaces particles that left it, and follows the window's size and the amount. Extra particles fade
// out where they are; new ones go on screen. armSoon: arm() soon, so new particles on screen show.
export function step(field, now, area) {
  let changed = arm(field, now) > 0;
  let armSoon = false;
  const grown = grownRegion(field.cover, area);
  if (area.w !== field.cover.w || area.h !== field.cover.h) field.cover = { w: area.w, h: area.h };
  const above = { x0: 0, x1: area.w, above: true };
  const onScreen = grown ?? { x0: 0, x1: area.w, y0: 0, y1: area.h };

  field.layers.forEach((layer, li) => {
    const { def } = layer;
    const n = countFor(def, field.cover, field.amount);
    const next = [];
    for (const s of layer.slots) {
      const out = def.kind === "fall" && gone(def, s, now, field.cover);
      if (s.leaving !== undefined) {
        if (out || now - s.leaving >= FADE) changed = true;
        else next.push(s);
      } else if (s.i >= n) {
        changed = true;
        if (s.armed && !out) {
          s.leaving = now;
          next.push(s);
        }
      } else if (out) {
        changed = true;
        next.push(place(field, li, s.i, above));
      } else {
        next.push(s);
      }
    }
    const have = new Set(next.filter((s) => s.leaving === undefined).map((s) => s.i));
    for (let i = 0; i < n; i++) {
      if (have.has(i)) continue;
      next.push(place(field, li, i, onScreen));
      changed = armSoon = true;
    }
    next.sort((a, b) => a.i - b.i);
    layer.slots = next;
  });
  return { changed, armSoon };
}

function grownRegion(cover, area) {
  if (area.w > cover.w) return { x0: cover.w, x1: area.w, y0: 0, y1: area.h };
  if (area.h > cover.h) return { x0: 0, x1: area.w, y0: cover.h, y1: area.h };
  return null;
}

export function particles(field, dark) {
  const mode = dark ? "dark" : "light";
  const out = [];
  for (const { def, slots } of field.layers) {
    const colors = def.colors[mode];
    const opacity = def.opacity[mode];
    for (const s of slots) {
      const base = {
        id: s.id, shape: def.shape, size: s.size, color: colors[s.tone % colors.length], opacity,
        x: s.x, y: s.y, shown: s.armed && s.leaving === undefined,
      };
      if (def.kind === "float") {
        const low = def.blink.low * opacity;
        out.push({
          ...base,
          wander: s.wander,
          blink: { from: s.blink.dim ? low : opacity, to: s.blink.dim ? opacity : low, period: s.blink.period },
        });
        continue;
      }
      const drift = def.drift ?? 0;
      out.push({
        ...base,
        to: s.armed ? { x: s.x + drift * s.dist, y: s.y + s.dist } : null,
        duration: s.duration,
        delay: s.delay,
        sway: s.sway,
        spin: s.spin,
      });
    }
  }
  return out;
}
