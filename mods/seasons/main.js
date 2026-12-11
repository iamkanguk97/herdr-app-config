import { View, div } from "gpui-kit";
import { layoutOptions, shared, setShared, checking } from "herdr";
import { seasonFor } from "./season.js";

const SHARED_KEY = "seasons.current";
const HOUR = 60 * 60 * 1000;

export default class Seasons extends View {
  init(props, cx) {
    if (checking()) return;
    // Re-render hourly so "auto" notices a new month.
    cx.timer.every(HOUR, (cx) => cx.notify());
  }

  render() {
    const season = seasonFor(layoutOptions().season);
    // setShared re-renders every mod, so set it only when it changes.
    if (shared(SHARED_KEY) !== season) setShared(SHARED_KEY, season);
    return div().id("seasons").w(0).h(0);
  }
}
