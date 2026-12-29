// No herdr import: tests run this file under plain Node.

import { parentsOf } from "./git.js";
import { arrange, emptyGroups, seatEmpty } from "./order.js";
import { titleOf } from "./view.js";

export const LOCAL_NAME = "This computer";

const URGENCY = ["blocked", "done", "working", "idle"];
// Herdr's runtime (QuickJS-ng) has no Intl.Segmenter, so a leading emoji is matched by hand.
const PART = "\\p{Extended_Pictographic}(?:\\uFE0F|\\p{Emoji_Modifier})?";
const LEADING_EMOJI = new RegExp(`^(?:\\p{Regional_Indicator}{2}|${PART}(?:\\u200D${PART})*)`, "u");

export function markFor(name) {
  const emoji = name.match(LEADING_EMOJI);
  return emoji ? emoji[0] : ([...name][0] ?? "").toUpperCase();
}

export function mostUrgent(statuses) {
  return URGENCY.find((s) => statuses.includes(s)) ?? null;
}

export function buildRows({ spaces, groups, facts, colors, folded, machines, aside = [] }) {
  const parents = parentsOf(spaces, facts);
  const byId = new Map(spaces.map((s) => [s.id, s]));
  const groupById = new Map(groups.map((x) => [x.id, x]));
  const headers = spaces.some((s) => s.machine !== null);
  const out = [];

  const spaceRow = (id, entry, group, child) => {
    const s = byId.get(id);
    const f = facts[id];
    const branch = f?.repo && f.branch !== undefined ? f.branch : s.branch;
    const linked = f?.linked ?? false;
    return {
      kind: "space", key: `space:${id}`, id, machine: s.machine, entry, name: s.name,
      title: titleOf({ name: s.name, named: s.named, branch, linked }), mark: markFor(s.name),
      branch, changed: f?.changed ?? null, ahead: f?.ahead ?? null, behind: f?.behind ?? null, active: s.active, status: s.status,
      color: Object.hasOwn(colors, id) ? colors[id] : null, child, linked, parent: child ? parents[id] : null,
      group, groupColor: group === null ? null : groupById.get(group).color, draggable: !child, aside: aside.includes(id),
    };
  };

  const emptyRow = (x, where) => ({
    kind: "group", key: `group:${x.id}`, group: x.id, name: x.name, color: x.color,
    folded: false, count: 0, status: null, current: false, draggable: true, empty: true, ...where,
  });

  const empty = spaces.length === 0 ? [] : emptyGroups(spaces, groups, parents, machines);
  const blocks = seatEmpty(arrange(spaces, groups, parents), empty);
  // A seat in a folded machine's block is hidden with the block, not drawn at the end.
  const seated = new Set(blocks.flatMap((b) => b.entries.filter((e) => e.id === null).map((e) => e.group)));
  for (const { machine, entries } of blocks) {
    if (headers) {
      const count = entries.reduce((n, e) => (e.id === null ? n : n + 1 + e.children.length), 0);
      const isFolded = folded.machines.includes(machine);
      out.push({ kind: "machine", key: `machine:${machine ?? ""}`, machine, name: machine ?? LOCAL_NAME, folded: isFolded, count });
      if (isFolded) continue;
    }
    entries.forEach((e, i) => {
      if (e.id === null) {
        out.push(emptyRow(groupById.get(e.group), { machine, entry: i }));
        return;
      }
      if (e.group !== null && entries[i - 1]?.group !== e.group) {
        let end = i;
        while (entries[end]?.group === e.group) end++;
        const inside = entries.slice(i, end).flatMap((m) => [m.id, ...m.children]).map((id) => byId.get(id));
        const x = groupById.get(e.group);
        const isFolded = folded.groups.includes(e.group);
        out.push({
          kind: "group", key: `group:${x.id}`, group: x.id, machine, entry: i, name: x.name, color: x.color,
          folded: isFolded, count: inside.length, status: mostUrgent(inside.map((s) => s.status)),
          current: isFolded && inside.some((s) => s.active), draggable: true, empty: false,
        });
      }
      if (e.group !== null && folded.groups.includes(e.group)) return;
      out.push(spaceRow(e.id, i, e.group, false));
      for (const c of e.children) out.push(spaceRow(c, i, e.group, true));
    });
  }
  for (const x of empty) if (!seated.has(x.id)) out.push(emptyRow(x, {}));
  return out;
}
