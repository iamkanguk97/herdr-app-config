import { test } from "node:test";
import assert from "node:assert/strict";
import { mount, arg, below, texts } from "../fake/usage.js";
import { host, reset } from "../fake/herdr.js";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HOUR, MINUTE, DAY } from "./fixtures.js";

const DIR = "/home/me/.cache/ccstatusline";
const FILE = `${DIR}/usage-00000000000000aa.json`;
const OTHER = `${DIR}/usage-00000000000000bb.json`;
const OURS = "/home/me/.cache/herdr-app-config";
const SESSION = `${OURS}/claude-1f0c2a9e-aaaa.json`;
const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const iso = (left) => new Date(Date.now() + left).toISOString();

const usage = (more = {}) => JSON.stringify({
  sessionUsage: 32, sessionResetAt: iso(2 * HOUR + 41 * MINUTE),
  weeklyUsage: 64, weeklyResetAt: iso(3 * DAY + 6 * HOUR),
  fableUsage: 78, fableResetAt: iso(3 * DAY + 6 * HOUR),
  ...more,
});

// As statusline.sh keeps it.
const passed = (five, week) => JSON.stringify({
  spent: 2300,
  rate_limits: {
    five_hour: { used_percentage: five, resets_at: Math.floor((Date.now() + 2 * HOUR + 41 * MINUTE + 1000) / 1000) },
    seven_day: { used_percentage: week, resets_at: Math.floor((Date.now() + 3 * DAY + 6 * HOUR + 1000) / 1000) },
  },
});

// files: path -> [text, age in ms]
function put(files) {
  host.files = Object.fromEntries(Object.entries(files).map(([path, [text]]) => [path, text]));
  const listing = Object.entries(files).map(([path, [, age]]) => `${Math.floor((Date.now() - age) / 1000)} ${path}\n`).join("");
  host.sh = async () => ok(listing);
}

const PROPS = { block: "usage" };
const block = (px) => ({ id: "usage", type: "block", size: { px }, content: { mod: "usage", props: PROPS } });
const layoutWith = (...blocks) => ({
  id: "root", type: "row", children: [
    { id: "sidebar", type: "column", size: { px: 240 }, children: [{ id: "spaces", type: "block", content: { mod: "space-groups" } }, ...blocks] },
    { id: "main", type: "block", content: { tab: "active" } },
  ],
});

function scene(files = { [FILE]: [usage(), 2 * MINUTE] }, layout = layoutWith(block(122))) {
  reset({});
  host.layout = layout;
  host.props = PROPS;
  put(files);
}
const resizes = () => host.runs.filter(([name]) => name === "layout.resize").map(([, args]) => args);
const rowTexts = (view, label) => texts(view.find(`limit:claude:${label}`));
const colorOf = (el, text) => arg(below(el, [el]).find((kid) => kid.kids.includes(text)), "text_color");

test("the block says Loading until the file is read, then shows its limits", async () => {
  scene();
  const view = mount();
  assert.deepEqual(texts(view.tree()), ["Usage", "Loading", "Claude Code", "5h", "–", "–", "Week", "–", "–", "Fable", "–", "–"]);
  await view.advance(0);
  assert.deepEqual(texts(view.tree()),
    ["Usage", "2m ago", "Claude Code", "5h", "32%", "2h 41m", "Week", "64%", "3d 6h", "Fable", "78%", "3d 6h"]);
});

test("the two folders are only listed and ccstatusline's newest account file read", async () => {
  scene({ [FILE]: [usage({ sessionUsage: 1 }), HOUR], [OTHER]: [usage({ sessionUsage: 2 }), MINUTE], [`${DIR}/usage-account.json`]: ["{}", 0] });
  const view = mount();
  await view.advance(0);
  assert.equal(rowTexts(view, "5h")[1], "2%");
  assert.equal(host.execs.length, 1);
  const [command, [flag, , , ...folders]] = host.execs[0];
  assert.deepEqual([command, flag, folders], ["sh", "-c", [OURS, DIR]]);
});

test("the listing names the newest sessions' files and ccstatusline's files, with their times", async () => {
  scene();
  mount();
  const [, args] = host.execs[0];
  const home = mkdtempSync(join(tmpdir(), "herdr usage-"));
  try {
    const list = () => spawnSync("sh", args.map((part) => part.replace("/home/me", home)), { encoding: "utf8" });
    assert.deepEqual([list().status, list().stdout], [0, ""]);
    const age = (path, seconds) => {
      mkdirSync(join(home, path, ".."), { recursive: true });
      writeFileSync(join(home, path), "{}");
      utimesSync(join(home, path), seconds, seconds);
    };
    const session = (n) => `.cache/herdr-app-config/claude-${n}.json`;
    for (let n = 1; n <= 7; n++) age(session(n), 1_798_779_000 + n);
    const sessions = [7, 6, 5, 4, 3].map((n) => `${1_798_779_000 + n} ${home}/${session(n)}`);
    assert.deepEqual(list().stdout.trim().split("\n"), sessions);
    age(".cache/ccstatusline/usage-00000000000000aa.json", 1_798_779_000);
    const result = list();
    assert.equal(result.status, 0);
    assert.deepEqual(result.stdout.trim().split("\n"), [...sessions, `1798779000 ${home}/.cache/ccstatusline/usage-00000000000000aa.json`]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a level colors the bar and the share, and the time left stands out when critical", async () => {
  scene({ [FILE]: [usage({ sessionUsage: 93 }), 0] });
  const view = mount();
  await view.advance(0);
  const look = (label, pct, left) => {
    const row = view.find(`limit:claude:${label}`);
    const fill = below(row).find((el) => arg(el, "w") === pct);
    assert.equal(arg(below(row).find((el) => el.kids.includes(fill)), "bg"), "<input>");
    return [arg(fill, "bg"), colorOf(row, pct), colorOf(row, left)];
  };
  assert.deepEqual(look("5h", "93%", "2h 41m"), ["<blocked>", "<blocked>", "<foreground>"]);
  assert.deepEqual(look("Week", "64%", "3d 6h"), ["<muted>", "<foreground>", "<muted>"]);
  assert.deepEqual(look("Fable", "78%", "3d 6h"), ["<working>", "<working>", "<muted>"]);
});

test("the tick stands at the share of the period that is gone", async () => {
  scene();
  const view = mount();
  const tick = () => below(view.find("limit:claude:5h")).find((el) => arg(el, "w") === 1);
  assert.equal(tick(), undefined);
  await view.advance(0);
  assert.equal(arg(tick(), "left"), "46%");
});

test("the bar is filled to the share itself", async () => {
  scene({ [FILE]: [usage({ sessionUsage: 29 }), 0] });
  const view = mount();
  await view.advance(0);
  assert.ok(below(view.find("limit:claude:5h")).some((el) => arg(el, "w") === "29%"));
});

test("a limit explains itself on hover", async () => {
  scene();
  const view = mount();
  assert.equal(arg(view.find("limit:claude:5h"), "tooltip"), undefined);
  await view.advance(0);
  assert.equal(arg(view.find("limit:claude:5h"), "tooltip"), "Claude Code · 5h\n32% used, 46% of the 5 hours gone\nResets 14:00, in 2h 41m");
});

test("a used-up limit is named beside the agent", async () => {
  scene({ [FILE]: [usage({ fableUsage: 100 }), 0] });
  const view = mount();
  await view.advance(0);
  assert.ok(texts(view.tree()).includes("Fable used up"));
  assert.equal(colorOf(view.tree(), "Fable used up"), "<blocked>");
});

test("old values are dimmed and their time stands out", async () => {
  scene({ [FILE]: [usage(), 38 * MINUTE] });
  const view = mount();
  await view.advance(0);
  assert.equal(colorOf(view.tree(), "38m ago"), "<working>");
  assert.equal(arg(view.find("limit:claude:5h"), "opacity"), 0.5);
  put({ [FILE]: [usage(), 0] });
  await view.advance(30_000);
  assert.equal(colorOf(view.tree(), "Just now"), "<muted>");
  assert.equal(arg(view.find("limit:claude:5h"), "opacity"), undefined);
});

test("a file read halfway through a write leaves the last values", async () => {
  scene();
  const view = mount();
  await view.advance(0);
  put({ [FILE]: ['{"sessionUsage": 3', 0] });
  await view.advance(30_000);
  assert.deepEqual(rowTexts(view, "5h"), ["5h", "32%", "2h 40m"]);
});

test("a listing that fails leaves the last values", async () => {
  scene();
  const view = mount();
  await view.advance(0);
  host.sh = async () => {
    throw new Error("no sh");
  };
  await view.advance(30_000);
  assert.deepEqual(rowTexts(view, "5h"), ["5h", "32%", "2h 40m"]);
});

test("a listing that is stopped halfway leaves the last values", async () => {
  scene();
  const view = mount();
  await view.advance(0);
  host.sh = async () => ({ code: 137, stdout: "", stderr: "" });
  await view.advance(30_000);
  assert.deepEqual(rowTexts(view, "5h"), ["5h", "32%", "2h 40m"]);
});

test("what Claude Code passed stands without ccstatusline", async () => {
  scene({ [SESSION]: [passed(12, 34), MINUTE] });
  const view = mount();
  await view.advance(0);
  assert.deepEqual(texts(view.tree()), ["Usage", "1m ago", "Claude Code", "5h", "12%", "2h 41m", "Week", "34%", "3d 6h"]);
});

test("a limit that the newest session does not have comes from another session", async () => {
  const weekOnly = JSON.stringify({ spent: 1, rate_limits: { seven_day: JSON.parse(passed(0, 35)).rate_limits.seven_day } });
  scene({ [SESSION]: [passed(12, 34), 3 * MINUTE], [`${OURS}/claude-two.json`]: [weekOnly, MINUTE], [`${OURS}/claude-three.json`]: ['{"spent":1,"rate_limits":{}}', 0] });
  const view = mount();
  await view.advance(0);
  assert.deepEqual(["5h", "Week"].map((label) => rowTexts(view, label)[1]), ["12%", "35%"]);
});

test("with both, each limit is the newer one, and only an old one is dimmed", async () => {
  scene({ [SESSION]: [passed(12, 34), MINUTE], [FILE]: [usage(), 38 * MINUTE] });
  const view = mount();
  await view.advance(0);
  assert.deepEqual(["5h", "Week", "Fable"].map((label) => rowTexts(view, label)[1]), ["12%", "34%", "78%"]);
  const dimmed = () => ["5h", "Week", "Fable"].map((label) => arg(view.find(`limit:claude:${label}`), "opacity"));
  assert.deepEqual(dimmed(), [undefined, undefined, 0.5]);
  assert.equal(colorOf(view.tree(), "1m ago"), "<muted>");
  put({ [SESSION]: [passed(12, 34), MINUTE], [FILE]: [usage(), 0] });
  await view.advance(30_000);
  assert.deepEqual(["5h", "Week", "Fable"].map((label) => rowTexts(view, label)[1]), ["32%", "64%", "78%"]);
  assert.deepEqual(dimmed(), [undefined, undefined, undefined]);
});

test("one file that cannot be read costs none of the values known before", async () => {
  scene({ [SESSION]: [passed(12, 34), MINUTE], [FILE]: [usage(), 2 * MINUTE] });
  const view = mount();
  await view.advance(0);
  put({ [SESSION]: [passed(13, 35), 0], [FILE]: ['{"sessionUsage": 3', 0] });
  await view.advance(30_000);
  assert.deepEqual(["5h", "Week", "Fable"].map((label) => rowTexts(view, label)[1]), ["13%", "35%", "78%"]);
});

test("a limit that the newest files no longer have goes", async () => {
  scene({ [SESSION]: [passed(12, 34), MINUTE], [FILE]: [usage(), 2 * MINUTE] });
  const view = mount();
  await view.advance(0);
  put({ [SESSION]: [passed(13, 35), 0], [FILE]: [usage({ fableUsage: null }), 0] });
  await view.advance(30_000);
  assert.equal(view.find("limit:claude:Fable"), null);
});

test("without values the block takes no room, until there are some", async () => {
  for (const files of [{}, { [FILE]: ["{}", 0] }]) {
    scene(files);
    const view = mount();
    await view.advance(0);
    await view.resize(240);
    assert.deepEqual(texts(view.tree()), []);
    assert.deepEqual(resizes(), [{ id: "usage", px: 0 }]);
    host.layout = layoutWith(block(0));
    put({ [SESSION]: [passed(12, 34), 0] });
    await view.advance(30_000);
    assert.equal(rowTexts(view, "5h")[1], "12%");
    assert.deepEqual(resizes(), [{ id: "usage", px: 0 }, { id: "usage", px: 102 }]);
  }
});

test("values that cannot be read are said to be", async () => {
  scene({ [FILE]: ["{", 0] });
  const view = mount();
  await view.advance(0);
  assert.deepEqual(texts(view.tree()), ["Usage", "Claude Code", "The usage data could not be read."]);
});

test("a first read that failed gives way to the next one", async () => {
  scene({ [FILE]: ["{", 0] });
  const view = mount();
  await view.advance(0);
  put({ [FILE]: [usage(), 0] });
  await view.advance(30_000);
  assert.equal(rowTexts(view, "5h")[1], "32%");
});

test("the file is read every 30 seconds, one read at a time", async () => {
  scene();
  const view = mount();
  await view.advance(MINUTE);
  assert.equal(host.execs.length, 3);
  let answer;
  host.sh = () => new Promise((resolve) => {
    answer = resolve;
  });
  await view.advance(2 * MINUTE);
  assert.equal(host.execs.length, 4);
  answer(ok(""));
  await view.advance(30_000);
  assert.equal(host.execs.length, 5);
});

test("nothing is read while the window is hidden, and at once when it is back", async () => {
  scene();
  const view = mount();
  await view.advance(0);
  host.window = { visible: false };
  host.changed();
  await view.advance(5 * MINUTE);
  assert.equal(host.execs.length, 1);
  host.window = { visible: true };
  host.changed();
  await view.advance(0);
  assert.equal(host.execs.length, 2);
  assert.ok(texts(view.tree()).includes("7m ago"));
});

test("the block is drawn again only when it reads differently", async () => {
  scene({ [FILE]: [usage(), 0] });
  const view = mount();
  await view.advance(0);
  const before = view.renders();
  await view.advance(30_000);
  assert.equal(view.renders(), before + 1, "the time left went down a minute");
  await view.advance(29_000);
  assert.equal(view.renders(), before + 1);
});

test("a narrow sidebar shows the icon, the 5h share and a dot for another critical limit", async () => {
  scene({ [FILE]: [usage({ fableUsage: 95 }), 0] });
  const view = mount();
  await view.advance(0);
  await view.resize(48);
  assert.deepEqual(texts(view.tree()), ["32%", "5h"]);
  const rail = view.find("rail:claude");
  assert.equal(below(rail).find((el) => el.kind === "image").src, "icons/claude.svg");
  assert.ok(view.find("dot:claude"));
  assert.match(arg(rail, "tooltip"), /^Claude Code, Just now\n5h: 32%.*\nWeek: 64%.*\nFable: 95%/);
  put({ [FILE]: [usage(), 0] });
  await view.advance(30_000);
  assert.equal(view.find("dot:claude"), null);
});

test("a sidebar with little room drops the time left", async () => {
  scene();
  const view = mount();
  await view.advance(0);
  await view.resize(180);
  assert.deepEqual(rowTexts(view, "5h"), ["5h", "32%"]);
  await view.resize(240);
  assert.deepEqual(rowTexts(view, "5h"), ["5h", "32%", "2h 41m"]);
});

test("the block takes the height of what it shows, and asks once", async () => {
  scene();
  const view = mount();
  await view.advance(0);
  await view.resize(240);
  assert.deepEqual(resizes(), []);
  await view.resize(150);
  assert.deepEqual(resizes(), [{ id: "usage", px: 72 }]);
  host.changed();
  await view.advance(MINUTE);
  assert.deepEqual(resizes(), [{ id: "usage", px: 72 }]);
  host.layout = layoutWith(block(72));
  await view.resize(240);
  assert.deepEqual(resizes(), [{ id: "usage", px: 72 }, { id: "usage", px: 122 }]);
});

test("a height that Herdr forgets is asked for again", async () => {
  scene({ [FILE]: [usage({ fableUsage: null }), 0] });
  const view = mount();
  await view.advance(0);
  await view.resize(240);
  host.layout = layoutWith(block(102));
  host.changed();
  await view.advance(0);
  host.layout = layoutWith(block(122));
  host.changed();
  await view.advance(0);
  assert.deepEqual(resizes(), [{ id: "usage", px: 102 }, { id: "usage", px: 102 }]);
});

test("the width is measured before zoom", async () => {
  scene();
  host.settings = { zoom: 1.5 };
  const view = mount();
  await view.advance(0);
  await view.resize(225);
  assert.deepEqual(resizes(), [{ id: "usage", px: 72 }]);
});

test("a copy that is not the layout's block leaves that block's height alone", async () => {
  scene();
  host.props = undefined;
  const view = mount();
  await view.advance(0);
  await view.resize(150);
  assert.deepEqual(resizes(), []);
});

test("the height is not touched before the limits are known", async () => {
  scene({ [FILE]: [usage({ fableUsage: null }), 0] }, layoutWith(block(102)));
  const listing = host.sh;
  let answer;
  host.sh = () => new Promise((resolve) => {
    answer = resolve;
  });
  const view = mount();
  await view.resize(240);
  assert.deepEqual(resizes(), []);
  answer(await listing());
  await view.advance(0);
  assert.deepEqual(rowTexts(view, "Week"), ["Week", "64%", "3d 6h"]);
  assert.deepEqual(resizes(), []);
});

test("a block the layout gives no height of its own is left alone", async () => {
  for (const layout of [layoutWith(), layoutWith({ id: "usage", type: "block", content: { mod: "usage" } }), null]) {
    scene(undefined, layout);
    const view = mount();
    await view.advance(0);
    await view.resize(150);
    assert.deepEqual(resizes(), []);
  }
});
