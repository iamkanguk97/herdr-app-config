// No herdr import: tests run this file under plain Node.

import { baseName } from "./names.js";

const REV_PARSE = {
  common: ["rev-parse", "--path-format=absolute", "--git-common-dir"],
  toplevel: ["rev-parse", "--path-format=absolute", "--show-toplevel"],
};

// -C, not a working folder for the process: a folder that is gone then makes git fail, and the exec still starts.
export function gitArgs(folder, which) {
  return ["-C", folder, ...REV_PARSE[which]];
}

function answered(result) {
  if (!result || result.code !== 0) return null;
  const path = result.stdout.trim();
  return path === "" ? null : path.length > 1 ? path.replace(/\/+$/, "") : path;
}

// undefined: the git folder is not a plain .git (a submodule, a bare repository), so the top folder has to be asked.
export function rootOf(common, toplevel) {
  const dir = answered(common);
  if (dir === null) return false;
  if (dir.endsWith("/.git")) return dir.slice(0, -"/.git".length) || "/";
  if (toplevel === undefined) return undefined;
  return answered(toplevel) ?? false;
}

export function foldersOf(space, panes) {
  const tabAt = new Map(space.tabs.map((tab, index) => [tab.id, index]));
  const folders = panes
    .filter((pane) => pane.terminal != null && pane.cwd && tabAt.has(pane.tab))
    .map((pane, index) => ({ tab: tabAt.get(pane.tab), index, folder: pane.cwd }))
    .sort((a, b) => a.tab - b.tab || a.index - b.index)
    .map((pane) => pane.folder);
  if (folders.length === 0) return space.folder ? [space.folder] : [];
  return [...new Set(folders)];
}

// known[folder]: the project's folder, false when git says the folder is in no repository, null when git did not answer.
// `unsure` marks an answer that passed over a folder git did not answer for.
export function projectOf(space, panes, known) {
  if (space.machine !== null) return { kind: "remote" };
  let passed = false;
  const sureness = () => (passed ? { unsure: true } : {});
  for (const folder of foldersOf(space, panes)) {
    if (!Object.hasOwn(known, folder)) return { kind: "pending" };
    const root = known[folder];
    if (root === null) passed = true;
    else if (root !== false) return { kind: "project", key: `project:${root}`, folder: root, name: baseName(root), ...sureness() };
  }
  return { kind: "space", key: `space:${space.id}`, id: space.id, name: space.name, ...sureness() };
}

// Each space's project, and what to pass back in as `before` the next time. While git has not answered for a
// space's folders, or could not, the space stays on the project it had.
export function projectsOf(spaces, panes, known, before = {}) {
  const projects = {};
  const settled = {};
  for (const space of spaces) {
    const now = projectOf(space, panes, known);
    const had = before[space.id];
    const waiting = now.kind === "pending" || now.unsure === true;
    const shown = !waiting || !had ? now : had.kind === "space" ? { ...had, name: space.name } : had;
    projects[space.id] = shown;
    if (shown.kind !== "pending" && shown.unsure !== true) settled[space.id] = shown;
  }
  return { projects, settled };
}

export function ownerKey(owner) {
  if (!owner) return null;
  return owner.kind === "project" ? `project:${owner.folder}` : `space:${owner.id}`;
}

export function unasked(spaces, panes, known) {
  const here = spaces.filter((space) => space.machine === null);
  const shownFirst = [...here.filter((space) => space.active), ...here.filter((space) => !space.active)];
  const folders = new Set(shownFirst.flatMap((space) => foldersOf(space, panes)));
  return [...folders].filter((folder) => !Object.hasOwn(known, folder));
}
