import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import {
  spaces, panes, theme, layout, shared, home, exec, readTextFile, writeTextFile, watchFolder, nextCommand, notify, checking,
} from "herdr";
import { cleanBody, addItem, setDone, editItem, removeItem, clearDone, setTitle, stamp } from "./file.js";
import { parseAdd, suggest, complete } from "./names.js";
import { gitArgs, rootOf, projectsOf, unasked } from "./projects.js";
import { readLists, listFor, rowsOf, shownDone, knownProjects, colorsOf } from "./lists.js";
import { findArgs, readFind, applyChange, createList } from "./store.js";
import { isShown } from "./shown.js";

const MOD = "todo";
const BLOCK = "todo";
const OPENED_KEY = "todo.opened";
const COLORS_KEY = "space.colors";
const TAB_KEY = "todo.tab";
const FOLD_KEY = "todo.folded";
const icon = (name) => `mods/${MOD}/icons/${name}.svg`;
const GIT_TIMEOUT = 5000;
const FIND_TIMEOUT = 5000;
// How long after the button opened the panel the add field still takes the keyboard.
const JUST_OPENED = 2000;
const CONFIRM = 3000;
const MORE = 10;
const RETRY_WATCH = 5000;
// The least time from one read of the folder to the next that a watch brings on.
const LOAD_GAP = 250;
const ROUNDS = 3;
const ROW_H = 28;

const rowId = (row) => `${row.path}\n${row.nth}\n${row.line}`;
const refOf = (row) => ({ line: row.line, nth: row.nth });
const hasList = (project) => project?.kind === "project" || project?.kind === "space";

export default class Todo extends View {
  init(_props, cx) {
    this.dir = `${home()}/.local/share/herdr-todo`;
    this.io = {
      read: (path) => readTextFile(path),
      write: (path, text, expected) => writeTextFile(path, text, expected),
      list: () => exec("find", findArgs(this.dir), { timeout: FIND_TIMEOUT }).then(readFind),
    };
    this.lists = [];
    this.loaded = false;
    this.unlisted = false;
    this.watch = null;
    this.wake = null;
    this.reloadAsked = false;
    this.known = {};
    this.settled = {};
    this.asking = false;
    this.recheck = new Set();
    this.tab = localStorage.getItem(TAB_KEY) === "all" ? "all" : "project";
    this.folded = localStorage.getItem(FOLD_KEY) === "1";
    this.scope = null;
    this.more = 0;
    this.note = null;
    this.noteFor = null;
    this.hovered = null;
    this.editing = null;
    this.confirm = null;
    this.shown = null;
    this.soon = null;
    this.renders = 0;
    this.spent = [];
    this.input = InputState.new({ placeholder: "Add a to-do…" });
    this.input.on("submit", (_e, cx) => this.add(cx));
    this.input.on("change", (_e, cx) => {
      if (this.note !== null && this.input.value() !== this.noteFor) this.note = null;
      cx.notify();
    });
    this.opened = shared(OPENED_KEY);
    this.focusUntil = typeof this.opened === "number" ? this.opened + JUST_OPENED : 0;
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        // Before acting: a loop left over from an older build of this file ends here, at its use of cx.
        cx.notify();
        if (command === "blur") this.letGo(cx);
      }
    });
    cx.spawn((cx) => this.follow(cx));
  }

  // The watch starts before the read, so a change made while reading is not missed.
  async follow(cx) {
    for (;;) {
      this.reloadAsked = false;
      const began = Date.now();
      try {
        this.watch = watchFolder(this.dir);
      } catch {
        this.watch = null;
      }
      const changed = this.watch ? this.watch.then((paths) => paths, () => null) : Promise.resolve(null);
      await this.load(cx);
      const paths = await changed;
      if (this.reloadAsked) continue;
      // Never at once, so this cannot become a busy loop: a watch that reported a change waits out the gap, and
      // one that reported none (the folder cannot be watched yet) is tried again later.
      const wait = Array.isArray(paths) && paths.length > 0 ? LOAD_GAP - (Date.now() - began) : RETRY_WATCH;
      if (wait > 0) await this.pause(cx, wait);
    }
  }

  // A wait that reload() cuts short.
  pause(cx, ms) {
    return new Promise((resolve) => {
      const timer = cx.timer.after(ms, () => this.wake?.());
      this.wake = () => {
        this.wake = null;
        timer.cancel();
        resolve();
      };
    });
  }

  reload() {
    this.reloadAsked = true;
    this.watch?.cancel();
    this.wake?.();
  }

  async load(cx) {
    const names = await this.io.list().catch(() => null);
    this.unlisted = names === null;
    if (names !== null) {
      const files = await Promise.all(names.map(async (file) => {
        const path = `${this.dir}/${file}`;
        try {
          const text = await readTextFile(path);
          return text === null ? null : { file, path, text };
        } catch (e) {
          return { file, path, error: e?.message ?? String(e) };
        }
      }));
      this.lists = readLists(files.filter((file) => file !== null));
      this.loaded = true;
    }
    cx.notify();
  }

  askGit(cx) {
    if (this.asking || (this.recheck.size === 0 && unasked(spaces(), panes(), this.known).length === 0)) return;
    this.asking = true;
    cx.spawn(async (cx) => {
      for (;;) {
        const [folder] = [...this.recheck, ...unasked(spaces(), panes(), this.known)];
        if (folder === undefined) break;
        this.recheck.delete(folder);
        const root = await this.ask(folder);
        // null: git did not answer. The folder is not asked again until the panel is shown again.
        if (root !== null || !Object.hasOwn(this.known, folder)) this.known[folder] = root;
        cx.notify();
      }
      this.asking = false;
    });
  }

  async ask(folder) {
    try {
      const common = await exec("git", gitArgs(folder, "common"), { timeout: GIT_TIMEOUT });
      const root = rootOf(common);
      return root !== undefined ? root : rootOf(common, await exec("git", gitArgs(folder, "toplevel"), { timeout: GIT_TIMEOUT }));
    } catch {
      return null;
    }
  }

  model() {
    const all = spaces();
    const ps = panes();
    const { projects, settled } = projectsOf(all, ps, this.known, this.settled);
    this.settled = settled;
    const active = all.find((s) => s.active);
    const current = active ? projects[active.id] : null;
    const currentKey = hasList(current) ? current.key : null;
    const tab = this.tab === "all" || (currentKey === null && current?.kind !== "pending") ? "all" : "project";
    const scope = `${tab}\n${currentKey ?? ""}`;
    if (scope !== this.scope) {
      this.scope = scope;
      this.more = 0;
    }
    const mine = listFor(this.lists, currentKey);
    const own = rowsOf(mine ? [mine] : [], all, currentKey);
    const everything = rowsOf(this.lists, all, currentKey);
    return {
      current, currentKey, tab, scope, own, everything,
      rows: tab === "project" ? own : everything,
      known: knownProjects({ lists: this.lists, spaces: all, projects, current }),
      colors: colorsOf(all, projects, shared(COLORS_KEY), theme()),
    };
  }

  reconcileSoon(cx) {
    if (this.soon) return;
    this.soon = cx.timer.after(0, (cx) => {
      this.soon = null;
      this.reconcile(cx);
    });
  }

  reconcile(cx) {
    // An edit field is freed only once a render without it has replaced the one that drew it.
    const drawn = this.spent.filter((field) => field.since === this.renders);
    for (const field of this.spent) if (field.since < this.renders) field.input.release();
    this.spent = drawn;
    const shown = isShown(layout(), BLOCK);
    if (shown !== this.shown) {
      const back = shown && this.shown === false;
      this.shown = shown;
      if (!shown) this.letGo(cx);
      if (back) {
        for (const [folder, root] of Object.entries(this.known)) if (root === null) this.recheck.add(folder);
        this.reload();
      }
    }
    this.askGit(cx);
    const opened = shared(OPENED_KEY);
    if (opened !== this.opened) {
      this.opened = opened;
      this.focusUntil = typeof opened === "number" ? opened + JUST_OPENED : 0;
    }
    if (shown && this.focusUntil !== 0) {
      if (Date.now() <= this.focusUntil) this.input.focus();
      this.focusUntil = 0;
    }
    if (this.editing && !this.model().rows.open.some((row) => rowId(row) === this.editing.id)) this.cancelEdit(cx);
  }

  letGo(cx) {
    this.input.blur();
    this.saveEdit(cx);
  }

  say(cx, text) {
    this.note = text;
    this.noteFor = this.input.value();
    cx.notify();
  }

  add(cx) {
    const m = this.model();
    const raw = this.input.value();
    const { text, key } = parseAdd(raw, m.known);
    if (text === "") return;
    const target = m.known.find((project) => project.key === (key ?? m.currentKey));
    if (!target) {
      this.say(cx, m.current?.kind === "remote" ? "This space is on another computer. Name a project with #name."
        : m.current?.kind === "pending" ? "Still finding this space's project. Press Enter again."
        : "No space is shown. Name a project with #name.");
      return;
    }
    this.input.set_value("");
    this.note = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const problem = await this.put(cx, target, (file) => addItem(file, text));
      if (problem !== null) {
        if (this.input.value() === "") this.input.set_value(raw);
        if (problem.note) this.say(cx, problem.note);
        else this.notSaved(problem.file);
      }
      this.reload();
      cx.notify();
    });
  }

  // null when the change is in the project's file, else why it is not.
  async put(cx, target, change) {
    for (let round = 0; round < ROUNDS; round++) {
      await this.load(cx);
      const list = listFor(this.lists, target.key);
      if (list) {
        const status = await applyChange(this.io, list.path, this.titled(target.key, change));
        if (status === "missing") continue;
        return status === "failed" ? { file: list.file } : null;
      }
      // An unreadable file may be this project's list, so no second one is made beside it.
      const unread = this.lists.find((other) => other.error !== null);
      if (unread) return { note: `${unread.file} could not be read. Fix or remove it, then add again.` };
      if (this.unlisted) return { note: "The list folder could not be read. Press Enter again." };
      const made = await createList(this.io, this.dir, { name: target.name, title: target.name, owner: target.owner }, change, 1);
      if (made.status === "done") return null;
    }
    return { file: `${target.name}'s list` };
  }

  // A space's own list carries the space's name as its title; a write also brings it up to date.
  titled(key, change) {
    const id = key?.startsWith("space:") ? key.slice("space:".length) : null;
    const name = id === null ? undefined : spaces().find((s) => s.id === id)?.name;
    if (name === undefined) return change;
    return (text) => {
      const next = change(text);
      return next === text ? text : setTitle(next, name);
    };
  }

  saveRow(cx, row, change) {
    cx.spawn(async () => {
      const status = await applyChange(this.io, row.path, this.titled(row.key, change));
      if (status === "failed") this.notSaved(row.file);
      this.reload();
    });
  }

  notSaved(file) {
    notify({ title: "The to-do was not saved", body: `${file} kept changing or could not be written. Try again.`, level: "error" });
  }

  tick(cx, row) {
    const now = Date.now();
    this.saveRow(cx, row, (file) => setDone(file, refOf(row), stamp(now, new Date(now).getTimezoneOffset())));
  }

  hover(cx, id, on) {
    const next = on ? id : this.hovered === id ? null : this.hovered;
    if (next === this.hovered) return;
    this.hovered = next;
    cx.notify();
  }

  startEdit(cx, row) {
    this.saveEdit(cx);
    const input = InputState.new({ value: row.text, placeholder: "To-do" });
    this.editing = { id: rowId(row), row, input };
    // A field that is no longer the one being edited still gets its blur, after the next edit may have begun.
    const save = (_e, cx) => {
      if (this.editing?.input === input) this.saveEdit(cx);
    };
    input.on("submit", save);
    input.on("blur", save);
    cx.timer.after(0, () => {
      if (this.editing?.input !== input) return;
      input.focus();
      input.set_selected_range({ start: row.text.length, end: row.text.length });
    });
    cx.notify();
  }

  // The edit is over before the field gives up the keyboard, so the blur that follows saves nothing twice.
  endEdit(cx) {
    const { row, input } = this.editing;
    const text = cleanBody(input.value());
    this.editing = null;
    input.blur();
    this.spent.push({ input, since: this.renders });
    cx.notify();
    return { row, text };
  }

  saveEdit(cx) {
    if (!this.editing) return;
    const { row, text } = this.endEdit(cx);
    if (text !== "" && text !== row.text) this.saveRow(cx, row, (file) => editItem(file, refOf(row), text));
  }

  cancelEdit(cx) {
    if (this.editing) this.endEdit(cx);
  }

  pick(cx, suggestion) {
    const next = complete(this.input.value(), suggestion.tag);
    this.input.set_value(next);
    this.input.focus();
    this.input.set_selected_range({ start: next.length, end: next.length });
    this.note = null;
    cx.notify();
  }

  setTab(cx, tab) {
    this.tab = tab;
    localStorage.setItem(TAB_KEY, tab);
    cx.notify();
  }

  fold(cx) {
    this.folded = !this.folded;
    localStorage.setItem(FOLD_KEY, this.folded ? "1" : "0");
    cx.notify();
  }

  clear(cx) {
    const m = this.model();
    const asked = this.confirm?.scope === m.scope;
    this.confirm?.timer.cancel();
    this.confirm = null;
    if (asked) {
      const perFile = new Map(m.rows.done.map((row) => [row.path, row]));
      for (const row of perFile.values()) this.saveRow(cx, row, clearDone);
    } else {
      const confirm = {
        scope: m.scope,
        timer: cx.timer.after(CONFIRM, (cx) => {
          if (this.confirm !== confirm) return;
          this.confirm = null;
          cx.notify();
        }),
      };
      this.confirm = confirm;
    }
    cx.notify();
  }

  render(cx) {
    const t = theme();
    const m = this.model();
    this.renders += 1;
    if (!checking()) this.reconcileSoon(cx);
    return v_flex().id("todo").size_full().overflow_hidden().bg(t.chrome).text_color(t.foreground).text_size(13)
      .child(h_flex().h(34).px(12).flex_none().items_center().justify_between()
        .child(div().font_semibold().child("To-do"))
        .child(div().id("open-count").text_size(12).text_color(t.muted).child(`${m.rows.open.length} open`)))
      .child(this.tabs(t, m))
      .child(this.adder(t, m))
      .child(this.rows(t, m));
  }

  tabs(t, m) {
    const tab = (id, on, label, count, pick) => h_flex().id(id).h(24).px(8).gap(6).min_w(0).items_center().rounded(6).text_size(12)
      .bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
      .when(pick !== null, (el) => el.hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.setTab(cx, pick)))
      .child(div().min_w(0).truncate().child(label))
      .when(count !== null, (el) => el.child(div().flex_none().text_color(t.dim).child(String(count))));
    const project = m.currentKey !== null ? tab("tab-project", m.tab === "project", m.current.name, m.own.open.length, "project")
      : m.current?.kind === "pending" ? tab("tab-project", true, "…", null, null)
      : m.current?.kind === "remote" ? tab("tab-project", false, "Other computer", null, null).tooltip("To-dos are kept for projects on this computer")
      : tab("tab-project", false, "No space", null, null);
    return h_flex().px(10).pb(8).gap(4).flex_none().items_center()
      .child(project)
      .child(tab("tab-all", m.tab === "all", "All", m.everything.open.length, "all").flex_none());
  }

  adder(t, m) {
    const suggestions = suggest(this.input.value(), m.known) ?? [];
    return v_flex().id("add").px(10).pb(8).gap(4).flex_none()
      .on_key_down((e, cx) => {
        if (e.keystroke !== "escape") return;
        cx.stop_propagation();
        this.input.blur();
      })
      .child(Input.new(this.input).h(28).px(8).rounded(5).border(1).border_color(t.input).bg(t.background))
      .when(this.note !== null, (el) => el.child(div().id("note").px(2).text_size(12).text_color(t.muted).child(this.note)))
      .children(suggestions.map((suggestion, i) => h_flex().id(`sug-${i}`).h(24).px(8).flex_none().items_center().rounded(5)
        .text_size(12).text_color(t.muted).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => this.pick(cx, suggestion))
        .child(div().min_w(0).truncate().child(suggestion.name))));
  }

  rows(t, m) {
    const { open, done } = m.rows;
    const errors = [
      ...(this.unlisted ? ["The list folder could not be read"] : []),
      ...this.lists.filter((list) => list.error !== null).map((list) => `${list.file} could not be read: ${list.error}`),
    ];
    const kids = [
      ...errors.map((text, i) => div().id(`error-${i}`).px(12).py(4).flex_none().text_size(12).text_color(t.blocked).child(text)),
      ...open.map((row, i) => this.openRow(t, m, row, i)),
    ];
    if (this.loaded && errors.length === 0 && open.length === 0 && done.length === 0 && m.current?.kind !== "pending") {
      kids.push(div().id("empty").px(12).py(6).flex_none().text_size(12).text_color(t.dim).child("No to-dos yet"));
    }
    if (done.length > 0) {
      const { rows, rest } = this.folded ? { rows: [], rest: 0 } : shownDone(done, this.more);
      kids.push(this.doneHead(t, m, done.length), ...rows.map((row, i) => this.doneRow(t, m, row, i)));
      if (rest > 0) {
        kids.push(div().id("more").px(12).py(4).flex_none().text_size(12).text_color(t.muted).hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => {
            this.more += MORE;
            cx.notify();
          })
          .child(`Show ${MORE} more`));
      }
    }
    return v_flex().id("rows").flex_1().min_h(0).overflow_y_scrollbar().pb(8).children(kids);
  }

  row(t, m, row, id) {
    return h_flex().id(id).h(ROW_H).pl(9).pr(12).gap(5).flex_none().items_center()
      .hover((s) => s.bg(t.hover))
      .on_hover((over, cx) => this.hover(cx, rowId(row), over))
      .when(row.text !== "", (el) => el.tooltip(row.text));
  }

  // Wider than the mark it holds, so the click does not have to land on a 14 px ring.
  mark(id, name, color, click) {
    return h_flex().id(id).size(20).flex_none().items_center().justify_center().on_click((_e, cx) => click(cx))
      .child(svg(icon(name)).size(14).text_color(color));
  }

  // After the text: the project's name in All, then room for the cross so the text does not move when it shows.
  tail(t, m, row, id) {
    const cross = () => h_flex().id(id).size_full().items_center().justify_center().rounded(4).text_color(t.muted)
      .hover((s) => s.bg(t.raised))
      .on_click((_e, cx) => this.saveRow(cx, row, (file) => removeItem(file, refOf(row))))
      .child(svg(icon("close")).size(12));
    return [
      ...(m.tab === "all" ? [div().flex_none().max_w(110).truncate().text_size(11).text_color(t.dim).child(row.name)] : []),
      div().flex_none().w(18).h(18).when(this.hovered === rowId(row), (el) => el.child(cross())),
    ];
  }

  openRow(t, m, row, i) {
    if (this.editing?.id === rowId(row)) return this.editRow(t);
    return this.row(t, m, row, `item-${i}`)
      .child(this.mark(`tick-${i}`, "circle", m.colors[row.key] ?? t.dim, (cx) => this.tick(cx, row)))
      .child(div().id(`text-${i}`).flex_1().min_w(0).truncate()
        .on_mouse_down("left", (e, cx) => {
          if (e.click_count === 2) this.startEdit(cx, row);
        })
        .child(row.text))
      .children(this.tail(t, m, row, `del-${i}`));
  }

  editRow(t) {
    return h_flex().id("edit").h(ROW_H).px(10).flex_none().items_center()
      .on_key_down((e, cx) => {
        if (e.keystroke !== "escape") return;
        cx.stop_propagation();
        this.cancelEdit(cx);
      })
      .on_mouse_down_out((_e, cx) => this.saveEdit(cx))
      .child(Input.new(this.editing.input).flex_1().h(24).px(6).rounded(4).border(1).border_color(t.input).bg(t.background));
  }

  doneHead(t, m, count) {
    return h_flex().id("done-head").h(ROW_H).mt(6).px(12).gap(6).flex_none().items_center().text_size(12).text_color(t.muted)
      .child(h_flex().id("fold").gap(4).items_center().on_click((_e, cx) => this.fold(cx))
        .child(svg(icon(this.folded ? "chevron-right" : "chevron-down")).size(12))
        .child("Done")
        .child(div().text_color(t.dim).child(String(count))))
      .child(div().flex_1())
      .child(div().id("clear").px(6).rounded(4).hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.clear(cx))
        .child(this.confirm?.scope === m.scope ? `Clear ${count}?` : "Clear"));
  }

  doneRow(t, m, row, i) {
    return this.row(t, m, row, `done-${i}`)
      .child(this.mark(`untick-${i}`, "done", t.dim, (cx) => this.saveRow(cx, row, (file) => setDone(file, refOf(row), null))))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).line_through().child(row.text))
      .children(this.tail(t, m, row, `done-del-${i}`));
  }
}
