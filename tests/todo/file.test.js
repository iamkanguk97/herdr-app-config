import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parse, cleanBody, newFile, stamp, addItem, setDone, editItem, removeItem, clearDone, setTitle,
} from "../../mods/todo/file.js";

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
    { line: "- [ ] README에 할 일 패널 설명 쓰기", nth: 0, text: "README에 할 일 패널 설명 쓰기", done: false, doneAt: null },
    {
      line: "- [x] 패널 너비 정하기 <!-- done: 2026-12-30T11:02:00+09:00 -->", nth: 0, text: "패널 너비 정하기", done: true,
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
