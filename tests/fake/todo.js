// Loads mods/todo/main.js against the fakes.
import { mountView, ids } from "./mount.js";
import { host } from "./herdr.js";

const { default: Todo } = await import("../../mods/todo/main.js");

export function mount() {
  host.mod = "todo";
  return mountView(Todo);
}

export { ids };
