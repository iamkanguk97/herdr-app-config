// No herdr import: tests run this file under plain Node.

import { cleanBody } from "./file.js";
import { readWord } from "./when.js";

const NOT_IN_A_FILE_NAME = /[/\\:*?"<>|\s\x00-\x1f\x7f]+/g;
const NAME_LENGTH = 80;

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

// Takes one time and one #name off the two ends, one word after another. `keep` is an @ word left as text.
// `rest` is what was typed without the time's word.
export function parseAdd(raw, projects, keep = null) {
  const typed = cleanBody(raw);
  const tags = byTag(projects);
  const out = { text: typed, key: null, time: null, word: null, rest: typed };
  const take = (word, at) => {
    const time = out.time === null && word !== keep ? readWord(word) : null;
    if (time) {
      const [before, after] = [typed.slice(0, at).trimEnd(), typed.slice(at + word.length).trimStart()];
      Object.assign(out, { time, word, rest: before && after ? `${before} ${after}` : before || after });
      return true;
    }
    const project = out.key === null && word.startsWith("#") ? tags.get(word.slice(1).toLowerCase()) : undefined;
    if (project) out.key = project.key;
    return project !== undefined;
  };
  let start = 0;
  for (;;) {
    const [first] = /^\S*/.exec(out.text);
    const [last] = /\S*$/.exec(out.text);
    if (first !== "" && take(first, start)) {
      const left = out.text.slice(first.length);
      out.text = left.trimStart();
      start += first.length + left.length - out.text.length;
    } else if (last !== "" && take(last, start + out.text.length - last.length)) {
      out.text = out.text.slice(0, -last.length).trimEnd();
    } else return out;
  }
}

const TYPED_TAG = /(?:^|\s)#(\S*)$/;

export function typedTag(raw) {
  return TYPED_TAG.exec(String(raw))?.[1] ?? null;
}

// null while no #name is being typed. A project no space here uses is listed only once a letter of it is typed.
export function suggest(raw, projects) {
  const typed = typedTag(raw)?.toLowerCase();
  if (typed === undefined) return null;
  const all = [...byTag(projects)].map(([tag, { key, name, open }]) => ({ key, name, tag, open }));
  if (typed === "") return all.filter((project) => project.open);
  return [
    ...all.filter(({ tag }) => tag.startsWith(typed)),
    ...all.filter(({ tag }) => !tag.startsWith(typed) && tag.includes(typed)),
  ];
}

export function complete(raw, tag) {
  return String(raw).replace(/#\S*$/, `#${tag} `);
}
