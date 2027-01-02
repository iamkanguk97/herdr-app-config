// No herdr import: tests run this file under plain Node.
// `io` is { read(path), write(path, text, expected), list() }: write lands only while the file still holds `expected`.

import { newFile } from "./file.js";
import { fileNameFor } from "./names.js";

const TRIES = 3;

export function findArgs(dir) {
  return [dir, "-maxdepth", "1", "-type", "f", "-name", "*.md", "-print0"];
}

// The exit code is not looked at: a folder that is not there yet prints nothing, and find can fail on one entry after printing the rest.
export function readFind(result) {
  const paths = typeof result?.stdout === "string" ? result.stdout.split("\0") : [];
  return paths.filter((path) => path !== "").map((path) => path.slice(path.lastIndexOf("/") + 1)).sort();
}

export async function applyChange(io, path, change, tries = TRIES) {
  for (let attempt = 0; attempt < tries; attempt++) {
    let text;
    try {
      text = await io.read(path);
    } catch {
      return "failed";
    }
    if (text === null) return "missing";
    const next = change(text);
    if (next === text) return "unchanged";
    try {
      await io.write(path, next, text);
      return "done";
    } catch {
      // Someone else wrote in between: their text is read on the next try and the change made again on it.
    }
  }
  return "failed";
}

export async function createList(io, dir, { name, title, owner }, change, tries = TRIES) {
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const file = fileNameFor(name, await io.list());
      await io.write(`${dir}/${file}`, change(newFile(title, owner)), null);
      return { status: "done", file };
    } catch {
      // The name was taken meanwhile: the folder is listed again.
    }
  }
  return { status: "failed", file: null };
}
