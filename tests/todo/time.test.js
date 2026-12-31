import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { host, reset, run } from "../fake/herdr.js";
import { space, list } from "../space-groups/fixtures.js";
import { dayOf } from "../../mods/todo/when.js";
import { APP, OTHER, repo, tabs, pane, projectFile, path, fileOf, start, read, styleOf, within, fieldIn, rowTexts, type, enter, submit, key, handler, at, timed, twice } from "./panel.js";

beforeEach(() => {
  reset({});
  localStorage.clear();
  at(12, 30, 14, 32);
});

const REVIEW = timed("review", "2026-12-30 10:00-11:00");
const PANEL = timed("panel", "2026-12-30 14:00-15:30");
const README = timed("readme", "2026-12-30 16:00-17:00");
const TIDY = timed("tidy", "2026-12-30 20:00-20:30");
const BOARD = (...more) => ({ "app.md": projectFile(APP, REVIEW, PANEL, README, TIDY, ...more) });
const last = () => fileOf("app.md").trimEnd().split("\n").at(-1);
const values = (m) => [fieldIn(m, "start").value(), fieldIn(m, "end").value()];
const open = async (m) => {
  await m.fire("clock", "on_click");
  await m.advance(0);
};
const leave = async (m, id) => {
  fieldIn(m, id).emit("blur", m.cx);
  await m.advance(0);
};
const lit = (m, ...names) => names.filter((id) => styleOf(m.find(id), "bg") === "<selected>");
const status = (m) => [read(m, "status"), styleOf(m.find("status"), "text_color")];

// The chip

test("a typed time shows under the field while the to-do is typed", async () => {
  const m = await start({ files: BOARD() });
  assert.equal(m.find("chip"), null);
  await type(m, "readme @16-17 #app ");
  assert.equal(read(m, "chip"), "Today 16:00–17:00 1h");
  await type(m, "readme @16-");
  assert.equal(m.find("chip"), null);
});

test("the chip's cross keeps the word as text until the word is changed", async () => {
  const m = await start({ files: BOARD() });
  await type(m, "meet @16-17");
  await m.fire("chip-x", "on_click");
  assert.equal(m.find("chip"), null);
  await type(m, "meet @16-17 #app ");
  assert.equal(m.find("chip"), null);
  await type(m, "meet @16-18");
  assert.equal(read(m, "chip"), "Today 16:00–18:00 2h");
  await type(m, "meet @16-17");
  assert.equal(read(m, "chip"), "Today 16:00–17:00 1h");
  await m.fire("chip-x", "on_click");
  await submit(m);
  assert.equal(last(), "- [ ] meet @16-17");
});

test("a word kept as text in one to-do is read again in the next", async () => {
  const m = await start({ files: BOARD() });
  await type(m, "meet @16-17");
  await m.fire("chip-x", "on_click");
  await submit(m);
  await enter(m, "again @16-17");
  assert.equal(last(), timed("again", "2026-12-30 16:00-17:00"));
});

// The clock icon

test("the clock icon opens the controls at the first free hour, and closing them leaves it as a chip", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  assert.deepEqual(values(m), ["17:00", "18:00"]);
  assert.deepEqual([read(m, "length"), m.find("chip")], ["1h", null]);
  assert.deepEqual(lit(m, "day-today", "day-tomorrow", "day-pick", "length-30", "length-60", "length-90", "length-120"), ["day-today", "length-60"]);
  assert.deepEqual(status(m), ["Drag the ends of the bar, or press ↑ ↓ in a field", "<muted>"]);
  await open(m);
  assert.equal(m.find("controls"), null);
  assert.equal(read(m, "chip"), "Today 17:00–18:00 1h");
  await enter(m, "notes");
  assert.equal(last(), timed("notes", "2026-12-30 17:00-18:00"));
  assert.equal(m.find("chip"), null);
});

test("Esc in the controls, and a press outside, close only the controls", async () => {
  const m = await start({ files: BOARD() });
  await type(m, "notes");
  await open(m);
  fieldIn(m, "start").focus();
  await key(m, "escape", "start");
  assert.equal(m.find("controls"), null);
  assert.equal(host.typing, fieldIn(m, "add"));
  assert.equal(read(m, "chip"), "Today 17:00–18:00 1h");
  await open(m);
  await m.fire("add", "on_mouse_down_out", {});
  assert.equal(m.find("controls"), null);
  assert.equal(read(m, "chip"), "Today 17:00–18:00 1h");
  assert.equal(fieldIn(m, "add").value(), "notes");
  await m.fire("chip-x", "on_click");
  assert.equal(m.find("chip"), null);
});

test("No time removes the time and closes the controls, a typed time included", async () => {
  const m = await start({ files: BOARD() });
  await type(m, "notes");
  await open(m);
  await m.fire("no-time", "on_click");
  assert.deepEqual([m.find("controls"), m.find("chip")], [null, null]);
  await type(m, "notes @9-13");
  await open(m);
  await m.fire("no-time", "on_click");
  assert.equal(fieldIn(m, "add").value(), "notes ");
  await submit(m);
  assert.equal(last(), "- [ ] notes");
});

test("Start keeps the length, End changes it, and one before the start is on the next day", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  await enter(m, "930", "start");
  assert.deepEqual(values(m), ["09:30", "10:30"]);
  await enter(m, "12", "end");
  assert.deepEqual([values(m), read(m, "length")], [["09:30", "12:00"], "2h 30m"]);
  await enter(m, "1:30", "end");
  assert.equal(read(m, "length"), "16h · ends next day");
  assert.deepEqual(host.fileWrites, []);
});

test("the arrows move a field by 15 minutes", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  await key(m, "up", "start");
  assert.deepEqual(values(m), ["17:15", "18:15"]);
  await key(m, "down", "end");
  assert.deepEqual(values(m), ["17:15", "18:00"]);
  await type(m, "9", "start");
  await key(m, "up", "start");
  assert.deepEqual(values(m), ["09:15", "10:00"]);
});

test("a length moves the end, and a day moves the to-do", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  await m.fire("length-90", "on_click");
  assert.deepEqual([values(m), lit(m, "length-60", "length-90")], [["17:00", "18:30"], ["length-90"]]);
  await m.fire("day-tomorrow", "on_click");
  await open(m);
  assert.equal(read(m, "chip"), "Tomorrow 17:00–18:30 1h 30m");
  await enter(m, "notes");
  assert.equal(last(), timed("notes", "2026-12-31 17:00-18:30"));
});

test("Pick a day opens a month, where no day before today can be picked", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  assert.equal(m.find("month"), null);
  await m.fire("day-pick", "on_click");
  assert.equal(read(m, "month-name"), "Dec 2026");
  const clickable = (id) => m.find(id).calls.some(([name]) => name === "on_click");
  assert.deepEqual([clickable(`date-${dayOf(2026, 12, 29)}`), clickable(`date-${dayOf(2026, 12, 30)}`), clickable("month-back")], [false, true, false]);
  await m.fire("month-on", "on_click");
  assert.deepEqual([read(m, "month-name"), clickable("month-back")], ["Jan 2027", true]);
  await m.fire(`date-${dayOf(2027, 1, 4)}`, "on_click");
  assert.equal(m.find("month"), null);
  assert.deepEqual([read(m, "day-pick"), lit(m, "day-today", "day-tomorrow", "day-pick")], ["Mon, Jan 4", ["day-pick"]]);
  await m.fire("day-today", "on_click");
  assert.equal(read(m, "day-pick"), "Pick a day");
});

test("a field that holds no time says so and goes back to the last good time", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  await type(m, "noon", "start");
  await leave(m, "start");
  assert.deepEqual(status(m), ["Start: type a time like 9:30 or 14", "<ansi1>"]);
  assert.deepEqual(values(m), ["17:00", "18:00"]);
  await type(m, "1", "end");
  assert.notEqual(status(m)[1], "<ansi1>");
  await enter(m, "17:00", "end");
  assert.deepEqual(status(m), ["Start and end are the same", "<ansi1>"]);
  assert.deepEqual(values(m), ["17:00", "18:00"]);
});

test("a time over another to-do's is allowed, and the line says which", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  await enter(m, "16:30", "start");
  assert.deepEqual(status(m), ["Overlaps readme 16:00–17:00", "<blocked>"]);
  await enter(m, "14", "start");
  await enter(m, "17", "end");
  assert.deepEqual(status(m), ["Overlaps 2 to-dos", "<blocked>"]);
  await type(m, "busy");
  await submit(m);
  assert.equal(last(), timed("busy", "2026-12-30 14:00-17:00"));
});

test("the controls look at the shown tab's to-dos", async () => {
  const m = await start({ files: { ...BOARD(), "other.md": projectFile(OTHER, timed("theirs", "2026-12-30 17:00-18:00")) } });
  await open(m);
  assert.deepEqual(values(m), ["17:00", "18:00"]);
  await m.fire("no-time", "on_click");
  await m.fire("tab-all", "on_click");
  await m.advance(0);
  await open(m);
  assert.deepEqual(values(m), ["18:00", "19:00"]);
});

test("Enter in Start or End only takes the value, and Enter in the add field adds", async () => {
  const m = await start({ files: BOARD() });
  await type(m, "notes");
  await open(m);
  await enter(m, "19", "start");
  assert.deepEqual(host.fileWrites, []);
  assert.notEqual(m.find("controls"), null);
  await submit(m);
  assert.equal(last(), timed("notes", "2026-12-30 19:00-20:00"));
  assert.equal(m.find("controls"), null);
});

test("Add adds with the time, taking a value still being typed", async () => {
  const m = await start({ files: BOARD() });
  await type(m, "notes");
  await open(m);
  await type(m, "19:30", "end");
  await m.fire("add-now", "on_click");
  await m.advance(0);
  assert.equal(last(), timed("notes", "2026-12-30 17:00-19:30"));
  assert.equal(host.typing, fieldIn(m, "add"));
});

test("Add with a value that is no time adds nothing and says why", async () => {
  const m = await start({ files: BOARD() });
  await type(m, "notes");
  await open(m);
  await type(m, "25", "end");
  await m.fire("add-now", "on_click");
  assert.deepEqual(host.fileWrites, []);
  assert.deepEqual(status(m), ["End: type a time like 15:30", "<ansi1>"]);
  await m.fire("add-now", "on_click");
  await m.advance(0);
  assert.equal(last(), timed("notes", "2026-12-30 17:00-18:00"));
});

test("Add with no to-do typed asks for one and keeps the time", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  await m.fire("add-now", "on_click");
  assert.deepEqual(host.fileWrites, []);
  assert.equal(read(m, "note"), "Type a to-do first");
  assert.notEqual(m.find("controls"), null);
});

test("the controls start from a typed time, and a change in them takes the word out of the text", async () => {
  const m = await start({ files: BOARD() });
  const field = await type(m, "notes @9-13 #app ");
  await open(m);
  assert.deepEqual(values(m), ["09:00", "13:00"]);
  assert.equal(field.value(), "notes @9-13 #app ");
  await key(m, "up", "end");
  assert.equal(field.value(), "notes #app ");
  await m.fire("day-tomorrow", "on_click");
  await open(m);
  assert.equal(read(m, "chip"), "Tomorrow 09:00–13:15 4h 15m");
});

test("a time typed after the controls set one takes over, for today", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  await m.fire("day-tomorrow", "on_click");
  await type(m, "notes @9-13");
  assert.deepEqual([values(m), lit(m, "day-today", "day-tomorrow")], [["09:00", "13:00"], ["day-today"]]);
  await submit(m);
  assert.equal(last(), timed("notes", "2026-12-30 09:00-13:00"));
});

test("a time typed and taken out again while the controls are open stays set", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  await type(m, "notes @9-13");
  await type(m, "notes ");
  assert.deepEqual(values(m), ["09:00", "13:00"]);
  await submit(m);
  assert.equal(last(), timed("notes", "2026-12-30 09:00-13:00"));
});

test("a to-do that was not saved gives back its text and its time", async () => {
  const m = await start({ files: BOARD() });
  let n = 0;
  host.afterRead = (file) => {
    if (file === path("app.md")) host.files[file] += `- [ ] outside ${++n}\n`;
  };
  await type(m, "mine");
  await open(m);
  await m.fire("day-tomorrow", "on_click");
  await submit(m);
  assert.equal(fieldIn(m, "add").value(), "mine");
  assert.equal(read(m, "chip"), "Tomorrow 17:00–18:00 1h");
});

test("the panel going hidden closes the controls and keeps the time", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  fieldIn(m, "end").focus();
  run("layout.hide", { id: "todo" });
  await m.advance(0);
  assert.equal(host.typing, null);
  assert.equal(m.find("controls"), null);
  assert.equal(read(m, "chip"), "Today 17:00–18:00 1h");
});

test("the fields of closed controls are freed once they are no longer drawn", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  const fields = [fieldIn(m, "start"), fieldIn(m, "end")];
  await open(m);
  await m.advance(0);
  assert.deepEqual(fields.map((field) => field.released), [true, true]);
});

// The handles

const move = (m, x, more = {}) => m.fire("bar", "on_window_mouse_move", { pressed_button: "left", local_position: { x, y: 5 }, bounds: { width: 130, height: 38 }, ...more });

test("dragging a handle moves that end by quarters while the bar holds still", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  await move(m, 20);
  assert.deepEqual(values(m), ["17:00", "18:00"]);
  await m.fire("bar-start", "on_mouse_down", "left", { click_count: 1 });
  await move(m, 76.2);
  assert.deepEqual(values(m), ["15:30", "18:00"]);
  await m.fire("bar", "on_window_mouse_up", "left", {});
  await move(m, 20);
  assert.deepEqual(values(m), ["15:30", "18:00"]);
  await m.fire("bar-end", "on_mouse_down", "left", { click_count: 1 });
  await move(m, 145);
  assert.deepEqual(values(m), ["15:30", "22:30"]);
  assert.equal(read(m, "bar"), "9 12 15 18 21");
  await m.fire("bar", "on_window_mouse_up", "left", {});
  assert.equal(styleOf(m.find("bar-end"), "left"), "96.67%");
  await m.fire("bar-end", "on_mouse_down", "left", { click_count: 1 });
  await move(m, 60, { pressed_button: undefined });
  await move(m, 60);
  assert.deepEqual(values(m), ["15:30", "22:30"]);
});

test("the bar shows the day's other to-dos and where they overlap", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  await enter(m, "16:30", "start");
  const colors = within(m.find("bar"), (el) => styleOf(el, "h") === 6 || styleOf(el, "h") === 10).map((el) => [styleOf(el, "bg"), styleOf(el, "h")]);
  assert.deepEqual(colors, [["<raised>", 6], ...Array(4).fill(["<foreground>", 6]), ["<accent>", 6], ["<blocked>", 10]]);
});

// The card

const card = async (m, i) => {
  await m.fire(`time-${i}`, "on_mouse_down", "left", { click_count: 1 });
  await m.advance(0);
};

test("a press on a row's time opens its card in the row's place, and Save writes both the text and the time", async () => {
  const m = await start({ files: BOARD() });
  await card(m, 2);
  assert.equal(fieldIn(m, "edit").value(), "readme");
  assert.deepEqual(values(m), ["16:00", "17:00"]);
  assert.equal(host.typing, fieldIn(m, "edit"));
  assert.deepEqual(rowTexts(m, "item").length, 3);
  await type(m, "readme, twice", "edit");
  await m.fire("length-120", "on_click");
  await m.fire("save", "on_click");
  assert.equal(m.find("edit"), null);
  assert.equal(fileOf("app.md"), projectFile(APP, REVIEW, PANEL, timed("readme, twice", "2026-12-30 16:00-18:00"), TIDY));
  assert.equal(host.fileWrites.length, 1);
});

test("two presses on the text open the same card", async () => {
  const m = await start({ files: BOARD() });
  await twice(m, "text-2");
  assert.deepEqual(values(m), ["16:00", "17:00"]);
});

test("Enter in the text field and a press outside save the card", async () => {
  const m = await start({ files: BOARD() });
  await card(m, 2);
  await key(m, "up", "start");
  await submit(m, "edit");
  assert.match(fileOf("app.md"), /readme <!-- at: 2026-12-30 16:15-17:15 -->/);
  await card(m, 2);
  await type(m, "18", "end");
  await m.fire("edit", "on_mouse_down_out", {});
  assert.match(fileOf("app.md"), /readme <!-- at: 2026-12-30 16:15-18:00 -->/);
});

test("Esc and Cancel leave the to-do as it was", async () => {
  const m = await start({ files: BOARD() });
  await card(m, 2);
  await type(m, "thrown away", "edit");
  await key(m, "up", "start");
  await key(m, "escape", "start");
  assert.equal(m.find("edit"), null);
  await card(m, 2);
  await m.fire("day-tomorrow", "on_click");
  await m.fire("cancel", "on_click");
  assert.equal(m.find("edit"), null);
  assert.deepEqual(host.fileWrites, []);
});

test("going from the text to a time field keeps the card open, and nothing changed writes nothing", async () => {
  const m = await start({ files: BOARD() });
  await card(m, 2);
  fieldIn(m, "start").focus();
  await m.advance(0);
  assert.notEqual(m.find("edit"), null);
  await enter(m, "16", "start");
  assert.notEqual(m.find("edit"), null);
  await m.fire("save", "on_click");
  assert.deepEqual(host.fileWrites, []);
});

test("a bad value holds back Save once, and a press outside saves the last good time", async () => {
  const m = await start({ files: BOARD() });
  await card(m, 2);
  await type(m, "changed", "edit");
  await type(m, "25", "end");
  await m.fire("save", "on_click");
  assert.deepEqual(status(m), ["End: type a time like 15:30", "<ansi1>"]);
  assert.deepEqual(host.fileWrites, []);
  await type(m, "25", "end");
  await m.fire("edit", "on_mouse_down_out", {});
  assert.match(fileOf("app.md"), /- \[ \] changed <!-- at: 2026-12-30 16:00-17:00 -->/);
});

test("Remove time saves at once, with a changed text, and the to-do goes to Anytime", async () => {
  const m = await start({ files: BOARD() });
  await card(m, 2);
  await type(m, "readme, later", "edit");
  await m.fire("remove-time", "on_click");
  assert.equal(m.find("edit"), null);
  assert.match(fileOf("app.md"), /\n- \[ \] readme, later\n/);
  assert.equal(rowTexts(m, "item").at(-1), "readme, later");
});

test("an emptied text keeps the old one, and the new time is still saved", async () => {
  const m = await start({ files: BOARD() });
  await card(m, 2);
  await type(m, " ", "edit");
  await key(m, "up", "end");
  await m.fire("save", "on_click");
  assert.match(fileOf("app.md"), /- \[ \] readme <!-- at: 2026-12-30 16:00-17:15 -->/);
});

test("the card of a to-do with no time is its text and Set a time, which opens the controls", async () => {
  const m = await start({ files: BOARD("- [ ] install") });
  await twice(m, "text-4");
  assert.deepEqual([m.find("start"), m.find("save"), read(m, "set-time")], [null, null, "Set a time"]);
  await m.fire("set-time", "on_click");
  assert.deepEqual(values(m), ["17:00", "18:00"]);
  await m.fire("save", "on_click");
  assert.equal(last(), timed("install", "2026-12-30 17:00-18:00"));
});

test("a clock on an untimed row under the pointer opens its card with the controls", async () => {
  const m = await start({ files: BOARD("- [ ] install") });
  assert.equal(m.find("clock-4"), null);
  await m.fire("item-4", "on_hover", true);
  await m.fire("clock-4", "on_mouse_down", "left", { click_count: 1 });
  assert.deepEqual([fieldIn(m, "edit").value(), values(m)], ["install", ["17:00", "18:00"]]);
  await m.fire("cancel", "on_click");
  await m.fire("item-2", "on_hover", true);
  assert.equal(m.find("clock-2"), null);
});

test("the card of a passed to-do opens on its own day, and keeps it unless another is chosen", async () => {
  const m = await start({ files: { "app.md": projectFile(APP, timed("review", "2026-12-29 16:00-17:00")) } });
  await card(m, 0);
  assert.deepEqual([read(m, "day-pick"), lit(m, "day-today", "day-tomorrow", "day-pick")], ["Tue, Dec 29", ["day-pick"]]);
  await type(m, "review, late", "edit");
  await m.fire("save", "on_click");
  assert.equal(last(), timed("review, late", "2026-12-29 16:00-17:00"));
  await card(m, 0);
  await m.fire("day-pick", "on_click");
  assert.equal(read(m, "month-name"), "Dec 2026");
  await m.fire("day-today", "on_click");
  await m.fire("save", "on_click");
  assert.equal(last(), timed("review, late", "2026-12-30 16:00-17:00"));
});

test("the card does not count its own to-do as an overlap", async () => {
  const m = await start({ files: BOARD() });
  await card(m, 2);
  assert.equal(status(m)[0], "Drag the ends of the bar, or press ↑ ↓ in a field");
  await enter(m, "15", "start");
  assert.equal(status(m)[0], "Overlaps panel 14:00–15:30");
});

test("a hand-written time note is left as it is when only the text is changed", async () => {
  const m = await start({ files: { "app.md": projectFile(APP, "- [ ] a <!--at:2026-12-30 16:00-17:00-->") } });
  await card(m, 0);
  await enter(m, "b", "edit");
  assert.equal(last(), "- [ ] b <!--at:2026-12-30 16:00-17:00-->");
});

test("a press on another row's time saves the first card and opens the second", async () => {
  const m = await start({ files: BOARD() });
  await card(m, 0);
  await type(m, "review, again", "edit");
  handler(m, "edit", "on_mouse_down_out")({}, m.cx);
  handler(m, "time-1", "on_mouse_down")({ click_count: 1 }, m.cx);
  await m.advance(0);
  assert.match(fileOf("app.md"), /- \[ \] review, again <!-- at: 2026-12-30 10:00-11:00 -->/);
  assert.equal(fieldIn(m, "edit").value(), "panel");
});

test("a card's fields are freed once it is closed", async () => {
  const m = await start({ files: BOARD() });
  await card(m, 2);
  const fields = [fieldIn(m, "edit"), fieldIn(m, "start"), fieldIn(m, "end")];
  await m.fire("cancel", "on_click");
  await m.advance(0);
  assert.deepEqual(fields.map((field) => field.released), [true, true, true]);
});

test("a value still in Start or End is taken before a length or a day is", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  await type(m, "19", "start");
  await m.fire("length-90", "on_click");
  assert.deepEqual(values(m), ["19:00", "20:30"]);
  await type(m, "21", "end");
  await m.fire("day-tomorrow", "on_click");
  await type(m, "22", "end");
  await m.fire("day-pick", "on_click");
  await type(m, "23", "end");
  await m.fire(`date-${dayOf(2026, 12, 30)}`, "on_click");
  await open(m);
  assert.equal(read(m, "chip"), "Today 19:00–23:00 4h");
});

test("a value that is no time holds back a length and a day once", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  for (const id of ["length-90", "day-tomorrow"]) {
    await type(m, "25", "end");
    await m.fire(id, "on_click");
    assert.deepEqual([values(m), status(m)], [["17:00", "18:00"], ["End: type a time like 15:30", "<ansi1>"]], id);
  }
  await m.fire("length-90", "on_click");
  assert.deepEqual(values(m), ["17:00", "18:30"]);
});

test("No time gives the keyboard to the add field", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  fieldIn(m, "start").focus();
  await m.fire("no-time", "on_click");
  await m.advance(0);
  assert.equal(host.typing, fieldIn(m, "add"));
});

test("going to another space with a card open saves what was changed in it", async () => {
  const two = (active) => list(space("w1", { name: "app", active: active === "w1", tabs: tabs("t1") }), space("w2", { name: "other", active: active === "w2", tabs: tabs("t2") }));
  const m = await start({ files: BOARD(), spaces: two("w1"), panes: [pane("t1", APP), pane("t2", OTHER)], git: { [APP]: repo(APP), [OTHER]: repo(OTHER) } });
  await card(m, 2);
  await type(m, "readme, twice", "edit");
  await key(m, "up", "end");
  host.spaces = two("w2");
  host.changed();
  await m.advance(0);
  assert.equal(m.find("edit"), null);
  assert.match(fileOf("app.md"), /- \[ \] readme, twice <!-- at: 2026-12-30 16:00-17:15 -->/);
});

test("the second press of a double press opens no other row's time", async () => {
  const m = await start({ files: BOARD("- [ ] install") });
  await m.fire("text-4", "on_mouse_down", "left", { click_count: 1 });
  await m.fire("time-1", "on_mouse_down", "left", { click_count: 2 });
  await m.advance(0);
  assert.equal(fieldIn(m, "edit").value(), "install");
});

test("a card is brought into view each time it is laid out at another size", async () => {
  const m = await start({ files: BOARD("- [ ] install") });
  const place = () => m.find("rows").kids.findIndex((kid) => kid.calls.some(([name, value]) => name === "id" && value === "edit"));
  await twice(m, "text-4");
  await m.fire("edit", "on_size_change", { width: 356, height: 90 });
  assert.deepEqual(host.scrolled, [place()]);
  await key(m, "escape", "edit");
  await card(m, 1);
  await m.fire("edit", "on_size_change", { width: 356, height: 300 });
  assert.equal(host.scrolled.at(-1), place());
  assert.equal(host.scrolled.length, 2);
});

test("text lines give their height in px, since a bare number is a multiple of the text's size", async () => {
  const m = await start({ files: { "other.md": projectFile(OTHER, "- [ ] a") } });
  await open(m);
  const heights = within(m.tree(), (el) => el.calls.some(([name]) => name === "line_height")).map((el) => styleOf(el, "line_height"));
  assert.deepEqual(heights, ["15px", "18px"]);
});

test("the chips of a line wrap when the panel is too narrow for them", async () => {
  const m = await start({ files: BOARD() });
  await open(m);
  const holder = within(m.find("controls"), (el) => el.kids.some((kid) => kid?.calls?.some(([name, value]) => name === "id" && value === "day-pick")))[0];
  assert.equal(holder.calls.some(([name]) => name === "flex_wrap"), true);
});
