import { test } from "node:test";
import assert from "node:assert/strict";
import { mount } from "../fake/away-alert.js";
import { host, reset } from "../fake/herdr.js";

const FRONT = { platform: "macos", active: true, visible: true };
const BEHIND = { platform: "macos", active: false, visible: true };
const HIDDEN = { platform: "macos", active: false, visible: false };
const SOON = 5000;
const FINISHED = ["Herdr App finished", "shop 작업이 끝났습니다."];
const ASKS = ["Herdr App needs you", "shop에 도움을 주세요."];

const agent = (address, status, more) => ({
  address, status, space_name: "shop", ...more,
});

function working(window) {
  reset({});
  host.window = window;
  host.answers.bash = { code: 0, stdout: "", stderr: "" };
  host.agents = [agent("t1", "working")];
  return mount();
}

for (const [where, window] of [["behind another window", BEHIND], ["hidden", HIDDEN]]) {
  test(`an agent that finishes while Herdr is ${where} is told to macOS`, async () => {
    const view = working(window);
    host.agents = [agent("t1", "done")];
    await view.advance(SOON);
    assert.deepEqual(view.sent(), [FINISHED]);
  });
}

test("an agent in the focused pane, which Herdr may call idle at once, is told too", async () => {
  const view = working(BEHIND);
  host.agents = [agent("t1", "idle")];
  await view.advance(SOON);
  assert.equal(view.sent().length, 1);
});

test("an agent that finishes while Herdr is in front is not told", async () => {
  const view = working(FRONT);
  host.agents = [agent("t1", "done")];
  await view.advance(SOON);
  assert.deepEqual(view.sent(), []);
});

test("leaving Herdr right after an agent finished in view tells nothing", async () => {
  const view = working(FRONT);
  host.agents = [agent("t1", "idle")];
  view.render();
  host.window = BEHIND;
  await view.advance(SOON);
  assert.deepEqual(view.sent(), []);
});

test("one finish is told once, and the next one again", async () => {
  const view = working(HIDDEN);
  host.agents = [agent("t1", "done")];
  await view.advance(SOON);
  await view.advance(SOON);
  assert.equal(view.sent().length, 1);
  host.agents = [agent("t1", "working")];
  await view.advance(SOON);
  host.agents = [agent("t1", "done")];
  await view.advance(SOON);
  assert.equal(view.sent().length, 2);
});

test("agents already finished when the mod starts are not told", async () => {
  reset({});
  host.window = HIDDEN;
  host.agents = [agent("t1", "done"), agent("t2", "idle")];
  const view = mount();
  await view.advance(SOON);
  assert.deepEqual(view.sent(), []);
});

test("each agent that finishes is told by its own space", async () => {
  const view = working(HIDDEN);
  host.agents = [agent("t1", "working"), agent("t2", "working", { space_name: "blog" })];
  await view.advance(SOON);
  host.agents = host.agents.map((a) => ({ ...a, status: "done" }));
  await view.advance(SOON);
  assert.deepEqual(view.sent().map(([, body]) => body), ["shop 작업이 끝났습니다.", "blog 작업이 끝났습니다."]);
});

test("an agent that asks while Herdr is away is told once", async () => {
  const view = working(HIDDEN);
  host.agents = [agent("t1", "blocked")];
  await view.advance(SOON);
  await view.advance(SOON);
  assert.deepEqual(view.sent(), [ASKS]);
});

test("an agent that asked in view is not told after leaving", async () => {
  const view = working(FRONT);
  host.agents = [agent("t1", "blocked")];
  view.render();
  host.window = BEHIND;
  await view.advance(SOON);
  assert.deepEqual(view.sent(), []);
});

test("a question that goes away without work is not a finish", async () => {
  const view = working(HIDDEN);
  host.agents = [agent("t1", "blocked")];
  await view.advance(SOON);
  host.agents = [agent("t1", "idle")];
  await view.advance(SOON);
  assert.deepEqual(view.sent(), [ASKS]);
});

test("notifications are sent by the notifier app in the mod's data folder", async () => {
  const view = working(HIDDEN);
  host.agents = [agent("t1", "done")];
  await view.advance(SOON);
  assert.deepEqual(host.execs[0].slice(0, 2), ["bash", ["/herdr/mods/away-alert/notifier.sh", "/herdr/data/away-alert"]]);
  assert.deepEqual(view.opened(), [["-g", "-n", "/herdr/data/away-alert/Herdr.app", "--args", ...FINISHED]]);
});

test("a newly built notifier asks for permission right away, even while Herdr is in front", async () => {
  const view = working(FRONT);
  host.answers.bash = { code: 0, stdout: "built\n", stderr: "" };
  await view.advance(SOON);
  await view.advance(SOON);
  assert.deepEqual(view.opened(), [["-g", "-n", "/herdr/data/away-alert/Herdr.app", "--args", "allow"]]);
});

test("a notifier that cannot be built is said in Herdr, once", async () => {
  const view = working(FRONT);
  host.answers.bash = { code: 1, stdout: "", stderr: "osacompile: no\n" };
  await view.advance(SOON);
  await view.advance(SOON);
  assert.deepEqual(host.notes, [{ title: "Mac notifications are off", body: "osacompile: no", level: "warning" }]);
});

test("on Linux nothing is sent", async () => {
  const view = working({ ...HIDDEN, platform: "linux" });
  host.agents = [agent("t1", "done")];
  await view.advance(SOON);
  assert.deepEqual(host.execs, []);
});
