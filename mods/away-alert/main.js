import { View, div } from "gpui-kit";
import { agents, appHome, checking, exec, notify, window } from "herdr";
import { statuses, notesFor } from "./changes.js";

// A hidden window is not drawn, so render cannot be relied on to notice a change; timers keep running.
const POLL = 2000;

export default class AwayAlert extends View {
  init(_props, cx) {
    this.seen = statuses(agents());
    if (checking()) return;
    cx.timer.every(POLL, (cx) => this.look(cx));
  }

  render() {
    // What happens in view is noted at once, so leaving within one poll does not report it.
    if (!away()) this.seen = statuses(agents());
    return div().id("away-alert").w(0).h(0);
  }

  look(cx) {
    if (window()?.platform !== "macos") return;
    if (!this.prepared) {
      this.prepared = true;
      cx.spawn(prepare);
    }
    const now = agents();
    const notes = away() ? notesFor(this.seen, now) : [];
    this.seen = statuses(now);
    for (const { title, body } of notes) cx.spawn(() => openNotifier(title, body));
  }
}

const away = () => window()?.active === false;
const folder = () => `${appHome()}/data/away-alert`;
const openNotifier = (...args) => exec("open", ["-g", "-n", `${folder()}/Herdr.app`, "--args", ...args]);

async function prepare() {
  const made = await exec("bash", [`${appHome()}/mods/away-alert/notifier.sh`, folder()]);
  if (made.code !== 0) notify({ title: "Mac notifications are off", body: made.stderr.trim(), level: "warning" });
  // Asked now, so the first agent to finish is not lost to macOS's question.
  else if (made.stdout.trim() === "built") await openNotifier("allow");
}
