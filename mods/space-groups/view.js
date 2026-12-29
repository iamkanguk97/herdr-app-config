// No herdr import: tests run this file under plain Node.

import { ANSI_SQUARES } from "./colors.js";

export const RAIL_BELOW = 160;
export const DRAG_SLOP = 4;
export const MENU_WIDTH = 200;
export const LIST_WIDTH = 240;
export const MENU_ITEM = 26;
export const MENU_SEPARATOR = 9;
export const MENU_PADDING = 4;
const GROUP_DOT_STATUSES = ["blocked", "done", "working"];
export const MARK_DARK = "#1f2329";
export const ASIDE_OPACITY = 0.45;

// Event sizes are window px; the 160 px rule is in layout px, which zoom scales.
export function isRail(width, zoom) {
  return width !== null && width / (Number(zoom) || 1) < RAIL_BELOW;
}

export function pastSlop(from, to) {
  return Math.hypot(to.x - from.x, to.y - from.y) >= DRAG_SLOP;
}

export function halfOf(y, height) {
  return y < height / 2 ? "upper" : "lower";
}

export function within(local, bounds) {
  if (!local || !bounds) return false;
  return local.x >= 0 && local.y >= 0 && local.x < bounds.width && local.y < bounds.height;
}

function firstTerminal(space, panes) {
  const tab = space.tabs?.[0]?.id;
  return tab === undefined ? undefined : panes.find((p) => p.tab === tab && p.terminal && p.cwd);
}

// A space is where its first terminal is now; the folder it was made in can be long gone.
export function gitFolder(space, panes) {
  return firstTerminal(space, panes)?.cwd ?? (space.folder || null);
}

// SpaceInfo.branch can be null, or another terminal's, while a checkout in the first terminal changes its pane's.
export function factsKey(space, panes) {
  return JSON.stringify([space.machine, gitFolder(space, panes), space.branch, firstTerminal(space, panes)?.branch ?? null]);
}

export function repoName(repo) {
  if (!repo) return null;
  const dir = repo.endsWith("/.git") ? repo.slice(0, -5) : repo.replace(/\.git$/, "");
  return dir.slice(dir.lastIndexOf("/") + 1) || null;
}

// Herdr calls a space nobody named after its repository, so all its worktrees would read the same.
export function titleOf({ name, named, branch, linked }) {
  return linked && !named && branch ? branch : name;
}

export function workParts({ changed, ahead, behind }) {
  return [["±", changed, "ansi3"], ["↑", ahead, "ansi2"], ["↓", behind, "ansi1"]]
    .filter(([, count]) => count > 0)
    .map(([sign, count, color]) => ({ text: `${sign}${count}`, color }));
}

const counted = (count, one, rest = "") => (count > 0 ? `${count} ${one}${count === 1 ? "" : "s"}${rest}` : null);

export function hoverText({ repo, branch, changed, ahead, behind, made }) {
  return [
    repo ? `${repoName(repo)} · ${branch ?? "(detached)"}` : null,
    counted(changed, "uncommitted file"), counted(ahead, "commit", " to push"), counted(behind, "commit", " to pull"),
    made,
  ].filter(Boolean).join("\n");
}

export function colorValue(value, theme) {
  if (typeof value !== "string") return null;
  if (/^ansi\d{1,2}$/.test(value)) return ANSI_SQUARES[value] ?? theme[value] ?? null;
  return /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value) ? value : null;
}

export function groupStatusKey(status) {
  return GROUP_DOT_STATUSES.includes(status) ? status : null;
}

function channels(color) {
  const m = typeof color === "string" ? color.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i) : null;
  return m ? m.slice(1).map((h) => parseInt(h, 16)) : null;
}

function luminance(color) {
  const rgb = channels(color);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// A mark is one large letter, so it stays white on all but light squares.
export function markInk(color) {
  const l = luminance(color);
  return l !== null && l > 0.4 ? MARK_DARK : "#ffffff";
}

// A name on a filled row has to be read, so it takes whichever of the two contrasts more.
export function inkOn(color) {
  const l = luminance(color);
  if (l === null) return "#ffffff";
  return (l + 0.05) / (luminance(MARK_DARK) + 0.05) > 1.05 / (l + 0.05) ? MARK_DARK : "#ffffff";
}

// `color` with `amount` (0 to 1) of `other` mixed in.
export function blend(color, other, amount) {
  const from = channels(color);
  const to = channels(other);
  if (!from || !to) return color;
  return `#${from.map((v, i) => Math.round(v + (to[i] - v) * amount).toString(16).padStart(2, "0")).join("")}`;
}

export function activeRowIndex(rows, active) {
  if (!active) return -1;
  const own = rows.findIndex((r) => r.kind === "space" && r.id === active.id);
  if (own >= 0) return own;
  const group = rows.findIndex((r) => r.kind === "group" && r.current);
  if (group >= 0) return group;
  return rows.findIndex((r) => r.kind === "machine" && r.machine === active.machine);
}

export function lineEdge(line, i, count) {
  if (!line) return null;
  if (line.row === i) return "top";
  return line.row === count && i === count - 1 ? "bottom" : null;
}

export function menuSize(items, width = MENU_WIDTH) {
  const body = items.reduce((h, it) => h + (it.separator ? MENU_SEPARATOR : MENU_ITEM), 0);
  return { width, height: body + 2 * MENU_PADDING };
}

const EDITOR = { width: 236, height: 128 };
// The line above the items and the gaps around both, as the editor draws them.
const EDITOR_SECTION = 17;

export function editorSize(items) {
  return { ...EDITOR, height: EDITOR.height + (items.length > 0 ? EDITOR_SECTION + items.length * MENU_ITEM : 0) };
}

export function readFolder(value) {
  return typeof value === "string" && value !== "" ? value : null;
}

const FOLDER_CHARS = 20;

export function folderLabel(folder, home) {
  const label = folder === home ? "~" : folder.startsWith(`${home}/`) ? `~${folder.slice(home.length)}` : folder;
  return label.length <= FOLDER_CHARS ? label : `…/${label.slice(label.lastIndexOf("/") + 1)}`;
}

// Sizes of the shipped worktree dialog per action, as Herdr's own menus open it.
const WORKTREE_SIZES = { new: [440, 260], open: [560, 480], remove: [440, 260] };
const WORKTREE_ACTIONS = { "new-worktree": "new", "open-worktree": "open", "remove-worktree": "remove" };
const GROUP_ACTIONS = { "new-group": "create", "add-to-group": "add", "remove-from-group": "remove" };

// id: the space of a space menu; the list menu's items need none.
export function actionFor(item, id) {
  if (item.action === "new-space") return { run: item.folder ? ["space.new", { folder: item.folder, machine: "" }] : ["space.new"] };
  // Closing a popup drops what it waits for, so the list opens the folder picker, not the popup.
  if (item.action === "pick-space" || item.action === "pick-default") return { run: [`space-groups.${item.action}`] };
  if (item.action === "new-space-in" || item.action === "pick-space-in") return { run: [`space-groups.${item.action}:${item.group}`] };
  if (item.action === "rename") return { run: ["space.rename", { id }] };
  if (item.action === "close") return { run: ["space.close", { id }] };
  if (item.action === "set-aside" || item.action === "bring-back") return { aside: item.action === "set-aside", spaces: item.spaces };
  const worktree = WORKTREE_ACTIONS[item.action];
  if (worktree) {
    const [width, height] = WORKTREE_SIZES[worktree];
    return { dialog: { mod: "worktree", kind: "dialog", width, height, props: { space: id, action: worktree } } };
  }
  const groups = GROUP_ACTIONS[item.action];
  if (!groups) return null;
  return groups === "add" ? { groups, group: item.group } : { groups };
}

// result: the ExecResult of `herdr-app do space.new`.
export function madeSpace({ code, stdout, stderr }) {
  let said = null;
  try {
    said = JSON.parse(stdout);
  } catch {
    // Without JSON the exit code and stderr say what happened.
  }
  if (typeof said?.space === "string") return { id: said.space };
  if (typeof said?.error === "string") return { error: said.error };
  if (code === 0) return { error: "herdr-app did not name the space it made" };
  return { error: stderr.trim() || `herdr-app exited with code ${code}` };
}

export function ungroupLabel(group) {
  return group.spaces.length === 0 ? "Delete group" : "Ungroup";
}

export function dueIn(due, now) {
  return Math.max(0, due - now);
}

export function restoreTarget(focused) {
  if (focused?.pane) return { pane: focused.pane };
  return focused?.terminal ? { terminal: focused.terminal } : null;
}

// drag: { key, group }, group being the dragged group's id when a group row is dragged.
export function isDraggedRow(row, drag) {
  if (!drag) return false;
  if (row.key === drag.key) return true;
  return drag.group != null && row.kind === "space" && row.group === drag.group;
}
