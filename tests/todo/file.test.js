import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parse, cleanBody, newFile, stamp, addItem, setDone, editItem, removeItem, clearDone, setTitle,
} from "../../mods/todo/file.js";
import { dayOf } from "../../mods/todo/when.js";

const EXAMPLE = [
  "# herdr-app-config",
  "<!-- project: /Users/me/dev/herdr-app-config -->",
  "",
  "- [ ] README에 할 일 패널 설명 쓰기",
  "- [x] 패널 너비 정하기 <!-- done: 2026-12-30T11:02:00+09:00 -->",
  "",
].join("\n");

const ref = (line, nth = 0) => ({ line, nth });
const texts = (text) => parse(text).items.map((item) => item.text);

test("the spec's example reads as a title, an owner and two items", () => {
  const list = parse(EXAMPLE);
  assert.equal(list.title, "herdr-app-config");
  assert.deepEqual(list.owner, { kind: "project", folder: "/Users/me/dev/herdr-app-config" });
  assert.deepEqual(list.items, [
    { line: "- [ ] README에 할 일 패널 설명 쓰기", nth: 0, text: "README에 할 일 패널 설명 쓰기", at: null, done: false, doneAt: null },
    {
      line: "- [x] 패널 너비 정하기 <!-- done: 2026-12-30T11:02:00+09:00 -->", nth: 0, text: "패널 너비 정하기", at: null, done: true,
      doneAt: Date.parse("2026-12-30T11:02:00+09:00"),
    },
  ]);
});

test("a space's own list names the space by id", () => {
  assert.deepEqual(parse("# JUMBO-APP\n<!-- space: w7 -->\n").owner, { kind: "space", id: "w7" });
});

test("the owner line counts within the first five lines and before the first item", () => {
  assert.deepEqual(parse("\n\n\n\n<!-- space: w7 -->\n").owner, { kind: "space", id: "w7" });
  assert.equal(parse("\n\n\n\n\n<!-- space: w7 -->\n").owner, null);
  assert.equal(parse("- [ ] a\n<!-- space: w7 -->\n").owner, null);
  assert.equal(parse("# notes\n").owner, null);
  assert.equal(parse("<!-- project:  -->\n").owner, null);
});

test("a file with no title line has no title", () => {
  assert.equal(parse("- [ ] a\n").title, null);
  assert.equal(parse("").title, null);
});

test("only lines that start with a box at column 0 are items", () => {
  const text = ["- [ ] open", "- [x] done", "- [X] shouted", "- [ ]", "  - [ ] nested", "* [ ] star", "-[ ] tight", "- [] empty box", "plain"].join("\n");
  assert.deepEqual(parse(text).items.map((item) => [item.text, item.done]), [["open", false], ["done", true], ["shouted", true], ["", false]]);
});

test("a done item with no time, or with a comment that is no time, is done at an unknown time", () => {
  const [plain, odd] = parse("- [x] by hand\n- [x] odd <!-- done: yesterday -->\n").items;
  assert.deepEqual([plain.text, plain.done, plain.doneAt], ["by hand", true, null]);
  assert.deepEqual([odd.text, odd.done, odd.doneAt], ["odd", true, null]);
});

test("equal lines are told apart by their place among themselves", () => {
  assert.deepEqual(parse("- [ ] same\n- [ ] other\n- [ ] same\n").items.map((item) => item.nth), [0, 0, 1]);
});

test("a new item goes after the last item and the indented lines under it", () => {
  assert.equal(addItem("# t\n\n- [ ] a\n  note on a\n\nfooter\n", "b"), "# t\n\n- [ ] a\n  note on a\n- [ ] b\n\nfooter\n");
  assert.equal(addItem(EXAMPLE, "third"), `${EXAMPLE}- [ ] third\n`);
});

test("a new item goes to the end of a file with no item", () => {
  assert.equal(addItem(newFile("t", { kind: "space", id: "w7" }), "a"), "# t\n<!-- space: w7 -->\n\n- [ ] a\n");
  assert.equal(addItem("", "a"), "- [ ] a\n");
  assert.equal(addItem("notes", "a"), "notes\n- [ ] a");
});

test("a new item in a file that ends without a line break keeps it so", () => {
  assert.equal(addItem("- [ ] a", "b"), "- [ ] a\n- [ ] b");
  assert.equal(addItem("x\r\n- [ ] a", "b"), "x\r\n- [ ] a\r\n- [ ] b");
});

test("a file with CRLF line ends gets them on the new line too", () => {
  assert.equal(addItem("# t\r\n\r\n- [ ] a\r\n", "b"), "# t\r\n\r\n- [ ] a\r\n- [ ] b\r\n");
  assert.equal(addItem("notes\r\n", "a"), "notes\r\n- [ ] a\r\n");
});

test("a new item's text is cleaned, and an empty one is not added", () => {
  assert.equal(addItem("", " a\nb "), "- [ ] a b\n");
  assert.equal(addItem(EXAMPLE, " \n "), EXAMPLE);
});

test("ticking writes the done time and unticking removes it", () => {
  const done = setDone("- [ ] body\n", ref("- [ ] body"), "2026-12-30T11:02:00+09:00");
  assert.equal(done, "- [x] body <!-- done: 2026-12-30T11:02:00+09:00 -->\n");
  assert.equal(setDone(done, ref("- [x] body <!-- done: 2026-12-30T11:02:00+09:00 -->"), null), "- [ ] body\n");
  assert.equal(setDone("- [X] by hand\n", ref("- [X] by hand"), null), "- [ ] by hand\n");
});

test("of two equal lines, the second is the one ticked", () => {
  const text = "- [ ] same\n- [ ] other\n- [ ] same\n";
  assert.equal(setDone(text, ref("- [ ] same", 1), "2026-12-30T11:02:00+09:00"), "- [ ] same\n- [ ] other\n- [x] same <!-- done: 2026-12-30T11:02:00+09:00 -->\n");
});

test("an edit keeps the done state and its time", () => {
  assert.equal(editItem("- [ ] old\n", ref("- [ ] old"), "new"), "- [ ] new\n");
  assert.equal(
    editItem(EXAMPLE, ref("- [x] 패널 너비 정하기 <!-- done: 2026-12-30T11:02:00+09:00 -->"), "너비"),
    EXAMPLE.replace("패널 너비 정하기", "너비"),
  );
  assert.equal(editItem("- [ ] old\n", ref("- [ ] old"), "  "), "- [ ] old\n");
});

test("removing an item takes the indented lines right under it, up to a blank line", () => {
  const text = "- [ ] a\n  note\n\tmore\n\n  not a's\n- [ ] b\n";
  assert.equal(removeItem(text, ref("- [ ] a")), "\n  not a's\n- [ ] b\n");
  assert.equal(removeItem(text, ref("- [ ] b")), "- [ ] a\n  note\n\tmore\n\n  not a's\n");
});

test("removing the last line of a file that ends without a line break leaves no stray line end", () => {
  assert.equal(removeItem("a\n- [ ] b", ref("- [ ] b")), "a");
  assert.equal(removeItem("a\r\n- [ ] b", ref("- [ ] b")), "a");
});

test("clearing removes every done item with its indented lines and nothing else", () => {
  const text = "# t\n\n- [x] one\n  its note\n- [ ] two\nnotes\n- [X] three <!-- done: 2026-12-30T11:02:00+09:00 -->\n";
  assert.equal(clearDone(text), "# t\n\n- [ ] two\nnotes\n");
  assert.equal(clearDone("- [ ] two\n"), "- [ ] two\n");
});

test("every edit leaves the other lines as they were, CRLF and a missing last line break included", () => {
  const text = "# t\r\n<!-- space: w7 -->\r\nfree  text \r\n- [ ] a\r\n\t- [ ] nested\r\n- [ ] b";
  const others = (next, changed) => next.split("\n").filter((line) => !changed.some((c) => line.startsWith(c)));
  const base = ["# t\r", "<!-- space: w7 -->\r", "free  text \r"];
  assert.deepEqual(others(setDone(text, ref("- [ ] b"), "2026-12-30T11:02:00+09:00"), ["- [x] b"]), [...base, "- [ ] a\r", "\t- [ ] nested\r"]);
  assert.deepEqual(others(editItem(text, ref("- [ ] a"), "A"), ["- [ ] A"]), [...base, "\t- [ ] nested\r", "- [ ] b"]);
  assert.equal(editItem(text, ref("- [ ] a"), "A").split("\n")[3], "- [ ] A\r");
  assert.equal(removeItem(text, ref("- [ ] a")), "# t\r\n<!-- space: w7 -->\r\nfree  text \r\n- [ ] b");
  assert.equal(setTitle(text, "T"), text.replace("# t\r", "# T\r"));
});

test("an edit of an item that is not there returns the same text", () => {
  for (const missing of [ref("- [ ] gone"), ref("- [ ] README에 할 일 패널 설명 쓰기", 1), ref("# herdr-app-config")]) {
    assert.equal(setDone(EXAMPLE, missing, "2026-12-30T11:02:00+09:00"), EXAMPLE);
    assert.equal(editItem(EXAMPLE, missing, "x"), EXAMPLE);
    assert.equal(removeItem(EXAMPLE, missing), EXAMPLE);
  }
});

test("the title line is replaced, and a file without one is left alone", () => {
  assert.equal(setTitle("# old\n<!-- space: w7 -->\n", "new name"), "# new name\n<!-- space: w7 -->\n");
  assert.equal(setTitle("# same\n", "same"), "# same\n");
  assert.equal(setTitle("- [ ] a\n", "new"), "- [ ] a\n");
});

test("a new file starts with the title and the owner", () => {
  assert.equal(newFile("JUMBO-APP", { kind: "space", id: "w7" }), "# JUMBO-APP\n<!-- space: w7 -->\n\n");
  assert.equal(newFile("herdr-app-config", { kind: "project", folder: "/Users/me/dev/herdr-app-config" }), "# herdr-app-config\n<!-- project: /Users/me/dev/herdr-app-config -->\n\n");
  assert.deepEqual(parse(newFile("a", { kind: "project", folder: "/r/a" })).owner, { kind: "project", folder: "/r/a" });
});

test("line breaks in a body become single spaces", () => {
  assert.equal(cleanBody(" a\r\nb\n c "), "a b c");
});

test("a done time is written in local time with its offset", () => {
  const at = Date.UTC(2026, 11, 30, 2, 2, 0);
  assert.equal(stamp(at, -540), "2026-12-30T11:02:00+09:00");
  assert.equal(stamp(at, 0), "2026-12-30T02:02:00+00:00");
  assert.equal(stamp(at, 210), "2026-12-29T22:32:00-03:30");
  assert.equal(Date.parse(stamp(at, -540)), at);
});

test("what was read back from an added item is what was typed", () => {
  assert.deepEqual(texts(addItem(EXAMPLE, "third")), ["README에 할 일 패널 설명 쓰기", "패널 너비 정하기", "third"]);
});

test("words typed after a done note stay when the to-do is opened, finished and opened again", () => {
  const first = "<!-- done: 2026-12-01T10:00:00+09:00 -->";
  const start = `- [x] foo ${first} trailing words\n`;
  const opened = setDone(start, ref(start.trimEnd()), null);
  assert.equal(opened, `- [ ] foo ${first} trailing words\n`);
  const finished = setDone(opened, ref(opened.trimEnd()), "2026-12-30T11:02:00+09:00");
  assert.equal(finished, `- [x] foo ${first} trailing words <!-- done: 2026-12-30T11:02:00+09:00 -->\n`);
  const [item] = parse(finished).items;
  assert.equal(item.text, `foo ${first} trailing words`);
  assert.equal(item.doneAt, Date.parse("2026-12-30T11:02:00+09:00"));
  assert.equal(setDone(finished, ref(finished.trimEnd()), null), opened);
});

const DONE = "2026-12-30T15:20:00+09:00";
const AT = { day: dayOf(2026, 12, 31), start: 22 * 60, end: 25 * 60 + 30 };
const NOTE = "<!-- at: 2026-12-31 22:00-01:30 -->";

test("a to-do's time is read from the note at the end of its line, before the done note", () => {
  const [open, done, plain] = parse([
    `- [ ] 릴리스 노트 쓰기 ${NOTE}`, `- [x] 패널 디자인 <!-- at: 2026-12-30 14:00-15:30 --> <!-- done: ${DONE} -->`, "- [ ] 아이콘 두께 맞추기", "",
  ].join("\n")).items;
  assert.deepEqual([open.text, open.at, open.done], ["릴리스 노트 쓰기", AT, false]);
  assert.deepEqual([done.text, done.at, done.doneAt], ["패널 디자인", { day: dayOf(2026, 12, 30), start: 840, end: 930 }, Date.parse(DONE)]);
  assert.deepEqual([plain.text, plain.at], ["아이콘 두께 맞추기", null]);
});

test("a time note that is not in the right form is part of the text, and no edit repairs it", () => {
  const line = "- [ ] a <!-- at: 2026-12-31 9:00-10:00 -->";
  const [item] = parse(`${line}\n`).items;
  assert.deepEqual([item.text, item.at], ["a <!-- at: 2026-12-31 9:00-10:00 -->", null]);
  const done = setDone(`${line}\n`, ref(line), DONE);
  assert.equal(done, `- [x] a <!-- at: 2026-12-31 9:00-10:00 --> <!-- done: ${DONE} -->\n`);
  assert.equal(setDone(done, ref(done.trimEnd()), null), `${line}\n`);
});

test("of two time notes on one line the last is the time and the first stays text", () => {
  const [item] = parse(`- [ ] a <!-- at: 2026-12-30 09:00-10:00 --> ${NOTE}\n`).items;
  assert.deepEqual([item.text, item.at], ["a <!-- at: 2026-12-30 09:00-10:00 -->", AT]);
});

test("a tick puts the done note after the time, and an untick leaves the time as it was written", () => {
  for (const note of [NOTE, "<!--at:2026-12-31 22:00-01:30-->", "<!--  at:  2026-12-31 22:00-01:30  -->"]) {
    const open = `- [ ] a ${note}`;
    const done = setDone(`${open}\n`, ref(open), DONE);
    assert.equal(done, `- [x] a ${note} <!-- done: ${DONE} -->\n`);
    assert.deepEqual(parse(done).items[0].at, AT);
    assert.equal(setDone(done, ref(done.trimEnd()), null), `${open}\n`);
  }
});

test("a new item with a time ends in its note", () => {
  assert.equal(addItem("", "a", AT), `- [ ] a ${NOTE}\n`);
  assert.equal(addItem("", "a", null), "- [ ] a\n");
  assert.equal(addItem("", "  ", AT), "");
});

test("an edit of the text leaves the time as it was written, on an open item and on a done one", () => {
  const open = "- [ ] a <!--at:2026-12-31 22:00-01:30-->";
  assert.equal(editItem(`${open}\n`, ref(open), "b"), "- [ ] b <!--at:2026-12-31 22:00-01:30-->\n");
  const done = `- [x] a ${NOTE} <!-- done: ${DONE} -->`;
  assert.equal(editItem(`${done}\n`, ref(done), "b"), `- [x] b ${NOTE} <!-- done: ${DONE} -->\n`);
});

test("an edit can set, change or remove the time together with the text", () => {
  assert.equal(editItem("- [ ] a\r\n", ref("- [ ] a"), "b", AT), `- [ ] b ${NOTE}\r\n`);
  const timed = `- [ ] a ${NOTE}`;
  assert.equal(editItem(timed, ref(timed), "a", { ...AT, start: 23 * 60 }), "- [ ] a <!-- at: 2026-12-31 23:00-01:30 -->");
  assert.equal(editItem(timed, ref(timed), "b", null), "- [ ] b");
  assert.equal(editItem(timed, ref(timed), "  ", null), "- [ ] a");
  assert.equal(editItem(timed, ref(timed), "  "), timed);
});

test("an edit with a time leaves every other line as it was", () => {
  const text = `# t\r\nfree  text \r\n- [ ] a ${NOTE}\r\n\t<!-- at: nested -->\r\n- [ ] b`;
  assert.equal(editItem(text, ref("- [ ] b"), "b", AT), `${text} ${NOTE}`);
  assert.equal(editItem(text, ref(`- [ ] a ${NOTE}`), "a", null), text.replace(` ${NOTE}`, ""));
});
