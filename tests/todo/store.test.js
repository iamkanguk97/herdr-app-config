import { test } from "node:test";
import assert from "node:assert/strict";
import { findArgs, readFind, applyChange, createList } from "../../mods/todo/store.js";
import { addItem } from "../../mods/todo/file.js";

const DIR = "/home/me/.local/share/herdr-todo";
const PATH = `${DIR}/app.md`;
const OWNER = { kind: "project", folder: "/r/app" };

// Files in memory with Herdr's rule for a write: it lands only if the file still holds what the writer read.
// `afterRead` runs once a read has answered, as another program writing in between would.
function memory(files = {}) {
  const held = new Map(Object.entries(files));
  const io = {
    writes: [],
    afterRead: null,
    read: async (path) => {
      const text = held.has(path) ? held.get(path) : null;
      io.afterRead?.(held);
      return text;
    },
    write: async (path, text, expected) => {
      if ((held.has(path) ? held.get(path) : null) !== expected) throw new Error("the file changed");
      held.set(path, text);
      io.writes.push([path, text, expected]);
    },
    list: async () => [...held.keys()].filter((path) => path.startsWith(`${DIR}/`)).map((path) => path.slice(DIR.length + 1)),
  };
  return { io, held };
}

test("the folder is listed one level deep, Markdown files only, names ended by NUL", () => {
  assert.deepEqual(findArgs(DIR), [DIR, "-maxdepth", "1", "-type", "f", "-name", "*.md", "-print0"]);
});

test("find's answer is read as file names in order", () => {
  const stdout = `${DIR}/zed.md\0${DIR}/app.md\0${DIR}/할 일.md\0`;
  assert.deepEqual(readFind({ code: 0, stdout, stderr: "" }), ["app.md", "zed.md", "할 일.md"]);
  assert.deepEqual(readFind({ code: 0, stdout: "", stderr: "" }), []);
});

test("a folder that is not there yet lists nothing", () => {
  assert.deepEqual(readFind({ code: 1, stdout: "", stderr: "find: No such file or directory" }), []);
  assert.deepEqual(readFind(undefined), []);
});

test("a change is written against the text it was made from", async () => {
  const { io, held } = memory({ [PATH]: "- [ ] a\n" });
  assert.equal(await applyChange(io, PATH, (text) => addItem(text, "b")), "done");
  assert.equal(held.get(PATH), "- [ ] a\n- [ ] b\n");
  assert.deepEqual(io.writes, [[PATH, "- [ ] a\n- [ ] b\n", "- [ ] a\n"]]);
});

test("a change that changes nothing writes nothing", async () => {
  const { io } = memory({ [PATH]: "- [ ] a\n" });
  assert.equal(await applyChange(io, PATH, (text) => text), "unchanged");
  assert.deepEqual(io.writes, []);
});

test("a file that is gone is not made again by a change", async () => {
  const { io, held } = memory();
  assert.equal(await applyChange(io, PATH, (text) => addItem(text, "b")), "missing");
  assert.equal(held.has(PATH), false);
});

test("a line added outside between the read and the write stays, and the change lands after it", async () => {
  const { io, held } = memory({ [PATH]: "- [ ] a\n" });
  io.afterRead = (files) => {
    io.afterRead = null;
    files.set(PATH, "- [ ] a\n- [ ] from the editor\n");
  };
  assert.equal(await applyChange(io, PATH, (text) => addItem(text, "from the panel")), "done");
  assert.equal(held.get(PATH), "- [ ] a\n- [ ] from the editor\n- [ ] from the panel\n");
});

test("after three tries on a file that keeps changing, the change is given up and the file is the other writer's", async () => {
  const { io, held } = memory({ [PATH]: "0\n" });
  let n = 0;
  io.afterRead = (files) => files.set(PATH, `${++n}\n`);
  assert.equal(await applyChange(io, PATH, (text) => addItem(text, "mine")), "failed");
  assert.equal(held.get(PATH), "3\n");
  assert.deepEqual(io.writes, []);
});

test("a file that cannot be read any more fails the change", async () => {
  const { io } = memory({ [PATH]: "- [ ] a\n" });
  io.read = async () => {
    throw new Error("larger than 1 MiB");
  };
  assert.equal(await applyChange(io, PATH, (text) => addItem(text, "b")), "failed");
  assert.deepEqual(io.writes, []);
});

test("a project's first to-do makes its file, named after it, with the title and the owner", async () => {
  const { io, held } = memory();
  const made = await createList(io, DIR, { name: "app", title: "app", owner: OWNER }, (text) => addItem(text, "first"));
  assert.deepEqual(made, { status: "done", file: "app.md" });
  assert.equal(held.get(PATH), "# app\n<!-- project: /r/app -->\n\n- [ ] first\n");
  assert.deepEqual(io.writes.map(([path, , expected]) => [path, expected]), [[PATH, null]]);
});

test("a new file never takes a name that is in use", async () => {
  const { io, held } = memory({ [PATH]: "someone else's\n" });
  const made = await createList(io, DIR, { name: "app", title: "app", owner: OWNER }, (text) => addItem(text, "first"));
  assert.deepEqual(made, { status: "done", file: "app-2.md" });
  assert.equal(held.get(PATH), "someone else's\n");
});

test("a name taken between the listing and the write is left alone, and the next name is used", async () => {
  const { io, held } = memory();
  const list = io.list;
  let listed = 0;
  io.list = async () => {
    const names = await list();
    if (++listed === 1) held.set(PATH, "made meanwhile\n");
    return names;
  };
  const made = await createList(io, DIR, { name: "app", title: "app", owner: OWNER }, (text) => addItem(text, "first"));
  assert.deepEqual(made, { status: "done", file: "app-2.md" });
  assert.equal(held.get(PATH), "made meanwhile\n");
  assert.equal(listed, 2);
});

test("a folder that cannot be written gives up after three tries", async () => {
  const { io } = memory();
  io.write = async () => {
    throw new Error("permission denied");
  };
  assert.deepEqual(await createList(io, DIR, { name: "app", title: "app", owner: OWNER }, (text) => text), { status: "failed", file: null });
});
