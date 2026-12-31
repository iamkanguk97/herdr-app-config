import { View, div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, Popup, ScrollHandle } from "gpui-base";
import {
  spaces, panes, theme, layout, shared, home, exec, readTextFile, writeTextFile, watchFolder, nextCommand, notify, checking, window, settings,
} from "herdr";
import { cleanBody, addItem, setDone, editItem, removeItem, clearDone, setTitle, stamp } from "./file.js";
import { parseAdd, typedTag, suggest, complete, tagOf } from "./names.js";
import { gitArgs, rootOf, projectsOf, unasked } from "./projects.js";
import { readLists, listFor, rowsOf, shownDone, knownProjects, colorsOf } from "./lists.js";
import { findArgs, readFind, applyChange, createList } from "./store.js";
import { isShown } from "./shown.js";
import { localNow, dayText, dayName, rangeText, lengthText, sameAt } from "./when.js";
import { stateOf, tailOf, timeOf, sectionsOf, groupsOf, stripOf, overlapText } from "./agenda.js";
import { icon, digits, faded } from "./look.js";
import { dayStrip } from "./strip.js";
import { firstFree } from "./timing.js";
import { Controls } from "./controls.js";

const BLOCK = "todo";
const OPENED_KEY = "todo.opened";
const COLORS_KEY = "space.colors";
const TAB_KEY = "todo.tab";
const FOLD_KEY = "todo.folded";
const UPCOMING_KEY = "todo.upcoming";
const PLACEHOLDER = "Add a to-do";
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
const MINUTE = 60_000;
const ROW_H = 32;
const TINT = "24";
const NAME_H = 28;
const NAMES_SHOWN = 8;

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
    this.foldedUpcoming = localStorage.getItem(UPCOMING_KEY) === "1";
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
    this.minute = null;
    this.typing = false;
    // The new to-do's time as the controls set it. A time typed in the text goes before it.
    this.plan = null;
    // An @ word the person said is text.
    this.keep = null;
    this.controls = null;
    this.lit = 0;
    this.namesShut = false;
    this.namesAt = ScrollHandle.new();
    this.rowsAt = ScrollHandle.new();
    this.drawnCard = null;
    this.cardAt = -1;
    // Which card was last scrolled to, and how many of its parts were open then.
    this.revealed = { id: null, size: 0 };
    // The row whose text took the first of two presses.
    this.pressed = null;
    this.fieldWidth = null;
    this.placeholder = PLACEHOLDER;
    this.input = this.addField(PLACEHOLDER, "");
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

  addField(placeholder, value) {
    const input = InputState.new({ placeholder, value });
    // A field this one was replaced by has the say, whatever the old one still hears.
    const on = (event, handle) => input.on(event, (_e, cx) => {
      if (input === this.input) handle(cx);
    });
    on("submit", (cx) => {
      const names = this.names(this.model());
      if (names?.found.length > 0) this.pick(cx, names.found[names.lit]);
      else this.add(cx);
    });
    on("change", (cx) => {
      this.lit = 0;
      this.namesShut = false;
      if (this.note !== null && input.value() !== this.noteFor) this.note = null;
      this.readTime();
      cx.notify();
    });
    for (const [event, typing] of [["focus", true], ["blur", false]]) {
      on(event, (cx) => {
        this.typing = typing;
        cx.notify();
      });
    }
    return input;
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
    const rows = tab === "project" ? own : everything;
    const now = localNow(Date.now());
    return {
      current, currentKey, tab, scope, own, everything, rows, now,
      sections: sectionsOf(rows.open, now),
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
    this.keepTime(cx, shown && window()?.visible !== false);
    this.fitField(cx);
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
    // Its row is in another tab or space now, or gone from the file; then the save finds no line to change.
    if (this.editing && !this.model().rows.open.some((row) => rowId(row) === this.editing.id)) this.saveEdit(cx);
    this.revealCard();
  }

  // One redraw as each minute begins, while someone can see it.
  keepTime(cx, seen) {
    if (!seen) {
      this.minute?.cancel();
      this.minute = null;
    } else if (this.minute === null) {
      this.minute = cx.timer.after(MINUTE - (Date.now() % MINUTE), (cx) => {
        this.minute = null;
        cx.notify();
      });
    }
  }

  // A field takes its placeholder only when it is made, so another placeholder means another field.
  fitField(cx) {
    const { tab, currentKey, current } = this.model();
    const placeholder = tab === "all" && currentKey !== null ? `${PLACEHOLDER} to ${current.name}` : PLACEHOLDER;
    if (placeholder === this.placeholder) return;
    const old = this.input;
    this.placeholder = placeholder;
    this.input = this.addField(placeholder, old.value());
    if (this.typing) {
      this.input.focus();
      this.input.set_selected_range(old.selected_range());
    }
    this.free(old);
    cx.notify();
  }

  // Fields still drawn cannot be freed at once; reconcile() frees them after the next render.
  free(...inputs) {
    this.spent.push(...inputs.map((input) => ({ input, since: this.renders })));
  }

  // A card near the bottom would open with its buttons out of sight, and it grows when the controls or the month open.
  revealCard() {
    const { editing, revealed } = this;
    const size = editing ? 1 + Number(editing.controls !== null) + Number(Boolean(editing.controls?.month)) : 0;
    const before = revealed.id === editing?.id ? revealed.size : 0;
    this.revealed = { id: editing?.id ?? null, size };
    if (size > before) this.rowsAt.scroll_to_item(this.cardAt);
  }

  letGo(cx) {
    this.namesShut = true;
    this.closeControls(cx);
    this.input.blur();
    this.saveEdit(cx);
  }

  say(cx, text) {
    this.note = text;
    this.noteFor = this.input.value();
    cx.notify();
  }

  typed(m) {
    return parseAdd(this.input.value(), m.known, this.keep);
  }

  // The time the to-do being typed will have, or null.
  timeSet(m, { time } = this.typed(m)) {
    return time ? { day: m.now.day, ...time } : this.plan;
  }

  // After each change of the text: a time typed in it takes over from the one the controls set.
  readTime() {
    if (this.keep !== null && !this.input.value().split(/\s+/).includes(this.keep)) this.keep = null;
    const m = this.model();
    const typed = this.typed(m);
    if (typed.time) {
      this.plan = null;
      const at = this.timeSet(m, typed);
      if (this.controls && !sameAt(at, this.controls.at)) this.controls.show(at);
    } else if (this.controls) this.plan = this.controls.at;
  }

  // The space keeps a #name at the end from opening the list of names again.
  dropTypedTime() {
    const { word, rest } = this.typed(this.model());
    if (word !== null) this.input.set_value(rest === "" ? "" : `${rest} `);
  }

  toggleControls(cx) {
    if (this.controls) this.closeControls(cx);
    else {
      const m = this.model();
      const typed = this.typed(m);
      const at = this.timeSet(m, typed) ?? firstFree(m.rows.open, m.now);
      if (!typed.time) this.plan = at;
      const controls = new Controls(at, () => {
        this.dropTypedTime();
        this.plan = controls.at;
      });
      this.controls = controls;
      cx.notify();
    }
    this.input.focus();
  }

  closeControls(cx) {
    if (!this.controls) return;
    const { controls } = this;
    controls.settleAll(cx);
    this.controls = null;
    this.free(...controls.close());
    cx.notify();
  }

  clearTime(cx) {
    this.closeControls(cx);
    this.dropTypedTime();
    this.plan = null;
    this.input.focus();
    cx.notify();
  }

  // The chip's cross: a typed time turns back into the text it was.
  dropChip(cx) {
    this.keep = this.typed(this.model()).word ?? this.keep;
    this.plan = null;
    cx.notify();
  }

  addNow(cx) {
    this.add(cx);
    this.input.focus();
  }

  add(cx) {
    if (this.controls && !this.controls.settleAll(cx)) {
      cx.notify();
      return;
    }
    const m = this.model();
    const raw = this.input.value();
    const typed = this.typed(m);
    const { text, key } = typed;
    const at = this.timeSet(m, typed);
    if (text === "") {
      if (at) this.say(cx, "Type a to-do first");
      return;
    }
    const target = m.known.find((project) => project.key === (key ?? m.currentKey));
    if (!target) {
      this.say(cx, m.current?.kind === "remote" ? "This space is on another computer. Name a project with #name."
        : m.current?.kind === "pending" ? "Still finding this space's project. Press Enter again."
        : "No space is shown. Name a project with #name.");
      return;
    }
    const { plan, keep } = this;
    this.closeControls(cx);
    this.input.set_value("");
    this.plan = null;
    this.keep = null;
    this.note = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const problem = await this.put(cx, target, (file) => addItem(file, text, at));
      if (problem !== null) {
        if (this.input.value() === "" && this.plan === null) {
          this.input.set_value(raw);
          Object.assign(this, { plan, keep });
        }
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

  // The card in the row's place, opened as the button goes down: an open card above closes on the same press, and the
  // row has moved from under the pointer by the time the button is up. A to-do with no time gets the time controls only when they are asked for.
  startEdit(cx, row, timing = false) {
    this.saveEdit(cx);
    const input = InputState.new({ value: row.text, placeholder: "To-do" });
    this.editing = { id: rowId(row), row, input, controls: null };
    if (row.at) this.editing.controls = new Controls(row.at, () => {});
    else if (timing) this.timeEdit(cx);
    input.on("submit", (_e, cx) => {
      if (this.editing?.input === input) this.keepEdit(cx);
    });
    cx.timer.after(0, () => {
      if (this.editing?.input !== input) return;
      input.focus();
      input.set_selected_range({ start: row.text.length, end: row.text.length });
    });
    cx.notify();
  }

  timeEdit(cx) {
    const m = this.model();
    this.editing.controls = new Controls(firstFree(m.rows.open, m.now), () => {});
    cx.notify();
  }

  // The edit is over before its fields give up the keyboard, so what they still hear changes nothing.
  endEdit(cx) {
    const { row, input, controls } = this.editing;
    const text = cleanBody(input.value());
    this.editing = null;
    input.blur();
    this.free(input, ...(controls ? controls.close() : []));
    cx.notify();
    return { row, text: text === row.text ? "" : text, at: controls && !sameAt(controls.at, row.at) ? controls.at : undefined };
  }

  // Save and Enter: a field that holds no time says so first.
  keepEdit(cx) {
    if (this.editing.controls?.settleAll(cx) === false) cx.notify();
    else this.saveEdit(cx);
  }

  saveEdit(cx) {
    if (!this.editing) return;
    this.editing.controls?.settleAll(cx);
    const { row, text, at } = this.endEdit(cx);
    if (text !== "" || at) this.saveRow(cx, row, (file) => editItem(file, refOf(row), text, at));
  }

  removeTime(cx) {
    const { row, text } = this.endEdit(cx);
    if (text !== "" || row.at) this.saveRow(cx, row, (file) => editItem(file, refOf(row), text, null));
  }

  cancelEdit(cx) {
    if (this.editing) this.endEdit(cx);
  }

  // The projects a #name being typed could mean, or null while the list is not to be seen.
  names(m) {
    const found = this.namesShut ? null : suggest(this.input.value(), m.known);
    return found && { found, lit: Math.min(this.lit, Math.max(0, found.length - 1)) };
  }

  addKey(e, cx) {
    const names = this.names(this.model());
    const picking = names !== null && names.found.length > 0;
    if (e.keystroke === "escape") {
      if (names) this.namesShut = true;
      else if (this.controls) {
        this.closeControls(cx);
        this.input.focus();
      } else this.input.blur();
    } else if (picking && (e.keystroke === "down" || e.keystroke === "up")) {
      this.lit = (names.lit + (e.keystroke === "down" ? 1 : names.found.length - 1)) % names.found.length;
      this.namesAt.scroll_to_item(this.lit);
    } else if (picking && e.keystroke === "tab") this.pick(cx, names.found[names.lit]);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  pick(cx, project) {
    const next = complete(this.input.value(), project.tag);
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

  foldUpcoming(cx) {
    this.foldedUpcoming = !this.foldedUpcoming;
    localStorage.setItem(UPCOMING_KEY, this.foldedUpcoming ? "1" : "0");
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
    // Read here so that Herdr draws the panel again, and the clock starts again, when the window is back on screen.
    void window()?.visible;
    return v_flex().id("todo").size_full().overflow_hidden().bg(t.chrome).text_color(t.foreground).text_size(13)
      .child(h_flex().h(40).px(14).flex_none().items_center().justify_between()
        .child(div().text_size(14).font_semibold().child("To-do"))
        .child(div().id("open-count").px(8).py(2).rounded(9).bg(t.raised).text_size(11).text_color(t.muted).child(`${m.rows.open.length} open`)))
      .child(this.tabs(t, m))
      .child(this.adder(t, m))
      .child(this.rows(t, m));
  }

  tabs(t, m) {
    const tab = (id, on, label, count, pick) => h_flex().id(id).h(24).px(8).gap(6).min_w(0).items_center().justify_center().rounded(6).text_size(12)
      .bg(on ? t.selected : t.background).text_color(on ? t.foreground : t.muted)
      .when(pick !== null, (el) => el.when(!on, (tab) => tab.hover((s) => s.bg(t.hover))).on_click((_e, cx) => this.setTab(cx, pick)))
      .when(id === "tab-project" && m.currentKey !== null, (el) => el.child(this.dot(m.colors[m.currentKey] ?? t.dim, 7)))
      .child(div().min_w(0).truncate().child(label))
      .when(count !== null, (el) => el.child(div().flex_none().text_color(t.muted).child(String(count))));
    const project = m.currentKey !== null ? tab("tab-project", m.tab === "project", m.current.name, m.own.open.length, "project")
      : m.current?.kind === "pending" ? tab("tab-project", true, "…", null, null)
      : m.current?.kind === "remote" ? tab("tab-project", false, "Other computer", null, null).tooltip("To-dos are kept for projects on this computer")
      : tab("tab-project", false, "No space", null, null);
    return h_flex().mx(12).mb(10).p(2).gap(2).flex_none().items_center().rounded(8).bg(t.background)
      .child(project.flex_1())
      .child(tab("tab-all", m.tab === "all", "All", m.everything.open.length, "all").w(76).flex_none());
  }

  dot(color, size) {
    return div().size(size).flex_none().rounded(size / 2).bg(color);
  }

  adder(t, m) {
    const names = this.names(m);
    const at = this.timeSet(m);
    const box = h_flex().id("add-box").h(34).pl(10).pr(5).gap(8).items_center().rounded(8).border(1).border_color(this.typing ? t.accent : t.input).bg(t.background)
      .on_size_change((size, cx) => {
        const width = size.width / (Number(settings().zoom) || 1);
        if (width === this.fieldWidth) return;
        this.fieldWidth = width;
        cx.notify();
      })
      .child(icon("plus").size(14).flex_none().text_color(t.muted))
      .child(Input.new(this.input).flex_1().min_w(0).h(30))
      .child(h_flex().id("clock").size(24).flex_none().items_center().justify_center().rounded(6).tooltip("Set a time")
        .when(at !== null, (el) => el.bg(t.selected)).when(at === null, (el) => el.hover((s) => s.bg(t.hover)))
        .on_click((_e, cx) => this.toggleControls(cx))
        .child(icon("clock").size(15).text_color(at ? t.accent : t.muted)));
    return v_flex().id("add").px(12).flex_none()
      .on_key_down((e, cx) => this.addKey(e, cx))
      .when(this.controls !== null, (el) => el.on_mouse_down_out((_e, cx) => {
        // The list of names lies outside this box, and closes itself.
        if (this.names(this.model()) === null) this.closeControls(cx);
      }))
      .child(Popup.new("names-popup", box).w_full().when(names !== null, (el) => el.content(this.nameList(t, m, names))))
      .when(this.controls !== null, (el) => el.child(this.addControls(t, m)))
      .child(v_flex().mt(6).px(2).pb(this.controls ? 8 : 0).min_h(this.controls ? 0 : 28).gap(4).text_size(11).text_color(t.dim)
        .when(at !== null && this.controls === null, (el) => el.child(this.chip(t, m, at)))
        .when(this.note !== null, (el) => el.child(div().id("note").text_color(t.muted).child(this.note)))
        .when(this.note === null && at === null && this.input.value() === "" && !this.isEmpty(m), (el) => el.child(this.hint(t, m))));
  }

  button(t, id, label, click, look = "plain") {
    return h_flex().id(id).h(28).px(look === "plain" ? 6 : look === "main" ? 14 : 12).flex_none().items_center().rounded(6).text_size(12)
      .when(look === "main", (el) => el.bg(t.accent).text_color(t.accent_foreground).font_semibold())
      .when(look === "line", (el) => el.border(1).border_color(t.border))
      .when(look === "plain", (el) => el.text_color(t.muted))
      .when(look !== "main", (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => click(cx))
      .child(label);
  }

  panel(t, id) {
    return v_flex().id(id).p(10).gap(10).flex_none().rounded(8).border(1).border_color(t.border).bg(t.background);
  }

  addControls(t, m) {
    return this.panel(t, "controls").mt(6)
      .children(this.controls.draw(t, m.now, m.rows.open))
      .child(h_flex().items_center()
        .child(this.button(t, "no-time", "No time", (cx) => this.clearTime(cx)))
        .child(div().flex_1())
        .child(this.button(t, "add-now", "Add", (cx) => this.addNow(cx), "main")));
  }

  chip(t, m, at) {
    return h_flex().h(28).gap(6).items_center()
      .child(h_flex().id("chip").h(24).min_w(0).pl(8).pr(4).gap(6).items_center().rounded(6).bg(t.raised).text_size(12).text_color(t.foreground)
        .child(icon("clock").size(13).flex_none().text_color(t.accent))
        .child(div().flex_none().child(dayName(at.day, m.now.day)))
        .child(digits(div()).flex_none().child(rangeText(at)))
        .child(div().flex_none().text_color(t.muted).child(lengthText(at.end - at.start)))
        .child(h_flex().id("chip-x").size(20).flex_none().items_center().justify_center().rounded(5).text_color(t.muted).hover((s) => s.bg(t.hover))
          .on_click((_e, cx) => this.dropChip(cx))
          .child(icon("close").size(11))))
      .child(div().flex_1())
      .child(div().min_w(0).truncate().child("Enter to add"));
  }

  nameList(t, m, { found, lit }) {
    const typed = typedTag(this.input.value());
    const row = (project, i) => h_flex().id(`name-${i}`).h(NAME_H).px(8).gap(8).flex_none().items_center().rounded(6)
      .when(i === lit, (el) => el.bg(t.selected)).when(i !== lit, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => this.pick(cx, project))
      .child(project.open ? this.dot(m.colors[project.key] ?? t.dim, 8) : div().size(8).flex_none().rounded(4).border(1.5).border_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().child(project.name))
      .when(project.key === m.currentKey || !project.open, (el) => el
        .child(div().flex_none().text_size(11).text_color(t.dim).child(project.key === m.currentKey ? "current" : "closed")));
    const none = typed === "" ? "Type a letter of the project's name" : `No project matches #${typed} · it stays as text`;
    return v_flex().id("names").mt(4).p(4).rounded(8).border(1).border_color(t.border).bg(t.raised).shadow_lg().text_size(13).text_color(t.foreground)
      .when(this.fieldWidth !== null, (el) => el.w(this.fieldWidth))
      .on_mouse_down_out((_e, cx) => {
        this.namesShut = true;
        cx.notify();
      })
      .on_scroll_wheel((_e, cx) => cx.stop_propagation())
      .child(found.length === 0
        ? h_flex().id("no-name").h(NAME_H).px(8).items_center().text_size(12).text_color(t.muted).child(div().min_w(0).truncate().child(none))
        : v_flex().id("name-list").track_scroll(this.namesAt).when(found.length > NAMES_SHOWN, (el) => el.h(NAMES_SHOWN * NAME_H).overflow_y_scrollbar()).children(found.map(row)))
      .child(h_flex().h(24).mt(4).px(8).pt(2).flex_none().items_center().border_t(1).border_color(t.border).text_size(11).text_color(t.dim).child("↑ ↓ move · Enter pick · Esc close"));
  }

  hint(t, m) {
    const mark = (text) => digits(div()).min_w(0).truncate().text_color(t.muted).child(text);
    return h_flex().id("hint").gap(5).items_center()
      .child("e.g.")
      .child(digits(div()).flex_none().child("Fix login"))
      .child(mark("@9-13").flex_none())
      .when(m.currentKey !== null, (el) => el.child(mark(`#${tagOf(m.current.name)}`)));
  }

  isEmpty(m) {
    return this.loaded && !this.unlisted && this.lists.every((list) => list.error === null)
      && m.rows.open.length === 0 && m.rows.done.length === 0 && m.current?.kind !== "pending";
  }

  rows(t, m) {
    const { done } = m.rows;
    const { today, upcoming, anytime } = m.sections;
    const errors = [
      ...(this.unlisted ? ["The list folder could not be read"] : []),
      ...this.lists.filter((list) => list.error !== null).map((list) => `${list.file} could not be read: ${list.error}`),
    ];
    const kids = errors.map((text, i) => div().id(`error-${i}`).px(14).py(4).flex_none().text_size(12).text_color(t.blocked).child(text));
    this.drawnCard = null;
    let shown = 0;
    const open = (rows) => rows.map((row) => this.openRow(t, m, row, shown++));
    if (today.length > 0) kids.push(...this.todayHead(t, m), ...open(today));
    if (upcoming.length > 0) {
      kids.push(this.upcomingHead(t, upcoming));
      if (!this.foldedUpcoming) upcoming.forEach(({ day, rows }, i) => kids.push(this.dayHead(t, m, day, i), ...open(rows)));
    }
    if (anytime.length > 0) {
      kids.push(div().id("anytime-head").mx(14).mt(kids.length > 0 ? 16 : 0).mb(4).flex_none().text_size(12).font_semibold().text_color(t.muted).child("Anytime"));
      if (m.tab === "project") kids.push(...open(anytime));
      else groupsOf(anytime).forEach((group, i) => kids.push(this.groupHead(t, m, group, i), ...open(group.rows)));
    }
    if (this.isEmpty(m)) kids.push(this.empty(t, m));
    if (done.length > 0) {
      const { rows, rest } = this.folded ? { rows: [], rest: 0 } : shownDone(done, this.more);
      kids.push(this.doneHead(t, m, done.length), ...rows.map((row, i) => this.doneRow(t, m, row, i)));
      if (rest > 0) {
        kids.push(div().id("more").ml(10).mt(2).px(4).py(4).flex_none().text_size(12).text_color(t.muted).hover((s) => s.text_color(t.foreground))
          .on_click((_e, cx) => {
            this.more += MORE;
            cx.notify();
          })
          .child(`Show ${MORE} more`));
      }
    }
    this.cardAt = kids.indexOf(this.drawnCard);
    return v_flex().id("rows").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.rowsAt).pb(8)
      .on_mouse_down("left", (e, cx) => this.pressRows(e, cx))
      .children(kids);
  }

  // Runs after the row's own handler. The first press can close a card and move the rows, so the second one may land on
  // another row: the row of the first is the one meant.
  pressRows(e, cx) {
    if (e.click_count === 1) {
      if (this.pressed?.fresh) this.pressed.fresh = false;
      else this.pressed = null;
    } else if (e.click_count === 2 && this.pressed) {
      const { row } = this.pressed;
      this.pressed = null;
      this.startEdit(cx, row);
    }
  }

  empty(t, m) {
    return v_flex().id("empty").mx(14).gap(6).flex_none()
      .child(div().font_semibold().child(m.tab === "project" ? `Nothing to do in ${m.current.name}` : "Nothing to do"))
      .child(div().text_size(12).line_height(18).text_color(t.muted).child("Type a to-do and press Enter. End it with @9-13 to plan when you will do it."));
  }

  todayHead(t, m) {
    const strip = stripOf(m.sections.today, m.now);
    const overlap = strip && overlapText(strip.overlaps);
    const small = (text) => div().flex_none().text_size(11).text_color(t.muted).child(text);
    return [
      h_flex().id("today-head").px(14).gap(8).flex_none().items_baseline()
        .child(div().text_size(12).font_semibold().child("Today"))
        .child(small(dayText(m.now.day)))
        .child(div().flex_1())
        .when(strip !== null, (el) => el.child(small(`${lengthText(strip.planned)} planned`))),
      ...(strip ? [dayStrip(t, strip)] : []),
      ...(overlap ? [div().id("overlap").mx(14).mb(8).flex_none().text_size(11).text_color(t.blocked).child(overlap)] : []),
    ];
  }

  foldHead(t, { id, fold, label, count, folded, click }) {
    return h_flex().id(id).h(28).mt(14).ml(10).mr(14).gap(4).flex_none().items_center().text_size(12).text_color(t.muted)
      .child(h_flex().id(fold).h(24).px(4).gap(4).items_center().rounded(6).hover((s) => s.bg(t.hover)).on_click((_e, cx) => click(cx))
        .child(icon(folded ? "chevron-right" : "chevron-down").size(12))
        .child(label)
        .child(div().text_color(t.dim).child(String(count))));
  }

  upcomingHead(t, upcoming) {
    return this.foldHead(t, {
      id: "upcoming-head", fold: "fold-upcoming", label: "Upcoming", folded: this.foldedUpcoming,
      count: upcoming.reduce((sum, { rows }) => sum + rows.length, 0), click: (cx) => this.foldUpcoming(cx),
    });
  }

  dayHead(t, m, day, i) {
    const name = dayName(day, m.now.day);
    const date = dayText(day);
    return h_flex().id(`day-${i}`).h(24).pl(38).gap(6).flex_none().items_center().text_size(11).text_color(t.muted)
      .child(div().font_semibold().child(name))
      .when(name !== date, (el) => el.child(date));
  }

  groupHead(t, m, group, i) {
    return h_flex().id(`group-${i}`).h(26).mx(6).mt(i > 0 ? 6 : 0).pl(4).pr(8).gap(4).flex_none().items_center().text_color(t.muted)
      .child(h_flex().size(24).flex_none().items_center().justify_center().child(this.dot(m.colors[group.key] ?? t.dim, 8)))
      .child(div().flex_1().min_w(0).truncate().text_size(12).font_medium().child(group.name))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(String(group.rows.length)));
  }

  row(t, row, id, tip) {
    return h_flex().id(id).h(ROW_H).mx(6).pl(4).pr(8).gap(4).flex_none().items_center().rounded(6)
      .hover((s) => s.bg(t.hover))
      .on_hover((over, cx) => this.hover(cx, rowId(row), over))
      .when(tip !== "", (el) => el.tooltip(tip));
  }

  // Wider than the mark it holds, so the click does not have to land on a 16 px ring.
  mark(id, name, color, click) {
    return h_flex().id(id).size(24).flex_none().items_center().justify_center().on_click((_e, cx) => click(cx))
      .child(icon(name).size(16).text_color(color));
  }

  // After the text: what the row says about its time, its project's name, then room for the cross so nothing moves when it shows.
  tail(t, row, id, { note = "", tone = t.dim, name = "", clock = null } = {}) {
    const cross = () => h_flex().id(id).size_full().items_center().justify_center().rounded(4).text_color(t.muted)
      .hover((s) => s.bg(t.raised))
      .on_click((_e, cx) => this.saveRow(cx, row, (file) => removeItem(file, refOf(row))))
      .child(icon("close").size(12));
    const small = (text, color) => div().flex_none().text_size(11).text_color(color).child(text);
    const over = this.hovered === rowId(row);
    return [
      ...(clock ? [div().flex_none().w(20).h(20).when(over, (el) => el.child(h_flex().id(clock.id).size_full().items_center().justify_center().rounded(4)
        .text_color(t.muted).hover((s) => s.bg(t.raised)).tooltip("Set a time")
        .on_mouse_down("left", (e, cx) => {
          if (e.click_count === 1) clock.press(cx);
        })
        .child(icon("clock").size(14))))] : []),
      ...(note !== "" ? [small(note, tone)] : []),
      ...(name !== "" ? [small(name, t.muted).ml(4).max_w(110).truncate()] : []),
      div().flex_none().w(18).h(18).when(over, (el) => el.child(cross())),
    ];
  }

  openRow(t, m, row, i) {
    if (this.editing?.id === rowId(row)) {
      this.drawnCard = this.card(t, m, row);
      return this.drawnCard;
    }
    const state = row.at && stateOf(row.at, m.now);
    const tone = state === "late" ? t.blocked : state === "now" ? t.accent : null;
    const passed = state === "late" && row.at.day < m.now.day;
    const tip = [...(passed ? [`${dayText(row.at.day)} ${rangeText(row.at)}`] : []), ...(row.text !== "" ? [row.text] : [])].join(" · ");
    const inAll = m.tab === "all";
    const now = state === "now";
    return this.row(t, row, `item-${i}`, tip)
      .when(now, (el) => el.bg(faded(t.accent, TINT)))
      .child(this.mark(`tick-${i}`, "circle", m.colors[row.key] ?? t.dim, (cx) => this.tick(cx, row)))
      .when(row.at !== null, (el) => el.child(digits(div()).id(`time-${i}`).w(86).flex_none().text_size(12).text_color(tone ?? t.muted)
        .on_mouse_down("left", (e, cx) => {
          if (e.click_count === 1) this.startEdit(cx, row);
        })
        .when(now, (time) => time.font_semibold())
        .child(timeOf(row.at, m.now))))
      .child(div().id(`text-${i}`).flex_1().min_w(0).truncate()
        .when(now, (text) => text.font_semibold())
        .on_mouse_down("left", (e) => {
          if (e.click_count === 1) this.pressed = { row, fresh: true };
        })
        .child(row.text))
      .children(this.tail(t, row, `del-${i}`, {
        note: row.at && !(inAll && state === "later") ? tailOf(row.at, m.now) : "",
        tone: tone ?? t.dim,
        name: inAll && row.at ? row.name : "",
        clock: row.at ? null : { id: `clock-${i}`, press: (cx) => this.startEdit(cx, row, true) },
      }));
  }

  card(t, m, row) {
    const { input, controls } = this.editing;
    const others = m.rows.open.filter((other) => rowId(other) !== rowId(row));
    return this.panel(t, "edit").mx(6).my(4)
      .on_key_down((e, cx) => {
        if (e.keystroke !== "escape") return;
        cx.stop_propagation();
        this.cancelEdit(cx);
      })
      .on_mouse_down_out((_e, cx) => this.saveEdit(cx))
      .child(h_flex().gap(6).items_center()
        .child(h_flex().size(24).flex_none().items_center().justify_center().child(icon("circle").size(16).text_color(m.colors[row.key] ?? t.dim)))
        .child(Input.new(input).flex_1().min_w(0).h(28).px(8).rounded(6).border(1).border_color(t.input).bg(t.chrome)))
      .children(controls ? controls.draw(t, m.now, others) : [])
      .child(controls
        ? h_flex().gap(6).items_center()
          .child(this.button(t, "remove-time", "Remove time", (cx) => this.removeTime(cx)))
          .child(div().flex_1())
          .child(this.button(t, "cancel", "Cancel", (cx) => this.cancelEdit(cx), "line"))
          .child(this.button(t, "save", "Save", (cx) => this.keepEdit(cx), "main"))
        : h_flex().pl(30).child(this.button(t, "set-time", "Set a time", (cx) => this.timeEdit(cx), "line")));
  }

  doneHead(t, m, count) {
    return this.foldHead(t, { id: "done-head", fold: "fold", label: "Done", count, folded: this.folded, click: (cx) => this.fold(cx) })
      .child(div().flex_1())
      .child(h_flex().id("clear").h(24).px(6).items_center().rounded(6).hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.clear(cx))
        .child(this.confirm?.scope === m.scope ? `Clear ${count}?` : "Clear"));
  }

  doneRow(t, m, row, i) {
    return this.row(t, row, `done-${i}`, row.text)
      .child(this.mark(`untick-${i}`, "done", t.dim, (cx) => this.saveRow(cx, row, (file) => setDone(file, refOf(row), null))))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).line_through().child(row.text))
      .children(this.tail(t, row, `done-del-${i}`, { name: m.tab === "all" ? row.name : "" }));
  }
}
