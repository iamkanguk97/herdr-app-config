import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle, InputState, Input } from "gpui-base";
import {
  spaces, machines, panes, terminals, agents, theme, settings, shared, setShared, run, exec, checking, props, openOverlay, closeOverlay,
  window, focused, home, nextCommand, notify, pickFolder, layoutOptions,
} from "herdr";
import { GIT_ARGS, REJECTED, withCounts, withBranch, withChanges, withWorktrees, listed, settled } from "./git.js";
import {
  answer, askCounts, afterFailure, afterSuccess, retryAt, dueRetries, tickJobs, enqueue, nextJob, forgetDead,
} from "./asking.js";
import {
  GROUP_COLORS, NEW_GROUP_NAME, groupColorLabel, groupThemeKey, readGroups, nextGroupId, createGroup, addToGroup, removeFromGroup,
  renameGroup, setGroupColor, ungroup, pruneGroups,
} from "./groups.js";
import { SYNC_START, syncMoves, inOrder } from "./order.js";
import { buildRows } from "./rows.js";
import { dropAt, claimSeats, pinEmpty } from "./drop.js";
import { FOLD_KEYS, readFolded, toggleFold, activeId, followActive, existingFolds } from "./fold.js";
import { FINISHED_KEY, periodOf, readFinished, noteAgents, recentlyFinished } from "./finished.js";
import { CREATED_KEY, readCreated, lacksRecord, noteCreated, age, ageWords, nextAgeChange } from "./created.js";
import { spaceColors } from "./colors.js";
import { menuItems, listMenu, groupMenu } from "./menu.js";
import { readAside, setAside, pruneAside, agentStatuses, resumed, fadesIcon } from "./aside.js";
import {
  MENU_ITEM, MENU_SEPARATOR, MENU_PADDING, LIST_WIDTH, isRail, pastSlop, halfOf, within, gitFolder, factsKey, workParts, hoverText,
  colorValue, groupStatusKey, markInk, inkOn, blend, activeRowIndex, lineEdge, menuSize, actionFor, dueIn, restoreTarget,
  isDraggedRow, ungroupLabel, readFolder, editorSize, madeSpace, ASIDE_OPACITY,
} from "./view.js";

const MOD = "space-groups";
const GROUPS_KEY = "space-groups.groups";
const COLORS_KEY = "space.colors";
const FOLDER_KEY = "space-groups.folder";
const ASIDE_KEY = "space-groups.aside";
const icon = (name) => `mods/${MOD}/icons/${name}.svg`;
const MAX_GIT = 3;
const GIT_TIMEOUT = 15000;
const REFRESH = 30000;
const HEADER_H = 30;
const ROW_H = 30;
const GROUP_H = 28;
// Above and below a group row, so filled rows next to each other stay apart.
const GROUP_GAP = 2;
// Puts a member's status as far from the group's line as its name is from the status.
const INSET = 4;
const STATUS_SIZE = 14;
// Leaves room for the line from the main checkout before a worktree's own status.
const CHILD_INSET = 20;
// Between the last worktree of a main space and the next space, with a line in the middle.
const DIVIDER_GAP = 9;
const DIVIDER_TOP = -(DIVIDER_GAP + 1) / 2;
// Icon and color. Color asks for a look, so finished work already looked at and rest have none.
const STATUS_ICONS = {
  blocked: ["blocked", "blocked"], done: ["done", "done"], working: ["working", "working"], finished: ["done", "dim"], idle: ["idle", "dim"],
};
// Fits the widest age, "<1m" or "59m".
const AGE_WIDTH = 26;
const MACHINE_H = 26;
const RAIL_BAR_H = 12;
const WATCH = 250;

export default class SpaceGroups extends View {
  init(_props, cx) {
    const given = props() ?? {};
    this.popup = typeof given.menu === "string" ? given : null;
    if (this.popup) {
      this.initPopup(cx);
      return;
    }
    this.facts = {};
    this.asked = {};
    this.failed = {};
    this.queue = [];
    this.busy = new Set();
    this.retryAt = null;
    this.retryTask = null;
    this.sync = SYNC_START;
    this.seats = null;
    this.dueAt = null;
    this.dueTask = null;
    this.soon = null;
    this.refresher = null;
    this.folded = {
      groups: readFolded(localStorage.getItem(FOLD_KEYS.groups)),
      machines: readFolded(localStorage.getItem(FOLD_KEYS.machines)),
    };
    this.finished = readFinished(localStorage.getItem(FINISHED_KEY));
    this.watching = false;
    this.fadeAt = null;
    this.fadeTask = null;
    this.created = readCreated(localStorage.getItem(CREATED_KEY));
    this.ageAt = null;
    this.ageTask = null;
    this.opened = new Set();
    this.previous = undefined;
    this.scrolledTo = undefined;
    this.width = null;
    this.drag = null;
    this.suppressKey = null;
    this.watch = null;
    this.scroll = ScrollHandle.new();
    this.keys = cx.focus_handle();
    this.picking = false;
    this.joining = [];
    this.statuses = null;
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) this.command(await nextCommand(), cx);
    });
  }

  command(given, cx) {
    const [name, group] = given.split(":");
    if (name === "pick-space") this.pick("Open", (folder) => run("space.new", { folder, machine: "" }), cx);
    else if (name === "pick-default") this.pick("Set default", (folder) => setShared(FOLDER_KEY, folder), cx);
    else if (name === "new-space-in") this.newSpaceIn(group, cx);
    else if (name === "pick-space-in") this.pick("Open", (folder) => this.newSpaceIn(group, cx, folder), cx);
    else if (name === "set-aside") this.flipAside();
  }

  flipAside() {
    const all = spaces();
    const id = all.find((s) => s.active)?.id;
    if (id !== undefined) this.markAside(withWorktrees(id, all, this.facts), !readAside(shared(ASIDE_KEY)).includes(id));
  }

  markAside(ids, on) {
    const aside = readAside(shared(ASIDE_KEY));
    const next = setAside(aside, ids, on);
    if (next !== aside) setShared(ASIDE_KEY, next);
  }

  // run() does not say which space it made and the group needs its id, which `herdr-app do` prints.
  newSpaceIn(group, cx, picked = null) {
    const machine = picked === null ? this.machineOf(group) : null;
    const folder = picked ?? (machine === null ? readFolder(shared(FOLDER_KEY)) : null);
    const args = { machine: machine ?? "", ...(folder === null ? {} : { folder }) };
    cx.spawn(async (cx) => {
      const made = await exec("herdr-app", ["do", "space.new", JSON.stringify(args)])
        .then(madeSpace, (e) => ({ error: e?.message ?? String(e) }));
      if (made.error !== undefined) {
        notify({ title: "The space was not made", body: made.error, level: "error" });
        return;
      }
      this.joining = [...this.joining, { id: made.id, group }];
      cx.notify();
    });
  }

  machineOf(group) {
    return this.model().rows.find((row) => row.kind === "group" && row.group === group)?.machine ?? null;
  }

  pick(prompt, use, cx) {
    if (this.picking) return;
    this.picking = true;
    cx.spawn(async () => {
      const folder = await pickFolder({ prompt }).catch((e) => {
        notify({ title: "The folder picker did not open", body: e?.message ?? String(e), level: "error" });
        return null;
      });
      this.picking = false;
      if (folder !== null) use(folder);
    });
  }

  render(cx) {
    if (this.popup) return this.renderPopup(cx);
    const t = theme();
    const m = this.model();
    if (!checking()) this.reconcileSoon(cx);
    const rail = isRail(this.width, settings().zoom);
    return v_flex().id("space-groups").size_full().overflow_hidden().bg(t.chrome)
      .on_size_change((size, cx) => {
        if (size.width === this.width) return;
        this.width = size.width;
        cx.notify();
      })
      // Focusable only while dragging, so a click on the list never keeps the keyboard from the terminal.
      // Escape cancels; any other key also ends the drag, so typing goes back where it belongs.
      .when(this.drag?.moving === true, (el) => el.track_focus(this.keys).on_key_down((_e, cx) => {
        if (!this.drag) return;
        cx.stop_propagation();
        this.endDrag(cx);
      }))
      // A press on a row reaches the row first; every row stops it, so only the rest of the block opens this.
      .on_mouse_down("right", () => this.openListMenu())
      .child(this.header(t, rail))
      .child(this.list(t, m, rail));
  }

  model() {
    const all = spaces();
    const shown = inOrder(all, this.sync.pending);
    const groups = readGroups(shared(GROUPS_KEY));
    const ms = machines();
    const { colors } = spaceColors(shared(COLORS_KEY), all, ms);
    const aside = readAside(shared(ASIDE_KEY));
    const rows = buildRows({ spaces: shown, groups, facts: this.facts, colors, folded: this.folded, machines: ms, aside });
    const finished = this.recent(this.noted(all, ms)).spaces;
    return { shown, groups, machines: ms, rows, finished, byId: new Map(all.map((s) => [s.id, s])) };
  }

  // Rendering reads this too, before reconcile() keeps it, so a space never shows Zz for a moment in between.
  noted(all, ms) {
    return noteAgents({ records: this.finished, agents: agents(), watching: this.watching, complete: listed(all, ms), now: Date.now() });
  }

  recent(records) {
    return recentlyFinished({ records, agents: agents(), period: periodOf(layoutOptions()), now: Date.now() });
  }

  // Shared writes, commands and timers run here, after render, never inside it.
  reconcileSoon(cx) {
    if (this.soon) return;
    this.soon = cx.timer.after(0, (cx) => {
      this.soon = null;
      this.reconcile(cx);
    });
  }

  reconcile(cx) {
    const all = spaces();
    const ms = machines();
    let redraw = false;
    this.askGit(cx, all, ms);
    this.keepFinished(cx, all, ms);
    if (this.keepCreated(cx, all, ms)) redraw = true;

    const colors = spaceColors(shared(COLORS_KEY), all, ms);
    if (colors.changed) setShared(COLORS_KEY, colors.colors);
    const stored = readGroups(shared(GROUPS_KEY));
    // An id can be known before its space is listed, and pruning would take it out again.
    const joined = this.joining.filter((j) => all.some((s) => s.id === j.id));
    if (joined.length > 0) {
      this.joining = this.joining.filter((j) => !joined.includes(j));
      this.scrolledTo = undefined;
    }
    let groups = pruneGroups(joined.reduce((now, j) => addToGroup(now, j.id, j.group), stored), all, ms);
    const known = settled(all, ms, this.facts);
    const claim = known
      ? claimSeats({ spaces: inOrder(all, this.sync.pending), groups, facts: this.facts, machines: ms })
      : null;
    if (claim) {
      groups = claim.groups;
      this.sync = { ...this.sync, pending: claim.order, sent: null };
    }
    if (known) {
      const pinned = pinEmpty({ spaces: inOrder(all, this.sync.pending), groups, facts: this.facts, machines: ms, last: this.seats });
      groups = pinned.groups;
      this.seats = pinned.last;
    }
    if (groups !== stored) setShared(GROUPS_KEY, groups);
    this.keepAside(all, ms);

    const sync = syncMoves({ spaces: all, machines: ms, facts: this.facts, groups, now: Date.now(), state: this.sync });
    for (const move of sync.moves) run("space.move", move);
    if (sync.state.pending !== this.sync.pending) redraw = true;
    this.sync = sync.state;
    this.armDue(cx, sync.due);

    const shown = inOrder(all, this.sync.pending);
    const folded = joined.some((j) => this.folded.groups.includes(j.group))
      ? { ...this.folded, groups: this.folded.groups.filter((x) => !joined.some((j) => j.group === x)) }
      : this.folded;
    const followed = followActive({ folded, previous: this.previous, spaces: shown, groups, facts: this.facts });
    this.previous = activeId(shown);
    if (this.setFolded(this.keptFolds(followed, { groups, spaces: all, machines: ms }))) redraw = true;
    if (this.previous !== this.scrolledTo) {
      const rows = buildRows({ spaces: shown, groups, facts: this.facts, colors: colors.colors, folded: this.folded, machines: ms });
      const index = activeRowIndex(rows, shown.find((s) => s.active) ?? null);
      if (index >= 0) {
        this.scroll.scroll_to_item(index);
        redraw = true;
      }
      this.scrolledTo = this.previous;
    }

    this.keepFresh(cx);
    if (redraw) cx.notify();
  }

  // New work for an agent means the person is back in its space.
  keepAside(all, ms) {
    const seen = agents();
    const back = resumed(this.statuses, seen);
    this.statuses = agentStatuses(seen);
    const stored = readAside(shared(ASIDE_KEY));
    const aside = setAside(pruneAside(stored, all, ms), back, false);
    if (aside !== stored) setShared(ASIDE_KEY, aside);
  }

  keepFinished(cx, all, ms) {
    const finished = this.noted(all, ms);
    if (finished !== this.finished) {
      this.finished = finished;
      localStorage.setItem(FINISHED_KEY, JSON.stringify(finished));
    }
    if (all.length > 0) this.watching = true;
    const { until } = this.recent(finished);
    if (until === this.fadeAt) return;
    this.fadeTask?.cancel();
    this.fadeAt = until;
    this.fadeTask = until === null ? null : cx.timer.after(dueIn(until, Date.now()), (cx) => {
      this.fadeAt = null;
      cx.notify();
    });
  }

  keepCreated(cx, all, ms) {
    // Terminals change far more often than spaces, so they are read only for a space without a time.
    const found = lacksRecord(this.created, all) ? terminals() : [];
    const created = noteCreated({ created: this.created, spaces: all, panes: panes(), terminals: found, complete: listed(all, ms) });
    const changed = created !== this.created;
    if (changed) {
      this.created = created;
      localStorage.setItem(CREATED_KEY, JSON.stringify(created));
    }
    const at = nextAgeChange(Object.values(created), Date.now());
    if (at !== this.ageAt) {
      this.ageTask?.cancel();
      this.ageAt = at;
      this.ageTask = at === null ? null : cx.timer.after(dueIn(at, Date.now()), (cx) => {
        this.ageAt = null;
        cx.notify();
      });
    }
    return changed;
  }

  armDue(cx, due) {
    if (due === this.dueAt) return;
    this.dueTask?.cancel();
    this.dueTask = null;
    this.dueAt = due;
    if (due === null) return;
    this.dueTask = cx.timer.after(dueIn(due, Date.now()), (cx) => {
      this.dueTask = null;
      this.dueAt = null;
      this.reconcile(cx);
    });
  }

  keptFolds(folded, { groups, spaces, machines }) {
    const kept = existingFolds({ folded: folded.groups, groups, spaces, machines, facts: this.facts });
    return kept === folded.groups ? folded : { ...folded, groups: kept };
  }

  setFolded(next) {
    if (next.groups === this.folded.groups && next.machines === this.folded.machines) return false;
    if (next.groups !== this.folded.groups) localStorage.setItem(FOLD_KEYS.groups, JSON.stringify(next.groups));
    if (next.machines !== this.folded.machines) localStorage.setItem(FOLD_KEYS.machines, JSON.stringify(next.machines));
    this.folded = next;
    return true;
  }

  toggle(kind, key, cx) {
    const now = { groups: readGroups(shared(GROUPS_KEY)), spaces: spaces(), machines: machines() };
    this.setFolded(this.keptFolds({ ...this.folded, [kind]: toggleFold(this.folded[kind], key) }, now));
    cx.notify();
  }

  // An empty group has nothing to fold, so only its arrow turns.
  turn(group, cx) {
    if (!this.opened.delete(group)) this.opened.add(group);
    cx.notify();
  }

  askGit(cx, all, ms) {
    const here = panes();
    for (const s of all) {
      const key = factsKey(s, here);
      if (this.asked[s.id] === key) continue;
      this.asked[s.id] = key;
      this.ask({ id: s.id, all: true });
    }
    if (listed(all, ms)) {
      Object.assign(this, forgetDead({ asked: this.asked, facts: this.facts, failed: this.failed }, new Set(all.map((s) => s.id))));
    }
    for (const id of dueRetries(this.failed, Date.now(), false, this.asking())) this.ask({ id, all: true });
    this.armRetry(cx);
    this.pump(cx);
  }

  ask(job) {
    this.queue = enqueue(this.queue, this.busy, job);
  }

  asking() {
    return new Set([...this.busy, ...this.queue.map((j) => j.id)]);
  }

  armRetry(cx) {
    const at = retryAt(this.failed, this.asking());
    if (at === this.retryAt) return;
    this.retryTask?.cancel();
    this.retryTask = null;
    this.retryAt = at;
    if (at === null) return;
    this.retryTask = cx.timer.after(dueIn(at, Date.now()), (cx) => {
      this.retryTask = null;
      this.retryAt = null;
      this.reconcile(cx);
    });
  }

  pump(cx) {
    while (this.busy.size < MAX_GIT) {
      const i = nextJob(this.queue, this.busy);
      if (i < 0) return;
      const job = this.queue[i];
      this.queue = this.queue.filter((_, j) => j !== i);
      this.busy.add(job.id);
      cx.spawn(async (cx) => {
        try {
          await this.learn(job, cx);
        } finally {
          this.busy.delete(job.id);
          this.pump(cx);
        }
      });
    }
  }

  // One git process at a time per job, so at most MAX_GIT run at once.
  async learn({ id, all }, cx) {
    const s = spaces().find((x) => x.id === id);
    if (!s) return;
    const here = panes();
    const folder = gitFolder(s, here);
    const key = factsKey(s, here);
    if (this.asked[id] !== key) return;
    const options = { cwd: folder ?? undefined, on: s.machine, timeout: GIT_TIMEOUT };
    const git = (args) => exec("git", args, options).catch(() => REJECTED);
    if (all) {
      const top = await git(GIT_ARGS.toplevel);
      const common = top?.code === 0 ? await git(GIT_ARGS.common) : null;
      const counts = common?.code === 0 ? await askCounts(git) : null;
      const branch = common?.code === 0 ? await git(GIT_ARGS.branch) : null;
      // A newer question about this space is queued; its answer wins.
      if (this.asked[id] !== key) return;
      const got = answer({ top, common, counts, branch, old: this.facts[id] ?? this.failed[id]?.known });
      if (got.failed) {
        Object.assign(this, afterFailure({ facts: this.facts, failed: this.failed, id, now: Date.now() }));
        cx.notify();
        return;
      }
      const out = afterSuccess({ facts: this.facts, failed: this.failed, id, fact: got.fact });
      this.facts = out.facts;
      this.failed = out.failed;
      if (out.changed) cx.notify();
    } else {
      const known = this.facts[id];
      if (!known?.repo) return;
      const next = withBranch(withCounts(known, await askCounts(git)), await git(GIT_ARGS.branch));
      if (this.asked[id] !== key || this.facts[id] !== known) return;
      this.setFact(id, next, cx);
    }
    if (!this.facts[id]?.repo) return;
    // Looking through a large folder can take seconds, so what is known already is drawn first.
    const changes = await git(GIT_ARGS.changes);
    if (this.asked[id] === key) this.setFact(id, withChanges(this.facts[id], changes), cx);
  }

  setFact(id, fact, cx) {
    if (fact === this.facts[id]) return;
    this.facts = { ...this.facts, [id]: fact };
    cx.notify();
  }

  // The counts change without any event Herdr reports (an edit, a commit, a push), so they are asked again
  // slowly, and only while the window can be seen. Spaces whose git failed are asked again then too.
  // The timer goes on while the window is hidden, since nothing may redraw the list when it is back.
  keepFresh(cx) {
    this.refresher ??= cx.timer.every(REFRESH, (cx) => {
      if (window()?.visible === false) return;
      for (const job of tickJobs({ facts: this.facts, failed: this.failed, now: Date.now(), asking: this.asking() })) this.ask(job);
      this.pump(cx);
    });
  }

  header(t, rail) {
    const plus = div().id("add").size(22).rounded(5).flex().items_center().justify_center().text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip("New space or group")
      .child(svg(icon("plus")).size(14))
      .on_click(() => this.openListMenu());
    if (rail) return h_flex().id("header").h(HEADER_H).flex_none().justify_center().items_center().child(plus);
    return h_flex().id("header").h(HEADER_H).flex_none().pl(16).pr(10).items_center().justify_between()
      .child(div().text_size(12).text_color(t.dim).child("Spaces"))
      .child(plus);
  }

  list(t, m, rail) {
    const line = this.drag?.moving ? this.dropFor(this.drag, m).out?.line ?? null : null;
    const count = m.rows.length;
    return v_flex().id("rows").flex_1().min_h(0).overflow_y_scrollbar().track_scroll(this.scroll).pb(8)
      .when(this.drag !== null, (el) => el
        .on_window_mouse_move((e, cx) => this.pointerMove(e, cx))
        .on_window_mouse_up("left", (e, cx) => this.release(e, cx)))
      .children(m.rows.map((row, i) => {
        if (rail) return this.railRow(t, m, row);
        const edge = lineEdge(line, i, count);
        const divided = row.kind === "space" && !row.child && m.rows[i - 1]?.child === true;
        const el = (row.kind === "space" ? this.spaceRow(t, m, row, m.rows[i + 1]?.child === true, divided) : row.kind === "group" ? this.groupRow(t, row) : this.machineRow(t, row))
          .when(this.drag !== null, (el) => el.on_mouse_move((e, cx) => this.hover(row, e, cx)))
          // Part of the row, not a child of the list: scroll_to_item() counts those.
          .when(divided && edge !== "top", (el) => el.child(divider(t, row)));
        return edge ? el.child(dropLine(t, row, edge, line.indent, divided)) : el;
      }));
  }

  spaceRow(t, m, row, more, divided) {
    const work = workParts(row);
    const made = this.created[row.id];
    const old = made === undefined ? null : Date.now() - made;
    const hover = this.drag?.moving ? "" : hoverText({ ...row, repo: this.facts[row.id]?.repo ?? null, made: old === null ? null : ageWords(old) });
    const left = contentLeft(row);
    const fade = (el) => (row.aside ? el.opacity(ASIDE_OPACITY) : el);
    const status = statusIcon(t, row.status === "idle" && m.finished.has(row.id) ? "finished" : row.status);
    return h_flex().id(`row:${row.key}`).relative().h(ROW_H).flex_none().mx(8).pl(left + (row.child ? CHILD_INSET : 0)).pr(8).gap(8).items_center()
      .rounded(6).text_size(13)
      .when(divided, (el) => el.mt(DIVIDER_GAP))
      .when(row.active, (el) => el.bg(t.selected))
      .when(!row.active, (el) => el.hover((s) => s.bg(t.hover)))
      .when(this.drag?.moving === true && isDraggedRow(row, this.drag), (el) => el.opacity(0.4))
      .when(hover !== "", (el) => el.tooltip(hover))
      .when(row.group !== null, (el) => el.child(groupLine(t, row, divided ? DIVIDER_GAP : 0)))
      .when(row.child, (el) => el.children(worktreeLines(t, row, left + STATUS_SIZE / 2, more)))
      .child(fadesIcon(row.status) ? fade(status) : status)
      .child(fade(div().flex_shrink_1().min_w(0).truncate().text_color(nameColor(t, row))
        .when(!row.linked, (el) => el.font_bold())
        .child(row.title)))
      .child(div().flex_1().min_w(0))
      .when(work.length > 0, (el) => el.child(h_flex().flex_none().gap(6)
        .children(work.map(({ text, color }) => fade(div().text_size(12).text_color(t[color]).child(text))))))
      .child(fade(div().flex_none().w(AGE_WIDTH).text_right().text_size(12).text_color(t.dim).children(old === null ? [] : [age(old)])))
      .on_click(() => this.click(row.key, () => run("space.select", { id: row.id })))
      .on_mouse_down("left", (e, cx) => this.press(row, e, cx))
      .on_mouse_down("right", own(() => this.openSpaceMenu(row, m)));
  }

  groupRow(t, row) {
    const fill = t[groupThemeKey(row.color)];
    const ink = inkOn(fill);
    const quiet = blend(ink, fill, 0.3);
    const hovered = blend(fill, ink, 0.12);
    const dot = row.folded ? groupStatusKey(row.status) : null;
    const closed = row.empty ? !this.opened.has(row.group) : row.folded;
    // The border is always there, in the fill's color unless the group holds the active space,
    // so the row's content does not shift when it shows.
    return h_flex().id(`row:${row.key}`).relative().h(GROUP_H).flex_none().mx(8).my(GROUP_GAP).pl(4).pr(6).gap(6).items_center()
      .rounded(6).text_size(12).bg(fill).border(2).border_color(row.current ? t.foreground : fill)
      .hover((s) => s.bg(hovered).border_color(row.current ? t.foreground : hovered))
      .when(this.drag?.moving === true && isDraggedRow(row, this.drag), (el) => el.opacity(0.4))
      .child(svg(icon(closed ? "chevron-right" : "chevron-down")).size(12).flex_none().text_color(quiet))
      .child(div().flex_shrink_1().min_w(0).truncate().font_semibold().text_color(ink).child(row.name))
      .child(div().flex_1().min_w(0))
      .when(closed, (el) => el.child(div().flex_none().text_color(quiet).child(String(row.count))))
      .when(dot !== null, (el) => el.child(statusDisc(t, dot)))
      .on_click((_e, cx) => this.click(row.key, () => (row.empty ? this.turn(row.group, cx) : this.toggle("groups", row.group, cx))))
      .on_mouse_down("left", (e, cx) => this.press(row, e, cx))
      .on_mouse_down("right", own(() => this.openEditor(row.group, row.machine)));
  }

  machineRow(t, row) {
    return h_flex().id(`row:${row.key}`).relative().h(MACHINE_H).flex_none().mx(8).px(8).gap(6).items_center()
      .rounded(6).text_size(11).text_color(t.dim)
      .hover((s) => s.bg(t.hover))
      .child(svg(icon(row.folded ? "chevron-right" : "chevron-down")).size(11).flex_none())
      .child(div().flex_shrink_1().min_w(0).truncate().child(row.name))
      .child(div().flex_1().min_w(0))
      .when(row.folded, (el) => el.child(div().flex_none().child(String(row.count))))
      .on_click((_e, cx) => this.click(row.key, () => this.toggle("machines", row.machine, cx)))
      .on_mouse_down("right", (_e, cx) => cx.stop_propagation());
  }

  railRow(t, m, row) {
    if (row.kind === "machine") {
      return div().id(`row:${row.key}`).h(RAIL_BAR_H).flex_none().flex().items_center().justify_center()
        .tooltip(row.name)
        .child(div().w(20).h(1).bg(row.folded ? t.dim : t.border))
        .on_click((_e, cx) => this.toggle("machines", row.machine, cx))
        .on_mouse_down("right", (_e, cx) => cx.stop_propagation());
    }
    if (row.kind === "group") {
      const color = t[groupThemeKey(row.color)];
      if (row.folded) {
        return div().id(`row:${row.key}`).h(ROW_H).flex_none().mx(6).rounded(6).flex().items_center().justify_center()
          .when(row.current, (el) => el.bg(t.selected))
          .tooltip(row.name)
          .child(div().size(22).rounded(6).bg(color).flex().items_center().justify_center()
            .text_size(11).font_semibold().text_color(markInk(color)).child(String(row.count)))
          .on_click((_e, cx) => this.toggle("groups", row.group, cx))
          .on_mouse_down("right", own(() => this.openEditor(row.group, row.machine)));
      }
      return div().id(`row:${row.key}`).h(RAIL_BAR_H).flex_none().flex().items_center().justify_center()
        .tooltip(row.name)
        .child(div().w(22).h(4).rounded(2).bg(color))
        .when(!row.empty, (el) => el.on_click((_e, cx) => this.toggle("groups", row.group, cx)))
        .on_mouse_down("right", own(() => this.openEditor(row.group, row.machine)));
    }
    return div().id(`row:${row.key}`).relative().h(ROW_H).flex_none().mx(6).rounded(6).flex().items_center().justify_center()
      .when(row.active, (el) => el.bg(t.selected))
      .when(!row.active, (el) => el.hover((s) => s.bg(t.hover)))
      .tooltip(row.title)
      .when(row.group !== null, (el) => el.child(groupLine(t, row)))
      .child(row.aside ? mark(t, row).opacity(ASIDE_OPACITY) : mark(t, row))
      .on_click(() => run("space.select", { id: row.id }))
      .on_mouse_down("right", own(() => this.openSpaceMenu(row, m)));
  }

  // GPUI may still deliver the click of the row a drag started on; only that one is dropped.
  click(key, action) {
    const skip = this.suppressKey === key;
    this.suppressKey = null;
    if (!skip) action();
  }

  press(row, e, cx) {
    this.suppressKey = null;
    if (!row.draggable) return;
    this.drag = {
      key: row.key, group: row.kind === "group" ? row.group : null, from: e.position, moving: false, over: true, target: null, focus: null,
    };
    cx.notify();
  }

  pointerMove(e, cx) {
    const d = this.drag;
    if (!d) return;
    if (e.pressed_button !== "left") {
      this.endDrag(cx);
      return;
    }
    d.over = within(e.local_position, e.bounds);
    if (d.moving || !pastSlop(d.from, e.position)) return;
    d.moving = true;
    this.suppressKey = d.key;
    d.focus = restoreTarget(focused());
    // The list takes the keyboard while dragging, so Escape reaches it. A release outside the window
    // may never arrive, so the drag also ends when the window stops being the active one.
    this.keys.focus();
    this.watch = cx.timer.every(WATCH, (cx) => {
      if (window()?.active === false) this.endDrag(cx);
    });
    cx.notify();
  }

  hover(row, e, cx) {
    const d = this.drag;
    if (!d?.moving || !e.local_position || !e.bounds) return;
    const target = { key: row.key, half: halfOf(e.local_position.y, e.bounds.height) };
    if (d.target?.key === target.key && d.target.half === target.half) return;
    d.target = target;
    cx.notify();
  }

  dropFor(d, m = this.model()) {
    const row = d.target ? m.rows.findIndex((r) => r.key === d.target.key) : -1;
    const dragged = m.rows.find((r) => r.key === d.key);
    if (!dragged || row < 0) return { out: null, groups: m.groups };
    const out = dropAt({
      spaces: m.shown, groups: m.groups, facts: this.facts, machines: m.machines, rows: m.rows, dragged, target: { row, half: d.target.half },
    });
    return { out, groups: m.groups };
  }

  release(e, cx) {
    const d = this.drag;
    if (!d) return;
    const over = e.local_position && e.bounds ? within(e.local_position, e.bounds) : d.over;
    this.endDrag(cx);
    if (!d.moving || !over) return;
    const { out, groups } = this.dropFor(d);
    if (!out) return;
    if (out.groups !== groups) setShared(GROUPS_KEY, out.groups);
    this.sync = { ...this.sync, pending: out.order, sent: null };
    this.reconcile(cx);
  }

  endDrag(cx) {
    const d = this.drag;
    this.drag = null;
    this.watch?.cancel();
    this.watch = null;
    if (d?.moving && d.focus && this.keys.is_focused()) run("pane.focus", d.focus);
    cx.notify();
  }

  openSpaceMenu(row, m) {
    const items = menuItems(row, { spaces: m.shown, groups: m.groups, facts: this.facts, machines: m.machines });
    if (items.length === 0) return;
    openOverlay({ mod: MOD, kind: "popup", ...menuSize(items), props: { menu: "space", id: row.id, items } });
  }

  openListMenu() {
    const items = listMenu(readFolder(shared(FOLDER_KEY)), home());
    openOverlay({ mod: MOD, kind: "popup", ...menuSize(items, LIST_WIDTH), props: { menu: "list", items } });
  }

  openEditor(group, machine = null) {
    const items = groupMenu(group, machine, readFolder(shared(FOLDER_KEY)), home());
    openOverlay({ mod: MOD, kind: "popup", ...editorSize(items), props: { menu: "group", group, items } });
  }

  initPopup(cx) {
    if (this.popup.menu !== "group") return;
    const group = readGroups(shared(GROUPS_KEY)).find((x) => x.id === this.popup.group);
    const name = group?.name ?? NEW_GROUP_NAME;
    this.input = InputState.new({ value: name, placeholder: "Name" });
    this.input.on("submit", () => {
      this.saveName();
      closeOverlay(this.popup.overlay);
    });
    if (checking()) return;
    cx.timer.after(0, () => {
      this.input.focus();
      this.input.set_selected_range({ start: 0, end: name.length });
    });
  }

  saveName() {
    const groups = readGroups(shared(GROUPS_KEY));
    const next = renameGroup(groups, this.popup.group, this.input.value());
    if (next !== groups) setShared(GROUPS_KEY, next);
  }

  changeGroups(change) {
    const groups = readGroups(shared(GROUPS_KEY));
    const next = change(groups);
    if (next !== groups) setShared(GROUPS_KEY, next);
    return next;
  }

  async close() {
    if (this.popup?.menu !== "group" || !this.input) return;
    this.saveName();
    this.input.release();
    this.input = null;
  }

  // A popup whose space or group is gone closes itself, after render.
  renderPopup(cx) {
    const t = theme();
    if (this.popup.menu === "list") return this.renderMenu(t);
    if (this.popup.menu === "space") {
      if (this.spaceAlive()) return this.renderMenu(t);
      this.closeSoon(cx);
      return div().id("menu");
    }
    const group = readGroups(shared(GROUPS_KEY)).find((x) => x.id === this.popup.group);
    if (!group || !this.input) {
      if (!group) this.closeSoon(cx);
      return div().id("editor");
    }
    return this.renderEditor(t, group);
  }

  spaceAlive() {
    return spaces().some((s) => s.id === this.popup.id);
  }

  closeSoon(cx) {
    if (checking() || this.closing) return;
    this.closing = cx.timer.after(0, () => closeOverlay(this.popup.overlay));
  }

  popupItems() {
    return Array.isArray(this.popup.items) ? this.popup.items : [];
  }

  renderMenu(t) {
    return v_flex().id("menu").size_full().p(MENU_PADDING).text_size(13).text_color(t.foreground)
      .children(this.popupItems().map((item, i) => item.separator
        ? div().id(`sep:${i}`).h(MENU_SEPARATOR).flex_none().flex().items_center().px(4)
          .child(div().h(1).w_full().bg(t.border))
        : this.menuItem(t, item, i)));
  }

  menuItem(t, item, i) {
    return h_flex().id(`item:${i}`).h(MENU_ITEM).flex_none().px(8).gap(12).rounded(4).items_center().justify_between()
      .hover((s) => s.bg(t.hover))
      .child(div().min_w(0).truncate().child(item.label))
      .when(item.hint !== undefined, (el) => el
        .child(div().flex_shrink_1().min_w(0).truncate().text_size(12).text_color(t.dim).child(item.hint)))
      .on_click(() => this.choose(item));
  }

  choose(item) {
    const { menu, id, overlay } = this.popup;
    const effect = actionFor(item, id);
    closeOverlay(overlay);
    if (!effect || (menu === "space" && !this.spaceAlive())) return;
    if (effect.run) run(...effect.run);
    else if (effect.dialog) openOverlay(effect.dialog);
    else if (effect.groups === "add") this.changeGroups((groups) => addToGroup(groups, id, effect.group));
    else if (effect.groups === "remove") this.changeGroups((groups) => removeFromGroup(groups, id));
    else if (effect.groups === "create") this.newGroup();
    else if (effect.aside !== undefined) this.markAside(effect.spaces, effect.aside);
  }

  newGroup() {
    let made = null;
    this.changeGroups((groups) => {
      made = nextGroupId(groups, Date.now());
      return createGroup(groups, made);
    });
    this.openEditor(made);
  }

  renderEditor(t, group) {
    const items = this.popupItems();
    return v_flex().id("editor").size_full().p(8).gap(8).text_size(13).text_color(t.foreground)
      .child(Input.new(this.input).h(28).px(8).rounded(5).border(1).border_color(t.input).bg(t.background))
      .child(h_flex().id("colors").h(22).px(2).gap(8).items_center()
        .children(GROUP_COLORS.map((color) => div().id(`color:${color}`).size(20).rounded_full().bg(t[groupThemeKey(color)])
          .flex().items_center().justify_center().text_color(t.background)
          .tooltip(groupColorLabel(color))
          .when(color === group.color, (el) => el.child(svg(icon("check")).size(12)))
          .on_click(() => this.changeGroups((groups) => setGroupColor(groups, group.id, color))))))
      .when(items.length > 0, (el) => el
        .child(div().h(1).flex_none().bg(t.border))
        .child(v_flex().flex_none().children(items.map((item, i) => this.menuItem(t, item, i)))))
      .child(div().h(1).flex_none().bg(t.border))
      .child(h_flex().id("ungroup").h(MENU_ITEM).flex_none().px(8).rounded(4).items_center()
        .hover((s) => s.bg(t.hover))
        .child(ungroupLabel(group))
        .on_click(() => {
          this.changeGroups((groups) => ungroup(groups, group.id));
          closeOverlay(this.popup.overlay);
        }));
  }
}

// The row keeps the press, so the block's own right-click (the list menu) does not open as well.
function own(open) {
  return (_e, cx) => {
    cx.stop_propagation();
    open();
  };
}

function mark(t, row) {
  const color = colorValue(row.color, t) ?? t.dim;
  return div().size(22).flex_none().rounded(6).bg(color).flex().items_center().justify_center()
    .text_size(12).font_semibold().text_color(markInk(color)).child(row.mark);
}

// x: the middle of the main checkout's status. more: another of its worktrees follows.
function worktreeLines(t, row, x, more) {
  const color = blend(t.dim, t.chrome, 0.35);
  const branch = div().id(`branch:${row.key}`).absolute().left(x).top(0).w(10).h(ROW_H / 2)
    .border_l(1).border_b(1).rounded_bl(4).border_color(color);
  const trunk = div().id(`trunk:${row.key}`).absolute().left(x).top(0).bottom(0).w(1).bg(color);
  return more ? [branch, trunk] : [branch];
}

// Without a status no agent runs in the space, only a terminal.
function statusIcon(t, status) {
  const [name, color] = STATUS_ICONS[status] ?? ["terminal", "dim"];
  const el = svg(icon(name)).size(STATUS_SIZE).flex_none().text_color(t[color]);
  return status === "working" ? el.spin(4000) : el;
}

// A status color can be close to the group's own, so the dot gets the sidebar's color behind it.
function statusDisc(t, status) {
  return div().size(12).flex_none().rounded_full().bg(t.chrome).flex().items_center().justify_center()
    .child(div().size(6).rounded_full().bg(t[status]));
}

// above: the gap over the row that the line runs through.
function groupLine(t, row, above = 0) {
  return div().id(`line:${row.key}`).absolute().left(2).top(-above).bottom(0).w(2).bg(t[groupThemeKey(row.groupColor)]);
}

const contentLeft = (row) => 8 + (row.group ? INSET : 0);

// A row set aside is faded as a whole; dimming its name as well would make it hard to read.
function nameColor(t, row) {
  return row.linked && !row.aside ? blend(t.foreground, t.chrome, 0.28) : t.foreground;
}

function divider(t, row) {
  return div().id(`divider:${row.key}`).absolute().left(contentLeft(row)).right(8).top(DIVIDER_TOP).h(1).bg(blend(t.dim, t.chrome, 0.45));
}

function dropLine(t, row, edge, indent, divided) {
  const el = div().id(`drop:${row.key}`).absolute().left(indent ? 8 + INSET : 0).right(0).h(2).rounded(1).bg(t.accent);
  return edge === "top" ? el.top(divided ? DIVIDER_TOP : -1) : el.bottom(-1);
}
