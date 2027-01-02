// What the panel's tests share: a Herdr with one repository in view, and ways to read and work the panel.
import { host } from "../fake/herdr.js";
import { mount, ids, setNow } from "../fake/todo.js";
import { stamp } from "../../mods/todo/file.js";
import { space, list } from "../space-groups/fixtures.js";

export const DIR = "/home/me/.local/share/herdr-todo";
export const APP = "/dev/app";
export const OTHER = "/dev/other";
export const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
export const repo = (root) => ({ common: ok(`${root}/.git\n`), toplevel: ok(`${root}\n`) });
export const tabs = (...names) => names.map((id) => ({ id }));
export const pane = (tab, cwd) => ({ pane: `p-${tab}`, tab, terminal: `term-${tab}`, cwd });
export const projectFile = (folder, ...lines) => [`# ${folder.slice(folder.lastIndexOf("/") + 1)}`, `<!-- project: ${folder} -->`, "", ...lines, ""].join("\n");
export const doneAt = (text, hour) => `- [x] ${text} <!-- done: 2026-12-30T${String(hour).padStart(2, "0")}:00:00+09:00 -->`;
export const path = (name) => `${DIR}/${name}`;
export const fileOf = (name) => host.files[path(name)];
export const nowStamp = () => stamp(Date.now(), new Date(Date.now()).getTimezoneOffset());

export const tree = (hidden) => ({
  id: "root", type: "row",
  children: [{ id: "work", type: "column", children: [{ id: "main", type: "block" }] }, { id: "todo", type: "block", hidden }],
});

export const APP_SPACE = () => space("w1", { name: "app", active: true, tabs: tabs("t1") });
export const TWO_FILES = () => ({
  "app.md": projectFile(APP, "- [ ] one", "- [ ] two", doneAt("old", 9)),
  "other.md": projectFile(OTHER, "- [ ] elsewhere", doneAt("their old", 10)),
});

export async function start({ files = {}, spaces = list(APP_SPACE()), panes = [pane("t1", APP)], git = { [APP]: repo(APP) }, hidden = false, before } = {}) {
  host.files = Object.fromEntries(Object.entries(files).map(([name, text]) => [path(name), text]));
  host.spaces = spaces;
  host.panes = panes;
  host.git = git;
  host.layout = tree(hidden);
  before?.();
  const m = mount();
  await m.advance(0);
  return m;
}

export const words = (el) => (typeof el === "string" ? [el] : el ? el.kids.flatMap(words) : []);
export const read = (m, id) => words(m.find(id)).join(" ");
export const styleOf = (el, key) => el.calls.find(([name]) => name === key)?.[1];
export const within = (el, test) => (!el || typeof el !== "object" ? [] : [...(test(el) ? [el] : []), ...el.kids.flatMap((kid) => within(kid, test))]);
export const fieldIn = (m, id) => within(m.find(id), (el) => el.kind === "input")[0].src;
export const rowTexts = (m, prefix) => ids(m.tree()).filter((id) => new RegExp(`^${prefix}-\\d+$`).test(id)).map((id) => read(m, id));

export async function type(m, text, id = "add") {
  const field = fieldIn(m, id);
  field.set_value(text);
  field.emit("change", m.cx);
  await m.advance(0);
  return field;
}

export async function submit(m, id = "add") {
  const field = fieldIn(m, id);
  field.emit("submit", m.cx);
  await m.advance(0);
  return field;
}

export async function enter(m, text, id = "add") {
  await type(m, text, id);
  return submit(m, id);
}

// A key as the element around the field hears it.
export async function key(m, keystroke, id = "add") {
  await m.fire(id, "on_key_down", { keystroke });
  await m.advance(0);
}

export const handler = (m, id, name) => m.find(id).calls.find(([key]) => key === name).at(-1);

// The local time a test runs at, whatever zone the computer is in.
export const at = (month, date, hours, minutes = 0, year = 2026) => setNow(new Date(year, month - 1, date, hours, minutes).getTime());
export const timed = (text, when) => `- [ ] ${text} <!-- at: ${when} -->`;

// Two presses at one spot, as Herdr counts them.
export async function twice(m, id) {
  await m.fire(id, "on_mouse_down", "left", { click_count: 1 });
  await m.fire(id, "on_mouse_down", "left", { click_count: 2 });
}
