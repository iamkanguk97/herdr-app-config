// The seasons mod. It works out the season from the layout's options and the
// date and shares it as "seasons.current", so panels can follow the season too.
// Later steps add the season's theme (1-3) and its effect (1-4).
import { View, div } from "gpui-kit";
import { layoutOptions, shared, setShared, checking } from "herdr";
import { seasonFor } from "./season.js";

const SHARED_KEY = "seasons.current";
const HOUR = 60 * 60 * 1000;

export default class Seasons extends View {
  init(props, cx) {
    // "auto" follows the date: look again every hour so a new month is noticed.
    // Option changes need no timer; Herdr re-renders when they change.
    if (checking()) return;
    cx.timer.every(HOUR, (cx) => cx.notify());
  }

  render() {
    const season = seasonFor(layoutOptions().season);
    // Setting a shared value re-renders every mod, so only set it when it changes.
    if (shared(SHARED_KEY) !== season) setShared(SHARED_KEY, season);
    return div().id("seasons").w(0).h(0);
  }
}
