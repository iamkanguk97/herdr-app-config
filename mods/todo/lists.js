// No herdr import: tests run this file under plain Node.

import { parse } from "./file.js";
import { baseName } from "./names.js";
import { ownerKey } from "./projects.js";

const DONE_SHOWN = 5;

// The mod's runtime has no Intl, so names are ordered by their lower-case letters.
function byText(a, b) {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0;
}

export function readLists(files) {
  return [...files].sort((a, b) => byText(a.file, b.file)).map(({ file, path, text, error }) => {
    if (error !== undefined || typeof text !== "string") {
      return { file, path, key: null, owner: null, title: null, items: [], error: error ?? "It could not be read" };
    }
    const { title, owner, items } = parse(text);
    return { file, path, key: ownerKey(owner), owner, title, items, error: null };
  });
}

export function listFor(lists, key) {
  return key === null ? null : lists.find((list) => list.key === key) ?? null;
}

const stem = (file) => file.replace(/\.md$/i, "");

export function nameOf(list, spaces) {
  if (list.owner?.kind === "project") return baseName(list.owner.folder);
  if (list.owner?.kind === "space") return spaces.find((s) => s.id === list.owner.id)?.name ?? list.title ?? stem(list.file);
  return stem(list.file);
}

export function rowsOf(lists, spaces, currentKey) {
  const named = lists.map((list) => ({ list, name: nameOf(list, spaces) }));
  const isCurrent = ({ list }) => currentKey !== null && list.key === currentKey;
  const ordered = [...named.filter(isCurrent), ...named.filter((entry) => !isCurrent(entry)).sort((a, b) => byText(a.name, b.name))];
  const rows = ordered.flatMap(({ list, name }) => list.items.map((item) => ({ ...item, file: list.file, path: list.path, key: list.key, name })));
  const done = rows.filter((row) => row.done);
  const timed = done.filter((row) => row.doneAt !== null).sort((a, b) => b.doneAt - a.doneAt);
  return { open: rows.filter((row) => !row.done), done: [...timed, ...done.filter((row) => row.doneAt === null)] };
}

export function shownDone(done, more) {
  const shown = DONE_SHOWN + more;
  return { rows: done.slice(0, shown), rest: Math.max(0, done.length - shown) };
}

const ownerOf = (project) => (project.kind === "project" ? { kind: "project", folder: project.folder } : { kind: "space", id: project.id });
const hasList = (project) => project?.kind === "project" || project?.kind === "space";

export function knownProjects({ lists, spaces, projects, current }) {
  const known = new Map();
  const add = (key, name, owner, open) => {
    if (!known.has(key)) known.set(key, { key, name, owner, open });
  };
  const inUse = [current, ...spaces.filter((s) => s.machine === null).map((s) => projects[s.id])];
  for (const project of inUse) if (hasList(project)) add(project.key, project.name, ownerOf(project), true);
  const filed = lists.filter((list) => list.key !== null).map((list) => ({ list, name: nameOf(list, spaces) }));
  for (const { list, name } of filed.sort((a, b) => byText(a.name, b.name))) add(list.key, name, list.owner, false);
  return [...known.values()];
}

function colorValue(value, theme) {
  if (typeof value !== "string") return null;
  if (/^ansi\d{1,2}$/.test(value)) return typeof theme[value] === "string" ? theme[value] : null;
  return /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value) ? value : null;
}

export function colorsOf(spaces, projects, colors, theme) {
  const given = colors && typeof colors === "object" && !Array.isArray(colors) ? colors : {};
  const seen = new Set();
  const out = {};
  for (const space of spaces) {
    const project = projects[space.id];
    if (!hasList(project) || seen.has(project.key)) continue;
    seen.add(project.key);
    const color = colorValue(given[space.id], theme);
    if (color !== null) out[project.key] = color;
  }
  return out;
}
