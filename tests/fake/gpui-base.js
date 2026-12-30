// Stands in for Herdr's `gpui-base` module.
import { element } from "./gpui-kit.js";
import { host } from "./herdr.js";

export const h_flex = () => element("h_flex");
export const v_flex = () => element("v_flex");

export const ScrollHandle = {
  new: () => ({
    scroll_to_item: (index) => host.scrolled.push(index),
    release: () => true,
  }),
};

export const InputState = {
  new: ({ value = "", placeholder } = {}) => {
    let text = value;
    const handlers = {};
    const state = {
      placeholder,
      value: () => text,
      set_value: (next) => {
        text = next;
      },
      on: (event, handler) => {
        handlers[event] = handler;
        return true;
      },
      // A test passes the harness's cx when the handler redraws or starts work.
      emit: (event, cx = {}) => handlers[event]?.({}, cx),
      // The blur event comes after the call, as focus moves away, not inside it.
      focus: () => {
        const before = host.typing;
        if (before === state) return;
        host.typing = state;
        if (before) host.events.push((cx) => before.emit("blur", cx));
      },
      blur: () => {
        if (host.typing !== state) return;
        host.typing = null;
        host.events.push((cx) => state.emit("blur", cx));
      },
      set_selected_range: (range) => {
        state.range = range;
      },
      release: () => {
        state.released = true;
        return true;
      },
    };
    return state;
  },
};

// `src` is the state the field shows, so a test can type into what it finds in the tree.
export const Input = { new: (state) => element("input", state) };
