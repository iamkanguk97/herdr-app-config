// No herdr import: tests run this file under plain Node.

export const GIT_ARGS = {
  toplevel: ["rev-parse", "--path-format=absolute", "--show-toplevel"],
  common: ["rev-parse", "--path-format=absolute", "--git-common-dir"],
  counts: ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"],
  branch: ["symbolic-ref", "--quiet", "--short", "HEAD"],
  // A plain status writes the index and can hold its lock just when the person's own git needs it.
  changes: ["--no-optional-locks", "status", "--porcelain", "--untracked-files=all"],
  remotes: ["for-each-ref", "--count=1", "refs/remotes"],
  unpushed: ["rev-list", "--count", "HEAD", "--not", "--remotes"],
};

// A submodule's git folder is not its own either, but in the repository around it.
const SUBMODULE = /\/\.git\/modules\//;

const PLAIN = { repo: null, linked: false, ahead: null, behind: null };

function path(result) {
  if (!result || result.code !== 0) return null;
  const p = result.stdout.trim();
  return p === "" ? null : p.length > 1 ? p.replace(/\/+$/, "") : p;
}

function aheadBehind(counts) {
  const m = counts?.code === 0 ? counts.stdout.trim().match(/^(\d+)\s+(\d+)$/) : null;
  return { ahead: m ? Number(m[1]) : null, behind: m ? Number(m[2]) : null };
}

export function gitFacts(toplevel, common, counts) {
  const top = path(toplevel);
  const repo = path(common);
  if (top === null || repo === null) return { ...PLAIN };
  return { repo, linked: repo !== `${top}/.git` && !SUBMODULE.test(repo), ...aheadBehind(counts) };
}

// What the view stores for an exec that rejected (unreachable machine, timeout): git was not asked,
// which is not the same as git saying "not a repository".
export const REJECTED = Object.freeze({ rejected: true });

export function withCounts(fact, counts) {
  if (!fact?.repo || counts === REJECTED) return fact;
  const { ahead, behind } = aheadBehind(counts);
  return ahead === fact.ahead && behind === fact.behind ? fact : { ...fact, ahead, behind };
}

// symbolic-ref --quiet exits 1 only for a detached HEAD; any other failure (a broken or locked repository)
// says nothing about the branch. undefined: unknown.
export function branchOf(result) {
  if (!result || result === REJECTED || (result.code !== 0 && result.code !== 1)) return undefined;
  const name = result.code === 0 ? result.stdout.trim() : "";
  return name === "" ? null : name;
}

// The branch comes from git in the same folder as the rest: SpaceInfo.branch can name another
// terminal's branch, or none, while the counts are this folder's.
export function withBranch(fact, result) {
  const branch = branchOf(result);
  if (!fact?.repo || branch === undefined) return fact;
  return fact.branch === branch ? fact : { ...fact, branch };
}

export function withChanges(fact, result) {
  if (!fact?.repo || result?.code !== 0) return fact;
  const changed = result.stdout.split("\n").filter((line) => line !== "").length;
  return fact.changed === changed ? fact : { ...fact, changed };
}

const repoKey = (space, repo) => JSON.stringify([space.machine, repo]);

export function parentsOf(spaces, facts) {
  const mains = new Map();
  for (const s of spaces) {
    const f = facts[s.id];
    if (f?.repo && !f.linked && !mains.has(repoKey(s, f.repo))) mains.set(repoKey(s, f.repo), s.id);
  }
  const parents = {};
  for (const s of spaces) {
    const f = facts[s.id];
    const parent = f?.repo && f.linked ? mains.get(repoKey(s, f.repo)) : undefined;
    if (parent !== undefined) parents[s.id] = parent;
  }
  return parents;
}

export function withWorktrees(id, spaces, facts) {
  const parents = parentsOf(spaces, facts);
  return [id, ...spaces.filter((s) => parents[s.id] === id).map((s) => s.id)];
}

export function listed(spaces, machines) {
  return spaces.length > 0 && machines.every((m) => m.layout === "ready");
}

export function settled(spaces, machines, facts) {
  return listed(spaces, machines) && spaces.every((s) => Object.hasOwn(facts, s.id));
}
