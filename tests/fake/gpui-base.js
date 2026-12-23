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
  new: ({ value = "" } = {}) => {
    let text = value;
    const handlers = {};
    return {
      value: () => text,
      set_value: (next) => {
        text = next;
      },
      on: (event, handler) => {
        handlers[event] = handler;
        return true;
      },
      emit: (event) => handlers[event]?.({}, {}),
      focus: () => {},
      blur: () => {},
      set_selected_range: () => {},
      release: () => true,
    };
  },
};

export const Input = { new: () => element("input") };
