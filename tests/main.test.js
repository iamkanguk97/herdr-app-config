import { test } from "node:test";
import assert from "node:assert/strict";
import { mount } from "./fake/seasons.js";
import { host, reset } from "./fake/herdr.js";
import { TICK } from "../mods/seasons/field.js";

const HOUR = 60 * 60 * 1000;
const often = (view) => view.repeating().filter((ms) => ms < HOUR);

async function paused() {
  reset({ season: "winter", effects: "normal" });
  const view = mount();
  await view.advance(2000);
  host.window.active = false;
  await view.advance(5000);
  return view;
}

test("with effects off only the hourly timer is left", async () => {
  reset({ season: "winter", effects: "off" });
  const view = mount();
  await view.advance(3000);
  assert.deepEqual(view.repeating(), [HOUR]);
});

test("effects show while the window is active", async () => {
  reset({ season: "winter", effects: "normal" });
  const view = mount();
  await view.advance(500);
  assert.ok(view.shown() > 0);
  assert.deepEqual(often(view), [TICK]);
});

test("an inactive window stops the effect timers and leaves one check for its return", async () => {
  const view = await paused();
  assert.equal(view.shown(), 0);
  assert.equal(often(view).length, 1);
  assert.ok(!often(view).includes(TICK));
});

test("a render when the window returns starts the effects at once and ends the check", async () => {
  const view = await paused();
  host.window.active = true;
  view.render();
  await view.advance(150);
  assert.ok(view.shown() > 0);
  assert.deepEqual(often(view), [TICK]);
});

test("without a render the check brings the effects back", async () => {
  const view = await paused();
  host.window.active = true;
  await view.advance(2500);
  assert.ok(view.shown() > 0);
  assert.deepEqual(often(view), [TICK]);
});
