import { View, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, layout, run, setShared, nextCommand, checking } from "herdr";
import { isShown } from "./shown.js";

const PANEL = "todo";
const OPENED_KEY = "todo.opened";
const ICON = "mods/todo-button/icons/todo.svg";

export default class TodoButton extends View {
  init(_props, cx) {
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        // Before acting: a loop left over from an older build of this file ends here, at its use of cx.
        cx.notify();
        if (command === "toggle") this.flip();
      }
    });
  }

  flip() {
    if (isShown(layout(), PANEL)) {
      // The panel can hear a command only while it is shown.
      run("todo.blur");
      run("layout.hide", { id: PANEL });
    } else {
      // A shared time, not a command: the panel's copy may not have started when this runs.
      setShared(OPENED_KEY, Date.now());
      run("layout.show", { id: PANEL });
    }
  }

  render() {
    const t = theme();
    const on = isShown(layout(), PANEL);
    return h_flex().size_full().min_w(0).pr(10).items_center().justify_end().bg(t.chrome).border_b(1).border_color(t.border)
      .child(h_flex().id("todo-button").h(26).px(8).gap(5).flex_none().items_center().rounded(6).text_size(12)
        .bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted).hover((s) => s.bg(t.hover))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => this.flip())
        .child(svg(ICON).size(14))
        .child("Todo"));
  }
}
