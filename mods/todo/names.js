// No herdr import: tests run this file under plain Node.

import { cleanBody } from "./file.js";

const NOT_IN_A_FILE_NAME = /[/\\:*?"<>|\s\x00-\x1f\x7f]+/g;
const NAME_LENGTH = 80;
const MAX_SUGGESTIONS = 5;

export function baseName(folder) {
  const path = folder.length > 1 ? folder.replace(/\/+$/, "") : folder;
  return path.slice(path.lastIndexOf("/") + 1) || path;
}

const trimmed = (stem) => stem.replace(/^[.-]+/, "").replace(/[.-]+$/, "");

export function fileNameFor(name, taken) {
  const stem = trimmed(trimmed(String(name).replace(NOT_IN_A_FILE_NAME, "-")).slice(0, NAME_LENGTH)) || "todo";
  const used = new Set(taken.map((file) => file.toLowerCase()));
  for (let n = 1; ; n++) {
    const file = n === 1 ? `${stem}.md` : `${stem}-${n}.md`;
    if (!used.has(file.toLowerCase())) return file;
  }
}

export function tagOf(name) {
  return name.trim().toLowerCase().replace(/\s+/g, "-");
}

function byTag(projects) {
  const tags = new Map();
  for (const project of projects) {
    const tag = tagOf(project.name);
    if (!tags.has(tag)) tags.set(tag, project);
  }
  return tags;
}

export function parseAdd(raw, projects) {
  const text = cleanBody(raw);
  const tags = byTag(projects);
  const named = (tag) => tags.get(tag.toLowerCase());
  const alone = /^#(\S+)$/.exec(text);
  if (alone && named(alone[1])) return { text: "", key: named(alone[1]).key };
  const first = /^#(\S+)\s+(.+)$/.exec(text);
  if (first && named(first[1])) return { text: first[2].trim(), key: named(first[1]).key };
  const last = /^(.+)\s+#(\S+)$/.exec(text);
  if (last && named(last[2])) return { text: last[1].trim(), key: named(last[2]).key };
  return { text, key: null };
}

const TYPED_TAG = /(?:^|\s)#(\S*)$/;

export function suggest(raw, projects) {
  const typed = TYPED_TAG.exec(String(raw));
  if (!typed) return [];
  const start = typed[1].toLowerCase();
  return [...byTag(projects)]
    .filter(([tag]) => tag.startsWith(start))
    .slice(0, MAX_SUGGESTIONS)
    .map(([tag, project]) => ({ key: project.key, name: project.name, tag }));
}

export function complete(raw, tag) {
  return String(raw).replace(/#\S*$/, `#${tag} `);
}
