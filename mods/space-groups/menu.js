// No herdr import: tests run this file under plain Node.

import { parentsOf, withWorktrees } from "./git.js";
import { arrange, emptyGroups, locate } from "./order.js";
import { folderLabel } from "./view.js";

const SEP = { separator: true };

// folder: the default one, or null. Without it Herdr picks where a new space starts.
export function listMenu(folder, home) {
  return [
    { action: "new-space", label: "New space", ...(folder === null ? {} : { folder, hint: folderLabel(folder, home) }) },
    { action: "pick-space", label: "New space in folder…" },
    { action: "new-group", label: "New group" },
    SEP,
    { action: "pick-default", label: "Set default folder…" },
  ];
}

// machine: the computer the group is drawn under, null for this one. The default folder and the folder
// picker are this computer's.
export function groupMenu(group, machine, folder, home) {
  const here = machine === null;
  return [
    { action: "new-space-in", label: "New space", group, ...(here && folder !== null ? { hint: folderLabel(folder, home) } : {}) },
    ...(here ? [{ action: "pick-space-in", label: "New space in folder…", group }] : []),
  ];
}

function otherGroups(block, row, groups) {
  const ids = [...new Set(block.entries.map((e) => e.group))].filter((id) => id !== null && id !== row.group);
  return ids.map((id) => groups.find((x) => x.id === id));
}

const joined = (sections) => sections.filter((s) => s.length > 0).flatMap((s, i) => (i === 0 ? s : [SEP, ...s]));

// Worktree items need a repository; a space whose facts are not known yet gets none.
export function menuItems(row, { spaces, groups, facts, machines }) {
  if (row?.kind !== "space") return [];
  const parents = parentsOf(spaces, facts);
  const where = locate(arrange(spaces, groups, parents), row.id);
  if (!where) return [];
  // The popup has no git facts, so the item itself names the spaces it is for.
  const mark = {
    ...(row.aside ? { action: "bring-back", label: "Bring back" } : { action: "set-aside", label: "Set aside" }),
    spaces: withWorktrees(row.id, spaces, facts),
  };
  const rename = [{ action: "rename", label: "Rename" }, mark];
  const worktree = [{ action: "new-worktree", label: "New worktree" }, { action: "open-worktree", label: "Open worktree" }];
  const close = [{ action: "close", label: "Close" }];
  if (row.child) return joined([rename, [...worktree, { action: "remove-worktree", label: "Remove worktree" }], close]);
  const targets = [...otherGroups(where.block, row, groups), ...emptyGroups(spaces, groups, parents, machines)];
  return joined([
    rename,
    [
      ...targets.map((x) => ({ action: "add-to-group", label: `Add to "${x.name}"`, group: x.id })),
      ...(row.group === null ? [] : [{ action: "remove-from-group", label: "Remove from group" }]),
    ],
    facts[row.id]?.repo ? worktree : [],
    close,
  ]);
}
