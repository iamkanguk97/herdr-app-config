import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { DAY, clock, sameAt, lengthText, dayText, partsOf } from "./when.js";
import { ticksOf } from "./agenda.js";
import {
  STEP, setStart, setEnd, stepStart, stepEnd, setLength, setDay, dragTo, clashOf, barOf, monthOf, weeksOf, shiftMonth, monthText,
} from "./timing.js";
import { icon, digits, faded } from "./look.js";
import { track, bar, labels, leftOf } from "./strip.js";

const LENGTHS = [30, 60, 90, 120];
const HINT = "Drag the ends of the bar, or press ↑ ↓ in a field";
const ENDS = ["start", "end"];

// The two time fields, the lengths, the day and the bar. `at` is always a good time: a field that holds none is put
// back to the last one that was. `changed(cx)` runs when the person changes the time.
export class Controls {
  constructor(at, changed) {
    this.at = at;
    this.changed = changed;
    this.error = null;
    this.month = null;
    this.drag = null;
    this.closed = false;
    this.fields = {};
    this.written = {};
    for (const which of ENDS) {
      const input = InputState.new({ value: clock(at[which]) });
      this.written[which] = input.value();
      const leave = (_e, cx) => {
        if (!this.closed) this.settle(which, cx);
      };
      input.on("submit", leave);
      input.on("blur", leave);
      input.on("change", (_e, cx) => {
        if (this.closed || input.value() === this.written[which]) return;
        this.error = null;
        cx.notify();
      });
      this.fields[which] = input;
    }
  }

  // Shows a time that was set elsewhere.
  show(at) {
    this.at = at;
    this.error = null;
    for (const which of ENDS) {
      this.written[which] = clock(at[which]);
      this.fields[which].set_value(this.written[which]);
    }
  }

  set(at, cx) {
    const same = sameAt(at, this.at);
    this.show(at);
    if (!same) this.changed(cx);
    cx.notify();
  }

  // Takes what a field holds. False when it was no time.
  settle(which, cx) {
    const text = this.fields[which].value();
    if (text === this.written[which]) return true;
    const { at, error } = which === "start" ? setStart(this.at, text) : setEnd(this.at, text);
    this.set(at ?? this.at, cx);
    this.error = error ?? null;
    return error === undefined;
  }

  settleAll(cx) {
    const start = this.settle("start", cx);
    const error = this.error;
    const end = this.settle("end", cx);
    if (end) this.error = error;
    return start && end;
  }

  step(which, by, cx) {
    this.settle(which, cx);
    this.set(which === "start" ? stepStart(this.at, by) : stepEnd(this.at, by), cx);
  }

  // A press on a length or a day leaves the fields as they are being typed, so what they hold is taken first.
  after(cx, act) {
    if (this.settleAll(cx)) act();
    else cx.notify();
  }

  // Gives back the fields for the caller to free once they are no longer drawn.
  close() {
    this.closed = true;
    const inputs = ENDS.map((which) => this.fields[which]);
    for (const input of inputs) input.blur();
    return inputs;
  }

  dragged(e, cx) {
    if (!this.drag) return;
    if (e.pressed_button !== "left") {
      this.release(cx);
      return;
    }
    const { which, range } = this.drag;
    const at = dragTo(this.at, which, range.from + (e.local_position.x / e.bounds.width) * (range.to - range.from));
    if (!sameAt(at, this.at)) this.set(at, cx);
  }

  release(cx) {
    if (!this.drag) return;
    this.drag = null;
    cx.notify();
  }

  // `now` and `others` are the panel's: the day and minute, and the to-dos beside this one.
  draw(t, now, others) {
    return [
      this.times(t), this.status(t, others), this.lengths(t), this.days(t, now), ...(this.month ? [this.calendar(t, now)] : []), this.strip(t, others),
    ];
  }

  times(t) {
    const field = (which, label) => v_flex().id(which).gap(4).flex_none().text_size(11).text_color(t.muted)
      .on_key_down((e, cx) => {
        if (e.keystroke !== "up" && e.keystroke !== "down") return;
        cx.stop_propagation();
        this.step(which, e.keystroke === "up" ? STEP : -STEP, cx);
      })
      .child(label)
      .child(digits(Input.new(this.fields[which])).w(68).h(30).px(10).rounded(6).border(1).border_color(t.input).bg(t.chrome).text_size(13).text_color(t.foreground));
    const { start, end } = this.at;
    return h_flex().gap(8).items_end()
      .child(field("start", "Start"))
      .child(h_flex().h(30).items_center().text_color(t.dim).child("–"))
      .child(field("end", "End"))
      .child(div().flex_1())
      .child(h_flex().id("length").h(30).min_w(0).items_center().text_size(12).text_color(t.muted)
        .child(div().min_w(0).truncate().child(`${lengthText(end - start)}${end > DAY ? " · ends next day" : ""}`)));
  }

  status(t, others) {
    const clash = clashOf(this.at, others);
    const [text, color] = this.error !== null ? [this.error, t.ansi1] : clash ? [clash.text, t.blocked] : [HINT, t.muted];
    return div().id("status").mt(-4).min_h(15).line_height("15px").text_size(11).text_color(color).truncate().child(text);
  }

  chip(t, id, label, on, click) {
    return h_flex().id(id).h(24).px(9).flex_none().items_center().rounded(6).border(1).border_color(t.border).text_size(12)
      .bg(on ? t.selected : t.background).text_color(on ? t.foreground : t.muted)
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => click(cx))
      .child(label);
  }

  labeled(t, label, chips) {
    return h_flex().gap(4).items_start()
      .child(h_flex().w(44).h(24).flex_none().items_center().text_size(11).text_color(t.muted).child(label))
      .child(h_flex().flex_1().min_w(0).flex_wrap().gap(4).children(chips));
  }

  lengths(t) {
    const length = this.at.end - this.at.start;
    return this.labeled(t, "Length", LENGTHS.map((minutes) =>
      this.chip(t, `length-${minutes}`, lengthText(minutes), length === minutes, (cx) =>
        this.after(cx, () => this.set(setLength(this.at, minutes), cx)))));
  }

  days(t, now) {
    const { day } = this.at;
    const other = day !== now.day && day !== now.day + 1;
    return this.labeled(t, "Day", [
      this.chip(t, "day-today", "Today", day === now.day, (cx) => this.pickDay(cx, now.day)),
      this.chip(t, "day-tomorrow", "Tomorrow", day === now.day + 1, (cx) => this.pickDay(cx, now.day + 1)),
      this.chip(t, "day-pick", other ? dayText(day) : "Pick a day", other, (cx) => this.after(cx, () => {
        this.month = this.month ? null : monthOf(Math.max(day, now.day));
        cx.notify();
      })),
    ]);
  }

  pickDay(cx, day) {
    this.after(cx, () => {
      this.month = null;
      this.set(setDay(this.at, day), cx);
    });
  }

  calendar(t, now) {
    const turn = (by) => (_e, cx) => {
      this.month = shiftMonth(this.month, by);
      cx.notify();
    };
    const arrow = (id, name, can, by) => h_flex().id(id).size(24).flex_none().items_center().justify_center().rounded(6)
      .text_color(can ? t.muted : t.border)
      .when(can, (el) => el.hover((s) => s.bg(t.hover)).on_click(turn(by)))
      .child(icon(name).size(12));
    const first = monthOf(now.day);
    const back = this.month.year > first.year || (this.month.year === first.year && this.month.month > first.month);
    const date = (day) => {
      const open = day >= now.day;
      const { month, date: number } = partsOf(day);
      const on = day === this.at.day;
      return h_flex().id(`date-${day}`).h(24).flex_1().items_center().justify_center().rounded(6).text_size(12)
        .text_color(!open ? t.dim : on ? t.foreground : month === this.month.month ? t.muted : t.dim)
        .when(!open, (el) => el.opacity(0.5))
        .when(on, (el) => el.bg(t.selected))
        .when(day === now.day, (el) => el.font_semibold())
        .when(open, (el) => el.when(!on, (cell) => cell.hover((s) => s.bg(t.hover))).on_click((_e, cx) => this.pickDay(cx, day)))
        .child(String(number));
    };
    return v_flex().id("month").gap(2)
      .child(h_flex().items_center()
        .child(arrow("month-back", "chevron-left", back, -1))
        .child(div().id("month-name").flex_1().text_center().text_size(12).child(monthText(this.month)))
        .child(arrow("month-on", "chevron-right", true, 1)))
      .child(h_flex().children(["S", "M", "T", "W", "T", "F", "S"].map((name) => div().flex_1().text_center().text_size(11).text_color(t.dim).child(name))))
      .children(weeksOf(this.month).map((week) => h_flex().children(week.map(date))));
  }

  strip(t, others) {
    const shown = barOf(this.at, others);
    const range = this.drag?.range ?? { from: shown.from, to: shown.to };
    const clash = clashOf(this.at, others);
    const handle = (which, minute) => h_flex().id(`bar-${which}`).absolute().left(leftOf(minute, range)).top(0).w(16).h(22).ml(-8)
      .items_center().justify_center().cursor_ew_resize()
      .on_mouse_down("left", (_e, cx) => {
        cx.stop_propagation();
        this.settleAll(cx);
        this.drag = { which, range };
        cx.notify();
      })
      .child(div().w(10).h(20).rounded(5).border(2).border_color(t.background).bg(t.accent));
    return div().id("bar").relative().h(38)
      .on_window_mouse_move((e, cx) => this.dragged(e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.release(cx))
      .child(track(t, 8))
      .children(shown.others.map((part) => bar(range, part, 8, faded(t.foreground, "4d"))))
      .child(bar(range, shown.own, 8, t.accent))
      .children((clash?.areas ?? []).map((area) => bar(range, area, 8, t.blocked, true)))
      .children(labels(t, range, ticksOf(range), 24))
      .child(handle("start", shown.own.from))
      .child(handle("end", shown.own.to));
  }
}
