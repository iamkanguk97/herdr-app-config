import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host, reset, run } from "../fake/herdr.js";
import { ids } from "../fake/todo.js";
import { space, list } from "../space-groups/fixtures.js";
import {
  APP, OTHER, repo, tabs, pane, projectFile, doneAt, fileOf, APP_SPACE, start, words, read, styleOf, within, fieldIn, rowTexts, type, enter, at, timed, twice,
} from "./panel.js";

beforeEach(() => {
  reset({});
  localStorage.clear();
  at(12, 30, 14, 32);
});

const REVIEW = timed("review", "2026-12-30 10:00-11:00");
const PANEL = timed("panel", "2026-12-30 14:00-15:30");
const README = timed("readme", "2026-12-30 16:00-17:00");
const BOARD = () => ({
  "app.md": projectFile(APP, "- [ ] install", README, timed("tidy", "2026-12-30 20:00-20:30"), PANEL, REVIEW, timed("notes", "2026-12-31 10:00-11:00"), timed("weekly", "2027-01-04 09:30-10:00"), doneAt("old", 9)),
});
const colorOf = (m, id) => styleOf(m.find(id), "text_color");
const has = (el, name) => el.calls.some(([key]) => key === name);
const parts = (m) => within(m.find("strip"), (el) => el.calls.some(([key]) => key === "bg"));

test("the panel goes from Today over Upcoming and Anytime to Done, rows in the order of the day", async () => {
  const m = await start({ files: BOARD() });
  const marks = ids(m.tree()).filter((id) => /^(today-head|strip|item-\d+|upcoming-head|day-\d+|anytime-head|done-head)$/.test(id));
  assert.deepEqual(marks, [
    "today-head", "strip", "item-0", "item-1", "item-2", "item-3", "upcoming-head", "day-0", "item-4", "day-1", "item-5", "anytime-head", "item-6", "done-head",
  ]);
  assert.equal(read(m, "today-head"), "Today Wed, Dec 30 4h planned");
  assert.deepEqual(rowTexts(m, "item"), [
    "10:00–11:00 review late", "14:00–15:30 panel 58m left", "16:00–17:00 readme 1h", "20:00–20:30 tidy 30m", "10:00–11:00 notes 1h", "09:30–10:00 weekly 30m", "install",
  ]);
  assert.equal(read(m, "upcoming-head"), "Upcoming 2");
  assert.deepEqual([read(m, "day-0"), read(m, "day-1")], ["Tomorrow Thu, Dec 31", "Mon, Jan 4"]);
  assert.equal(read(m, "anytime-head"), "Anytime");
  assert.equal(read(m, "open-count"), "7 open");
  assert.equal(read(m, "tab-project"), "app 7");
});

test("a section with no rows has no head", async () => {
  const m = await start({ files: { "app.md": projectFile(APP, "- [ ] install") } });
  for (const id of ["today-head", "strip", "upcoming-head", "done-head"]) assert.equal(m.find(id), null, id);
  assert.notEqual(m.find("anytime-head"), null);
  const timedOnly = await start({ files: { "app.md": projectFile(APP, README) } });
  assert.equal(timedOnly.find("anytime-head"), null);
});

test("the row in progress is tinted and bold, a late one has its time in the warning color, the others are plain", async () => {
  host.theme = { accent: "#82c3ee" };
  const m = await start({ files: BOARD() });
  assert.equal(styleOf(m.find("item-1"), "bg"), "#82c3ee24");
  assert.deepEqual([has(m.find("time-1"), "font_semibold"), has(m.find("text-1"), "font_semibold"), colorOf(m, "time-1")], [true, true, "#82c3ee"]);
  assert.deepEqual([styleOf(m.find("item-0"), "bg"), has(m.find("text-0"), "font_semibold"), colorOf(m, "time-0")], [undefined, false, "<blocked>"]);
  assert.deepEqual([styleOf(m.find("item-2"), "bg"), colorOf(m, "time-2")], [undefined, "<muted>"]);
});

test("the strip draws a block for each to-do and a mark for now", async () => {
  host.theme = { accent: "#82c3ee", foreground: "#eeeeef" };
  const m = await start({ files: BOARD() });
  const drawn = parts(m).map((el) => [styleOf(el, "bg"), styleOf(el, "left"), styleOf(el, "w")]);
  assert.deepEqual(drawn, [
    ["<raised>", 0, undefined], ["<blocked>", "15.38%", "7.69%"], ["#82c3ee", "46.15%", "11.54%"], ["#eeeeef6b", "61.54%", "7.69%"], ["#eeeeef6b", "92.31%", "3.85%"],
    ["#eeeeef", "50.26%", 2],
  ]);
  assert.deepEqual(words(m.find("strip")), ["9", "12", "15", "18", "21"]);
  assert.equal(m.find("overlap"), null);
});

test("an overlap is drawn thicker in the warning color and told in a line under the strip", async () => {
  const m = await start({ files: { "app.md": projectFile(APP, README, timed("call", "2026-12-30 16:30-17:30")) } });
  assert.equal(read(m, "overlap"), "2 to-dos overlap 16:30–17:00");
  assert.equal(colorOf(m, "overlap"), "<blocked>");
  const [thick] = parts(m).filter((el) => styleOf(el, "bg") === "<blocked>");
  assert.equal(styleOf(thick, "h"), 10);
  assert.equal(read(m, "today-head"), "Today Wed, Dec 30 1h 30m planned");
});

test("with only to-dos left from passed days, Today has its head and rows but no strip and no plan", async () => {
  const m = await start({ files: { "app.md": projectFile(APP, timed("review", "2026-12-29 16:00-17:00")) } });
  assert.equal(read(m, "today-head"), "Today Wed, Dec 30");
  assert.equal(m.find("strip"), null);
  assert.deepEqual(rowTexts(m, "item"), ["Dec 29 review late"]);
  assert.equal(styleOf(m.find("item-0"), "tooltip"), "Tue, Dec 29 16:00–17:00 · review");
});

test("a finished to-do shows no time, and has it again once it is opened", async () => {
  const m = await start({ files: { "app.md": projectFile(APP, README) } });
  await m.fire("tick-0", "on_click");
  assert.deepEqual(rowTexts(m, "done"), ["readme"]);
  assert.match(fileOf("app.md"), /- \[x\] readme <!-- at: 2026-12-30 16:00-17:00 --> <!-- done: [^>]+ -->\n/);
  await m.fire("untick-0", "on_click");
  assert.equal(fileOf("app.md"), projectFile(APP, README));
  assert.deepEqual(rowTexts(m, "item"), ["16:00–17:00 readme 1h"]);
});

test("Upcoming folds, still counts, and stays folded after a restart", async () => {
  const m = await start({ files: BOARD() });
  await m.fire("fold-upcoming", "on_click");
  assert.equal(read(m, "upcoming-head"), "Upcoming 2");
  assert.equal(m.find("day-0"), null);
  assert.deepEqual(rowTexts(m, "item").at(-1), "install");
  assert.equal(read(m, "open-count"), "7 open");
  assert.equal(localStorage.getItem("todo.upcoming"), "1");
  const again = await start({ files: BOARD() });
  assert.equal(again.find("day-0"), null);
  await again.fire("fold-upcoming", "on_click");
  assert.notEqual(again.find("day-0"), null);
  assert.equal(localStorage.getItem("todo.upcoming"), "0");
});

test("All mixes the projects by time with each row's project at its end, and groups only what has no time", async () => {
  const m = await start({
    files: {
      "app.md": projectFile(APP, "- [ ] install", REVIEW, PANEL, README, "- [ ] icons"),
      "other.md": projectFile(OTHER, "- [ ] logs", timed("api", "2026-12-30 15:30-16:00")),
    },
  });
  await m.fire("tab-all", "on_click");
  assert.deepEqual(rowTexts(m, "item"), [
    "10:00–11:00 review late app", "14:00–15:30 panel 58m left app", "15:30–16:00 api other", "16:00–17:00 readme app", "install", "icons", "logs",
  ]);
  assert.deepEqual([read(m, "group-0"), read(m, "group-1"), m.find("group-2")], ["app 2", "other 1", null]);
  assert.equal(read(m, "today-head"), "Today Wed, Dec 30 4h planned");
});

test("in All the add field says which project a to-do goes to, and keeps what was typed when the tab changes", async () => {
  const m = await start({ files: BOARD() });
  const first = await type(m, "half a thought");
  first.focus();
  await m.advance(0);
  assert.equal(first.placeholder, "Add a to-do");
  await m.fire("tab-all", "on_click");
  await m.advance(0);
  const field = fieldIn(m, "add");
  assert.deepEqual([field.placeholder, field.value()], ["Add a to-do to app", "half a thought"]);
  assert.equal(host.typing, field);
  await m.advance(0);
  assert.equal(first.released, true);
  await enter(m, "in the new field");
  assert.match(fileOf("app.md"), /- \[ \] in the new field\n$/);
  await m.fire("tab-project", "on_click");
  await m.advance(0);
  assert.equal(fieldIn(m, "add").placeholder, "Add a to-do");
});

test("a list with nothing in it says how to begin", async () => {
  const m = await start({ files: { "other.md": projectFile(OTHER, "- [ ] logs") } });
  assert.equal(read(m, "empty"), "Nothing to do in app Type a to-do and press Enter. End it with @9-13 to plan when you will do it.");
  assert.equal(m.find("hint"), null);
});

test("under an empty field an example shows how to give a time and the project's name", async () => {
  const m = await start({
    files: { "My-App.md": "# My App\n<!-- space: w7 -->\n\n- [ ] a\n" },
    spaces: list(space("w7", { name: "My App", active: true, tabs: tabs("t1") })), panes: [pane("t1", "/workspace")], git: {},
  });
  assert.equal(read(m, "hint"), "e.g. Fix login @9-13 #my-app");
  await type(m, "F");
  assert.equal(m.find("hint"), null);
});

test("a time typed with a to-do is written for today", async () => {
  const m = await start({ files: { "app.md": projectFile(APP, "- [ ] one") } });
  await enter(m, "fix login @22-1:30");
  assert.equal(fileOf("app.md"), projectFile(APP, "- [ ] one", timed("fix login", "2026-12-30 22:00-01:30")));
  await enter(m, "@9-13 already past #app ");
  assert.match(fileOf("app.md"), /- \[ \] already past <!-- at: 2026-12-30 09:00-13:00 -->\n$/);
  assert.deepEqual(rowTexts(m, "item")[0], "09:00–13:00 already past late");
});

test("the panel draws itself again as each minute begins, and only while it is shown", async () => {
  at(12, 30, 15, 28);
  const m = await start({ files: { "app.md": projectFile(APP, PANEL) } });
  await m.advance(20_000);
  assert.deepEqual(rowTexts(m, "item"), ["14:00–15:30 panel 2m left"]);
  await m.advance(40_000);
  assert.deepEqual(rowTexts(m, "item"), ["14:00–15:30 panel 1m left"]);
  await m.advance(60_000);
  assert.deepEqual(rowTexts(m, "item"), ["14:00–15:30 panel late"]);
  run("layout.hide", { id: "todo" });
  await m.advance(0);
  const drawn = m.view.renders;
  await m.advance(10 * 60_000);
  assert.equal(m.view.renders, drawn);
});

test("the minute clock also stops while the window is not on screen, and the time is right when it is again", async () => {
  at(12, 30, 15, 28);
  const m = await start({ files: { "app.md": projectFile(APP, PANEL) } });
  host.window = { visible: false, active: false };
  host.changed();
  await m.advance(0);
  const drawn = m.view.renders;
  await m.advance(60_000);
  assert.equal(m.view.renders, drawn);
  host.window = { visible: true, active: true };
  host.changed();
  await m.advance(0);
  assert.deepEqual(rowTexts(m, "item"), ["14:00–15:30 panel 1m left"]);
  await m.advance(60_000);
  assert.deepEqual(rowTexts(m, "item"), ["14:00–15:30 panel late"]);
});

test("left open over midnight, the panel moves tomorrow's to-dos into Today and writes nothing", async () => {
  at(12, 30, 23, 59);
  const m = await start({ files: { "app.md": projectFile(APP, timed("night", "2026-12-30 22:00-01:30"), timed("notes", "2026-12-31 10:00-11:00"), README) } });
  assert.deepEqual(rowTexts(m, "item"), ["16:00–17:00 readme late", "22:00–01:30 night 1h 31m left", "10:00–11:00 notes 1h"]);
  await m.advance(60_000);
  assert.equal(read(m, "today-head"), "Today Thu, Dec 31 2h 30m planned");
  assert.equal(m.find("upcoming-head"), null);
  assert.deepEqual(rowTexts(m, "item"), ["Dec 30 readme late", "22:00–01:30 night 1h 30m left", "10:00–11:00 notes 1h"]);
  assert.deepEqual(host.fileWrites, []);
});

test("an edit of the text alone leaves the time in the file", async () => {
  const m = await start({ files: { "app.md": projectFile(APP, README) } });
  await twice(m, "text-0");
  await enter(m, "readme, again", "edit");
  assert.equal(fileOf("app.md"), projectFile(APP, timed("readme, again", "2026-12-30 16:00-17:00")));
});

test("under herdr-app check no clock runs", async () => {
  const m = await start({ files: BOARD(), before: () => { host.checking = true; } });
  const drawn = m.view.renders;
  await m.advance(120_000);
  assert.equal(m.view.renders, drawn);
});

test("lengths, hours and the example are written in muted: dim is under 4.5:1 on the panel in the seasonal themes", async () => {
  const m = await start({ files: BOARD() });
  const toneOf = (text) => within(m.tree(), (el) => el.kids.length === 1 && el.kids[0] === text).map((el) => styleOf(el, "text_color"));
  assert.deepEqual([...new Set([...toneOf("1h"), ...toneOf("30m"), ...toneOf("12"), ...toneOf("21")])], ["<muted>"]);
  assert.equal(within(m.find("hint"), (el) => styleOf(el, "text_color") === "<dim>").length, 0);
});

test("in a light theme the row in progress has its time in the text color, where the accent would be too faint", async () => {
  host.theme = { accent: "#bf397c", chrome: "#ecedec", foreground: "#17191c" };
  const m = await start({ files: BOARD() });
  assert.equal(colorOf(m, "time-1"), "#17191c");
  assert.equal(styleOf(m.find("item-1"), "bg"), "#bf397c24");
  assert.equal(styleOf(within(m.find("item-1"), (el) => el.kids[0] === "58m left")[0], "text_color"), "#17191c");
});
