// No herdr import: tests run this file under plain Node.
// A list file is split on "\n" and each line keeps its "\r", so a line no edit touches never changes.

import { readAt, atNote } from "./when.js";

const ITEM = /^- \[([ xX])\](?: (.*))?$/;
// The time cannot run past a -->: of two notes on one line only the last is the done note, and the first stays text.
const DONE_NOTE = /\s*<!--\s*done:\s*((?:(?!-->).)*?)\s*-->\s*$/;
const AT_NOTE = /\s*<!--\s*at:\s*((?:(?!-->).)*?)\s*-->\s*$/;
const OWNER = /^<!--\s*(project|space):\s*(.*?)\s*-->\s*$/;
const TITLE = /^# (.*)$/;
const UNDER_AN_ITEM = /^[ \t]+\S/;
const OWNER_LINES = 5;

const bare = (line) => (line.endsWith("\r") ? line.slice(0, -1) : line);
const lineEnd = (line) => (line.endsWith("\r") ? "\r" : "");
const fileEnd = (text) => (text.includes("\r\n") ? "\r" : "");

function readOwner(line) {
  const m = OWNER.exec(line);
  if (!m || m[2] === "") return null;
  return m[1] === "project" ? { kind: "project", folder: m[2].length > 1 ? m[2].replace(/\/+$/, "") : m[2] } : { kind: "space", id: m[2] };
}

function readTime(value) {
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

// A note that is no time stays in the text, where the person can see it.
function splitTime(body) {
  const note = AT_NOTE.exec(body);
  const at = note ? readAt(note[1]) : null;
  return at ? { text: body.slice(0, note.index).trim(), at, note: note[0].trim() } : { text: body.trim(), at: null, note: null };
}

export function parse(text) {
  const lines = text.split("\n").map(bare);
  const title = TITLE.exec(lines[0])?.[1].trim() || null;
  let owner = null;
  const items = [];
  const seen = new Map();
  lines.forEach((line, index) => {
    const m = ITEM.exec(line);
    if (!m) {
      if (owner === null && items.length === 0 && index < OWNER_LINES) owner = readOwner(line);
      return;
    }
    const nth = seen.get(line) ?? 0;
    seen.set(line, nth + 1);
    const body = m[2] ?? "";
    const note = DONE_NOTE.exec(body);
    const done = m[1] !== " ";
    const { text, at } = splitTime(note ? body.slice(0, note.index) : body);
    items.push({ line, nth, text, at, done, doneAt: done && note ? readTime(note[1]) : null });
  });
  return { title, owner, items };
}

export function cleanBody(raw) {
  return String(raw).replace(/\s*[\r\n]+\s*/g, " ").trim();
}

export function newFile(title, owner) {
  return `# ${cleanBody(title)}\n<!-- ${owner.kind}: ${owner.kind === "project" ? owner.folder : owner.id} -->\n\n`;
}

export function stamp(ms, offsetMinutes) {
  const local = new Date(ms - offsetMinutes * 60000);
  const two = (n) => String(n).padStart(2, "0");
  const away = Math.abs(offsetMinutes);
  return `${String(local.getUTCFullYear()).padStart(4, "0")}-${two(local.getUTCMonth() + 1)}-${two(local.getUTCDate())}`
    + `T${two(local.getUTCHours())}:${two(local.getUTCMinutes())}:${two(local.getUTCSeconds())}`
    + `${offsetMinutes <= 0 ? "+" : "-"}${two(Math.floor(away / 60))}:${two(away % 60)}`;
}

function locate(lines, ref) {
  let nth = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = bare(lines[i]);
    if (line !== ref.line || !ITEM.test(line)) continue;
    if (nth === ref.nth) return i;
    nth += 1;
  }
  return -1;
}

function endOf(lines, item) {
  let end = item + 1;
  while (end < lines.length && UNDER_AN_ITEM.test(bare(lines[end]))) end += 1;
  return end;
}

// The line before a new last line gains the file's line end; the new last line has none, as the old one had none.
function insert(lines, at, line, end) {
  if (at < lines.length) lines.splice(at, 0, line + end);
  else {
    lines[at - 1] += end;
    lines.push(line);
  }
}

function withoutTail(lines, hadTail) {
  if (hadTail && lines.length > 0) lines[lines.length - 1] = bare(lines[lines.length - 1]);
  return lines.join("\n");
}

const withTime = (body, note) => (note === null ? body : `${body} ${note}`);

export function addItem(text, body, at = null) {
  const clean = cleanBody(body);
  if (clean === "") return text;
  const lines = text.split("\n");
  let last = -1;
  lines.forEach((line, i) => {
    if (ITEM.test(bare(line))) last = i;
  });
  const place = last >= 0 ? endOf(lines, last) : lines.at(-1) === "" ? lines.length - 1 : lines.length;
  insert(lines, place, `- [ ] ${withTime(clean, at && atNote(at))}`, fileEnd(text));
  return lines.join("\n");
}

function rewrite(text, ref, write) {
  const lines = text.split("\n");
  const at = locate(lines, ref);
  if (at < 0) return text;
  const m = ITEM.exec(bare(lines[at]));
  const body = m[2] ?? "";
  const note = DONE_NOTE.exec(body);
  const next = write({ mark: m[1], body: (note ? body.slice(0, note.index) : body).trim(), time: note ? note[1] : null });
  if (next === null || next === bare(lines[at])) return text;
  lines[at] = next + lineEnd(lines[at]);
  return lines.join("\n");
}

const doneLine = (mark, body, time) => `- [${mark}]${body === "" ? "" : ` ${body}`} <!-- done: ${time} -->`;

export function setDone(text, ref, time) {
  return rewrite(text, ref, ({ body }) => (time === null ? `- [ ] ${body}` : doneLine("x", body, time)));
}

// `at` left out keeps the time as it is written, and null removes it.
export function editItem(text, ref, body, at) {
  const clean = cleanBody(body);
  if (clean === "" && at === undefined) return text;
  return rewrite(text, ref, ({ mark, body: old, time }) => {
    const was = splitTime(old);
    const next = withTime(clean || was.text, at === undefined ? was.note : at && atNote(at));
    return time === null ? `- [${mark}] ${next}` : doneLine(mark, next, time);
  });
}

export function removeItem(text, ref) {
  const lines = text.split("\n");
  const at = locate(lines, ref);
  if (at < 0) return text;
  const end = endOf(lines, at);
  const tailGone = end === lines.length;
  lines.splice(at, end - at);
  return withoutTail(lines, tailGone);
}

export function clearDone(text) {
  const lines = text.split("\n");
  const kept = [];
  let tailGone = false;
  for (let i = 0; i < lines.length;) {
    const m = ITEM.exec(bare(lines[i]));
    if (m && m[1] !== " ") {
      i = endOf(lines, i);
      tailGone = i === lines.length;
    } else {
      kept.push(lines[i]);
      i += 1;
    }
  }
  return kept.length === lines.length ? text : withoutTail(kept, tailGone);
}

export function setTitle(text, title) {
  const lines = text.split("\n");
  const next = `# ${cleanBody(title)}`;
  if (!TITLE.test(bare(lines[0])) || bare(lines[0]) === next) return text;
  lines[0] = next + lineEnd(lines[0]);
  return lines.join("\n");
}
