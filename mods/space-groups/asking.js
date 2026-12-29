// No herdr import: tests run this file under plain Node.
// Asking git about spaces: what an answer means, what a failure means, and when to ask again.
// failed: { [spaceId]: { tries, at, known } }, known being the facts held before the first failure.

import { GIT_ARGS, REJECTED, gitFacts, withBranch, branchOf } from "./git.js";

// A first failure keeps the space's facts unknown (no moves, no pruning) until one quick retry;
// after that a guess stands so a machine that stays away cannot hold the list still for good.
export const RETRY_AFTER = 5000;

const PLAIN = gitFacts(null, null, null);

export function sameFacts(a, b) {
  return !!a && !!b && a.repo === b.repo && a.linked === b.linked && a.ahead === b.ahead && a.behind === b.behind
    && a.branch === b.branch && a.changed === b.changed;
}

// A branch never pushed, or whose remote branch is gone, has nothing to be compared with: then ahead is
// what no remote branch has. Without a remote that would be the whole history, so there it is not counted.
export async function askCounts(git) {
  const counts = await git(GIT_ARGS.counts);
  if (counts === REJECTED || counts.code === 0) return counts;
  const remotes = await git(GIT_ARGS.remotes);
  if (remotes === REJECTED) return REJECTED;
  if (remotes.code !== 0 || remotes.stdout.trim() === "") return counts;
  const unpushed = await git(GIT_ARGS.unpushed);
  if (unpushed === REJECTED) return REJECTED;
  return unpushed.code === 0 ? { ...unpushed, stdout: `${unpushed.stdout.trim()}\t0` } : counts;
}

// The number of changed files is asked for afterwards; until then the one known stands.
// top, common, counts, branch: ExecResults, REJECTED, or null when not run.
export function answer({ top, common, counts, branch, old }) {
  if (top === REJECTED || common === REJECTED) return { failed: true };
  let fact = gitFacts(top, common, counts === REJECTED ? null : counts);
  const same = fact.repo && old?.repo === fact.repo;
  if (counts === REJECTED && same) fact = { ...fact, ahead: old.ahead, behind: old.behind };
  if (branchOf(branch) === undefined && same && old.branch !== undefined) fact = { ...fact, branch: old.branch };
  if (same && old.changed !== undefined) fact = { ...fact, changed: old.changed };
  return { fact: withBranch(fact, branch) };
}

export function afterFailure({ facts, failed, id, now }) {
  const prior = failed[id];
  const tries = (prior?.tries ?? 0) + 1;
  const known = Object.hasOwn(facts, id) ? facts[id] : prior?.known ?? null;
  const nextFailed = { ...failed, [id]: { tries, at: now, known } };
  if (tries === 1) {
    const rest = { ...facts };
    delete rest[id];
    return { facts: rest, failed: nextFailed };
  }
  return { facts: { ...facts, [id]: known ?? PLAIN }, failed: nextFailed };
}

export function afterSuccess({ facts, failed, id, fact }) {
  let nextFailed = failed;
  if (Object.hasOwn(failed, id)) {
    nextFailed = { ...failed };
    delete nextFailed[id];
  }
  if (sameFacts(facts[id], fact)) return { facts, failed: nextFailed, changed: false };
  return { facts: { ...facts, [id]: fact }, failed: nextFailed, changed: true };
}

// asking: ids being asked or waiting in the queue; they are left alone until that answer is in.
export function retryAt(failed, asking) {
  const times = Object.entries(failed)
    .filter(([id, f]) => f.tries === 1 && !asking.has(id))
    .map(([, f]) => f.at + RETRY_AFTER);
  return times.length > 0 ? Math.min(...times) : null;
}

// tick: the slow refresh, which runs only while the window can be seen.
export function dueRetries(failed, now, tick, asking) {
  return Object.entries(failed)
    .filter(([id, f]) => !asking.has(id) && (f.tries === 1 ? now >= f.at + RETRY_AFTER : tick))
    .map(([id]) => id);
}

export function tickJobs({ facts, failed, now, asking }) {
  const counts = Object.entries(facts)
    .filter(([id, f]) => f.repo && !Object.hasOwn(failed, id))
    .map(([id]) => ({ id, all: false }));
  return [...counts, ...dueRetries(failed, now, true, asking).map((id) => ({ id, all: true }))];
}

// job: { id, all } (all: the full ask; else only ahead/behind). busy: ids being asked now.
export function enqueue(queue, busy, job) {
  if (job.all) {
    if (queue.some((j) => j.id === job.id && j.all)) return queue;
    return [...queue.filter((j) => j.id !== job.id), job];
  }
  return queue.some((j) => j.id === job.id) || busy.has(job.id) ? queue : [...queue, job];
}

export function nextJob(queue, busy) {
  return queue.findIndex((j) => !busy.has(j.id));
}

function only(map, live) {
  const dead = Object.keys(map).filter((id) => !live.has(id));
  if (dead.length === 0) return map;
  const out = { ...map };
  for (const id of dead) delete out[id];
  return out;
}

export function forgetDead({ asked, facts, failed }, live) {
  return { asked: only(asked, live), facts: only(facts, live), failed: only(failed, live) };
}
