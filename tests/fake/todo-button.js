// Loads mods/todo-button/main.js against the fakes.
import { mountView } from "./mount.js";
import { host } from "./herdr.js";

const { default: TodoButton } = await import("../../mods/todo-button/main.js");

export function mount() {
  host.mod = "todo-button";
  return mountView(TodoButton);
}
