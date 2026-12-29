import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isRail, pastSlop, halfOf, within, gitFolder, factsKey, repoName, titleOf, workParts, hoverText, colorValue,
  activeRowIndex, lineEdge, menuSize, MENU_WIDTH, dueIn, actionFor, readFolder, folderLabel, restoreTarget, isDraggedRow,
  groupStatusKey, markInk, MARK_DARK, ungroupLabel, inkOn, blend, editorSize, madeSpace,
} from "../../mods/space-groups/view.js";
import { readdirSync, readFileSync } from "node:fs";
import { space } from "./fixtures.js";
import { SPACE_PALETTE } from "../../mods/space-groups/colors.js";
import { GROUP_COLORS, groupThemeKey } from "../../mods/space-groups/groups.js";
import { contrast } from "../color.js";

test("the view is a rail below 160 px of the person's zoom, and not before its size is known", () => {
  assert.equal(isRail(null, 1), false);
  assert.equal(isRail(159, 1), true);
  assert.equal(isRail(160, 1), false);
  assert.equal(isRail(300, 2), true);
  assert.equal(isRail(320, 2), false);
  assert.equal(isRail(100, undefined), true);
});

test("a press becomes a drag only after the pointer has moved a few pixels", () => {
  assert.equal(pastSlop({ x: 10, y: 10 }, { x: 12, y: 11 }), false);
  assert.equal(pastSlop({ x: 10, y: 10 }, { x: 10, y: 14 }), true);
  assert.equal(pastSlop({ x: 10, y: 10 }, { x: 7, y: 7 }), true);
});

test("the upper half of a row is above its middle", () => {
  assert.equal(halfOf(0, 30), "upper");
  assert.equal(halfOf(14.9, 30), "upper");
  assert.equal(halfOf(15, 30), "lower");
  assert.equal(halfOf(29, 30), "lower");
});

test("within: a local position inside an element's box; missing facts count as outside", () => {
  const bounds = { x: 100, y: 40, width: 200, height: 300 };
  assert.equal(within({ x: 0, y: 0 }, bounds), true);
  assert.equal(within({ x: 199, y: 299 }, bounds), true);
  assert.equal(within({ x: -1, y: 10 }, bounds), false);
  assert.equal(within({ x: 10, y: 300 }, bounds), false);
  assert.equal(within(undefined, bounds), false);
  assert.equal(within({ x: 1, y: 1 }, undefined), false);
});

test("git runs where the space's first terminal is, else in the space's folder", () => {
  const s = space("a", { folder: "/made/here", tabs: [{ id: "t1" }, { id: "t2" }] });
  const panes = [
    { pane: "p0", tab: "t2", terminal: "x", cwd: "/second/tab" },
    { pane: "p1", tab: "t1", terminal: null, cwd: null },
    { pane: "p2", tab: "t1", terminal: "y", cwd: "/first/terminal" },
  ];
  assert.equal(gitFolder(s, panes), "/first/terminal");
  assert.equal(gitFolder(s, panes.slice(0, 2)), "/made/here");
  assert.equal(gitFolder({ ...s, folder: "" }, []), null);
  assert.equal(gitFolder({ ...s, tabs: [] }, panes), "/made/here");
});

test("git facts are asked again when the machine, the folder, the space's branch or its first terminal's branch changes", () => {
  const s = space("a", { branch: "main", tabs: [{ id: "t1" }] });
  const pane = { pane: "p1", tab: "t1", terminal: "x", cwd: "/x", branch: "main", title: "zsh" };
  const key = factsKey(s, [pane]);
  assert.equal(factsKey({ ...s }, [{ ...pane, title: "vim" }]), key);
  assert.notEqual(factsKey(s, [{ ...pane, cwd: "/y" }]), key);
  assert.notEqual(factsKey({ ...s, branch: "dev" }, [pane]), key);
  assert.notEqual(factsKey({ ...s, machine: "vps" }, [pane]), key);
  assert.notEqual(factsKey(s, [{ ...pane, branch: "dev" }]), key);
  assert.equal(factsKey(s, [{ ...pane, tab: "t2", branch: "dev" }]), factsKey(s, []));
});

test("a repository is named after the folder that holds its .git", () => {
  assert.equal(repoName("/r/app/.git"), "app");
  assert.equal(repoName("/srv/app.git"), "app");
  assert.equal(repoName("C:/r/app/.git"), "app");
  assert.equal(repoName(null), null);
});

test("an unnamed worktree is called by its branch, since Herdr calls every worktree of a repository the same", () => {
  const worktree = { name: "app", named: false, linked: true, branch: "feature/ci" };
  assert.equal(titleOf(worktree), "feature/ci");
  assert.equal(titleOf({ ...worktree, named: true, name: "CI" }), "CI");
  assert.equal(titleOf({ ...worktree, linked: false }), "app");
  assert.equal(titleOf({ ...worktree, branch: null }), "app");
});

test("the work left: changed files, commits to push and to pull, each in its color and only when there are any", () => {
  assert.deepEqual(workParts({ changed: 3, ahead: 2, behind: 24 }), [
    { text: "±3", color: "ansi3" }, { text: "↑2", color: "ansi2" }, { text: "↓24", color: "ansi1" },
  ]);
  assert.deepEqual(workParts({ changed: 0, ahead: 1, behind: 0 }), [{ text: "↑1", color: "ansi2" }]);
  assert.deepEqual(workParts({ changed: null, ahead: null, behind: null }), []);
});

test("the hover text says the row's signs in words, under the repository and its branch", () => {
  const all = { repo: "/r/app/.git", branch: "feature/ci", changed: 3, ahead: 2, behind: 4, made: "Created 2 hours ago" };
  assert.equal(hoverText(all), "app · feature/ci\n3 uncommitted files\n2 commits to push\n4 commits to pull\nCreated 2 hours ago");
  assert.equal(hoverText({ ...all, changed: 1, ahead: 1, behind: 1 }), "app · feature/ci\n1 uncommitted file\n1 commit to push\n1 commit to pull\nCreated 2 hours ago");
  assert.equal(hoverText({ ...all, branch: "main", changed: 0, ahead: 0, behind: 0 }), "app · main\nCreated 2 hours ago");
  assert.equal(hoverText({ ...all, branch: null, changed: 0, ahead: null, behind: null, made: null }), "app · (detached)");
});

test("outside a repository the hover text is the age alone, and nothing when that is unknown too", () => {
  const plain = { repo: null, branch: null, changed: null, ahead: null, behind: null };
  assert.equal(hoverText({ ...plain, made: "Created just now" }), "Created just now");
  assert.equal(hoverText({ ...plain, made: null }), "");
});

test("a stored color is an ansi name or #rrggbb; anything else is no color", () => {
  const theme = { ansi4: "#3366ff", ansi5: "#aa55cc", ansi12: "#99aaff" };
  assert.equal(colorValue("ansi4", theme), "#3a8fd1", "each stored ansi1..ansi6 has a fixed entry of this mod's palette");
  assert.equal(colorValue("ansi5", theme), "#8e5bd6");
  assert.deepEqual(["ansi1", "ansi2", "ansi3", "ansi6"].map((n) => colorValue(n, theme)), ["#d9534f", "#5fa548", "#e07b39", "#2e9e8f"]);
  for (const n of [1, 2, 3, 4, 5, 6]) assert.ok(SPACE_PALETTE.includes(colorValue(`ansi${n}`, theme)));
  assert.equal(colorValue("ansi12", theme), "#99aaff");
  assert.equal(colorValue("#AbCdEf", theme), "#AbCdEf");
  assert.equal(colorValue("ansi99", theme), null);
  assert.equal(colorValue("red", theme), null);
  assert.equal(colorValue(null, theme), null);
});

test("a folded group's dot shows its most urgent status, working included", () => {
  assert.equal(groupStatusKey("blocked"), "blocked");
  assert.equal(groupStatusKey("done"), "done");
  assert.equal(groupStatusKey("working"), "working");
  assert.equal(groupStatusKey("idle"), null);
});

test("the mark's letter is white, and dark on a light square", () => {
  assert.equal(markInk("#8e5bd6"), "#ffffff");
  assert.equal(markInk("#e07b39"), "#ffffff");
  assert.equal(markInk("#e5c07b"), MARK_DARK);
  assert.equal(markInk("#f8f8f8"), MARK_DARK);
  assert.equal(markInk(null), "#ffffff");
});

test("the name on a filled row is white or dark, whichever stands out more", () => {
  assert.equal(inkOn("#0d6abb"), "#ffffff");
  assert.equal(inkOn("#6baffa"), MARK_DARK);
  assert.equal(markInk("#e06c75"), "#ffffff", "a mark keeps its white letter on this red");
  assert.equal(inkOn("#e06c75"), MARK_DARK, "a name has to be read, so it turns dark");
  assert.equal(inkOn("<ansi4>"), "#ffffff");
  assert.equal(inkOn(undefined), "#ffffff");
});

test("in every seasons theme a name reads at 4.5:1 or more on each group color", () => {
  const themes = new URL("../../themes/", import.meta.url);
  const files = readdirSync(themes).filter((name) => name.endsWith(".json"));
  assert.equal(files.length, 8);
  for (const file of files) {
    const { ansi } = JSON.parse(readFileSync(new URL(file, themes), "utf8"));
    for (const color of GROUP_COLORS) {
      const fill = ansi[Number(groupThemeKey(color).slice(4))];
      const ratio = contrast(inkOn(fill), fill);
      assert.ok(ratio >= 4.5, `${file} ${color} ${fill}: ${ratio.toFixed(2)}`);
    }
  }
});

test("blend mixes one color into another, and leaves a color it cannot read as it is", () => {
  assert.equal(blend("#000000", "#ffffff", 0.5), "#808080");
  assert.equal(blend("#102030", "#ffffff", 0), "#102030");
  assert.equal(blend("#102030", "#ffffff", 1), "#ffffff");
  assert.equal(blend("<ansi4>", "#ffffff", 0.5), "<ansi4>");
  assert.equal(blend("#102030", "<foreground>", 0.5), "#102030");
});

test("the active row is the space's own, else its folded group's, else its folded machine's", () => {
  const rows = [
    { kind: "machine", machine: null },
    { kind: "space", id: "a" },
    { kind: "group", current: true },
    { kind: "machine", machine: "vps" },
  ];
  assert.equal(activeRowIndex(rows, space("a")), 1);
  assert.equal(activeRowIndex(rows, space("hidden")), 2);
  assert.equal(activeRowIndex(rows.slice(0, 2).concat(rows[3]), space("r", { machine: "vps" })), 2);
  assert.equal(activeRowIndex(rows, null), -1);
});

test("the drop line sits on top of its row, or under the last row", () => {
  assert.equal(lineEdge({ row: 2, indent: false }, 2, 5), "top");
  assert.equal(lineEdge({ row: 2, indent: false }, 1, 5), null);
  assert.equal(lineEdge({ row: 5, indent: true }, 4, 5), "bottom");
  assert.equal(lineEdge({ row: 5, indent: true }, 3, 5), null);
  assert.equal(lineEdge(null, 0, 5), null);
});

test("a menu is as tall as its items and separators", () => {
  const item = { action: "x", label: "X" };
  const sep = { separator: true };
  const one = menuSize([item]).height;
  assert.equal(menuSize([item]).width, MENU_WIDTH);
  assert.equal(menuSize([item], 240).width, 240);
  assert.ok(menuSize([item, item]).height > one);
  assert.ok(menuSize([item, sep]).height > one);
  assert.ok(menuSize([item, sep]).height < menuSize([item, item]).height);
});

test("a due time in the past is due now", () => {
  assert.equal(dueIn(1500, 1000), 500);
  assert.equal(dueIn(1000, 1500), 0);
});

test("each menu action becomes its command, the worktree dialog, or a group change", () => {
  assert.deepEqual(actionFor({ action: "rename" }, "s1"), { run: ["space.rename", { id: "s1" }] });
  assert.deepEqual(actionFor({ action: "close" }, "s1"), { run: ["space.close", { id: "s1" }] });
  assert.deepEqual(actionFor({ action: "new-worktree" }, "s1"), {
    dialog: { mod: "worktree", kind: "dialog", width: 440, height: 260, props: { space: "s1", action: "new" } },
  });
  assert.deepEqual(actionFor({ action: "open-worktree" }, "s1"), {
    dialog: { mod: "worktree", kind: "dialog", width: 560, height: 480, props: { space: "s1", action: "open" } },
  });
  assert.deepEqual(actionFor({ action: "remove-worktree" }, "s1"), {
    dialog: { mod: "worktree", kind: "dialog", width: 440, height: 260, props: { space: "s1", action: "remove" } },
  });
  assert.deepEqual(actionFor({ action: "add-to-group", group: "g2" }, "s1"), { groups: "add", group: "g2" });
  assert.deepEqual(actionFor({ action: "remove-from-group" }, "s1"), { groups: "remove" });
  assert.deepEqual(actionFor({ action: "set-aside", spaces: ["s1", "s2"] }, "s1"), { aside: true, spaces: ["s1", "s2"] });
  assert.deepEqual(actionFor({ action: "bring-back", spaces: ["s1"] }, "s1"), { aside: false, spaces: ["s1"] });
  assert.equal(actionFor({ action: "nonsense" }, "s1"), null);
});

test("the list menu's actions need no space", () => {
  assert.deepEqual(actionFor({ action: "new-space" }), { run: ["space.new"] });
  assert.deepEqual(actionFor({ action: "new-space", folder: "/w" }), { run: ["space.new", { folder: "/w", machine: "" }] });
  assert.deepEqual(actionFor({ action: "pick-space" }), { run: ["space-groups.pick-space"] });
  assert.deepEqual(actionFor({ action: "pick-default" }), { run: ["space-groups.pick-default"] });
  assert.deepEqual(actionFor({ action: "new-group" }), { groups: "create" });
});

test("a group's actions name the group to the list", () => {
  assert.deepEqual(actionFor({ action: "new-space-in", group: "g1" }), { run: ["space-groups.new-space-in:g1"] });
  assert.deepEqual(actionFor({ action: "pick-space-in", group: "g1" }), { run: ["space-groups.pick-space-in:g1"] });
});

test("the group editor is as tall as its items need", () => {
  const item = { action: "x", label: "X" };
  assert.deepEqual(editorSize([]), { width: 236, height: 128 });
  assert.deepEqual(editorSize([item]), { width: 236, height: 171 });
  assert.deepEqual(editorSize([item, item]), { width: 236, height: 197 });
});

test("what herdr-app prints is the id of the space it made, or why it made none", () => {
  const said = (stdout, code = 0, stderr = "") => madeSpace({ code, stdout, stderr });
  assert.deepEqual(said('{"space":"sp1","tab":"tb1","terminal":"t1"}\n'), { id: "sp1" });
  assert.deepEqual(said('{"error":"no such folder"}', 1), { error: "no such folder" });
  assert.deepEqual(said("", 1, "the window is not open\n"), { error: "the window is not open" });
  assert.deepEqual(said("", 1), { error: "herdr-app exited with code 1" });
  assert.deepEqual(said("{}"), { error: "herdr-app did not name the space it made" });
});

test("a stored default folder is a path, or none", () => {
  assert.equal(readFolder("/home/me/dev"), "/home/me/dev");
  for (const value of [undefined, null, "", 3, {}, ["/a"]]) assert.equal(readFolder(value), null);
});

test("a folder is shown from the home directory, and a long one by its last part", () => {
  assert.equal(folderLabel("/home/me", "/home/me"), "~");
  assert.equal(folderLabel("/home/me/dev", "/home/me"), "~/dev");
  assert.equal(folderLabel("/home/mean/dev", "/home/me"), "/home/mean/dev");
  assert.equal(folderLabel("/home/me/workspace/client/app", "/home/me"), "…/app");
  assert.equal(folderLabel("/", "/home/me"), "/");
});

test("the group editor's last row deletes a group that stores no space, and ungroups the rest", () => {
  assert.equal(ungroupLabel({ id: "E", spaces: [] }), "Delete group");
  assert.equal(ungroupLabel({ id: "G", spaces: ["a"] }), "Ungroup");
});

test("after a drag the keyboard goes back to the pane that had it, else its terminal block, else nowhere", () => {
  assert.deepEqual(restoreTarget({ pane: "p1", terminal: "t1" }), { pane: "p1" });
  assert.deepEqual(restoreTarget({ pane: null, terminal: "t7" }), { terminal: "t7" });
  assert.equal(restoreTarget({ pane: null, terminal: null }), null);
  assert.equal(restoreTarget(null), null);
});

test("the rows drawn as dragged: the dragged row, or a dragged group's members and their children", () => {
  const space = { key: "space:a", kind: "space", group: "G" };
  const other = { key: "space:b", kind: "space", group: null };
  const groupRow = { key: "group:G", kind: "group", group: "G" };
  assert.equal(isDraggedRow(other, { key: "space:b", group: null }), true);
  assert.equal(isDraggedRow(space, { key: "space:b", group: null }), false);
  assert.equal(isDraggedRow(space, { key: "group:G", group: "G" }), true);
  assert.equal(isDraggedRow(groupRow, { key: "group:G", group: "G" }), true);
  assert.equal(isDraggedRow(other, { key: "group:G", group: "G" }), false);
  assert.equal(isDraggedRow(other, null), false);
});
