// Loads mods/space-groups/main.js against the fakes.
import { mountView, ids } from "./mount.js";

const { default: SpaceGroups } = await import("../../mods/space-groups/main.js");

export const mount = () => mountView(SpaceGroups);
export { ids };
