// A SpaceInfo as spaces() gives it; `index` follows the array the caller builds.
export function space(id, more = {}) {
  return {
    id, index: 0, name: id, named: false, folder: `/work/${id}`, machine: null,
    branch: null, active: false, status: null, tabs: [], ...more,
  };
}

export function list(...items) {
  return items.map((s, i) => ({ ...(typeof s === "string" ? space(s) : s), index: i + 1 }));
}

export const READY = [{ name: null, layout: "ready" }];

export const main = (repo) => ({ repo, linked: false, ahead: null, behind: null });
export const linked = (repo) => ({ repo, linked: true, ahead: null, behind: null });
export const plain = { repo: null, linked: false, ahead: null, behind: null };

export function plainFacts(spaces) {
  return Object.fromEntries(spaces.map((s) => [s.id, plain]));
}

export const g = (id, spaces, color = "red", name = id) => ({ id, name, color, spaces });
export const NONE = { groups: [], machines: [] };

// A small linear congruential generator: random tests repeat exactly.
export function seeded(seed) {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

export function shuffle(r, items) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
