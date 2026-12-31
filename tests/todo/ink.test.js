import { test } from "node:test";
import assert from "node:assert/strict";
import { contrast, over, inkOn } from "../../mods/todo/ink.js";

test("contrast is measured as WCAG does, whichever color comes first", () => {
  assert.equal(contrast("#000000", "#ffffff").toFixed(1), "21.0");
  assert.equal(contrast("#ffffff", "#000000").toFixed(1), "21.0");
  assert.equal(contrast("#777777", "#ffffff").toFixed(2), "4.48");
  assert.equal(contrast("#777777ff", "#777777"), 1);
});

test("a see-through color is mixed with what lies under it", () => {
  assert.equal(over("#ffffff80", "#000000"), "#808080");
  assert.equal(over("#82c3ee24", "#16191d"), "#25313b");
  assert.equal(over("#123456", "#000000"), "#123456");
});

test("an ink too close to its ground gives way to the other one", () => {
  assert.equal(inkOn("#82c3ee", "#25313b", "#eeeeef"), "#82c3ee");
  assert.equal(inkOn("#777777", "#ffffff", "#222222"), "#222222");
});

test("a color that is no #rrggbb is used as it is", () => {
  assert.equal(over("<accent>", "#000000"), "<accent>");
  assert.equal(inkOn("<accent>", "#ffffff", "<foreground>"), "<accent>");
  assert.equal(inkOn("#82c3ee", "#82c3ee24", "#eeeeef"), "#82c3ee");
});
