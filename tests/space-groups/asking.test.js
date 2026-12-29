import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RETRY_AFTER, answer, askCounts, afterFailure, afterSuccess, retryAt, dueRetries, tickJobs, enqueue, nextJob, forgetDead, sameFacts,
} from "../../mods/space-groups/asking.js";
import { GIT_ARGS, REJECTED, withCounts } from "../../mods/space-groups/git.js";
import { main, linked, plain } from "./fixtures.js";

const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const fail = { code: 128, stdout: "", stderr: "fatal: not a git repository" };

test("git that answered gives facts; git that could not be asked is a failure, not a plain folder", () => {
  assert.deepEqual(answer({ top: ok("/r/a"), common: ok("/r/a/.git"), counts: ok("1\t2") }), {
    fact: { repo: "/r/a/.git", linked: false, ahead: 1, behind: 2 },
  });
  assert.deepEqual(answer({ top: fail, common: null, counts: null }), { fact: plain });
  assert.deepEqual(answer({ top: REJECTED, common: null, counts: null }), { failed: true });
  assert.deepEqual(answer({ top: ok("/r/a"), common: REJECTED, counts: null }), { failed: true });
});

test("counts that could not be asked keep the counts known for the same repository", () => {
  const old = { repo: "/r/a/.git", linked: false, ahead: 3, behind: 0 };
  assert.deepEqual(answer({ top: ok("/r/a"), common: ok("/r/a/.git"), counts: REJECTED, old }), { fact: old });
  assert.deepEqual(answer({ top: ok("/r/b"), common: ok("/r/b/.git"), counts: REJECTED, old }), {
    fact: { repo: "/r/b/.git", linked: false, ahead: null, behind: null },
  });
  assert.equal(withCounts(old, REJECTED), old);
});

// Answers each question by its name in GIT_ARGS and notes which were asked.
function git(answers) {
  const asked = [];
  const run = async (args) => {
    const name = Object.keys(GIT_ARGS).find((key) => GIT_ARGS[key] === args);
    asked.push(name);
    return answers[name];
  };
  return { asked, run };
}
const noUpstream = { code: 128, stdout: "", stderr: "fatal: no upstream configured for branch 'x'" };
const REMOTE = ok("1f3c commit\trefs/remotes/origin/main\n");

test("with a remote branch to compare with, one question gives ahead and behind", async () => {
  const { asked, run } = git({ counts: ok("2\t1") });
  assert.deepEqual(await askCounts(run), ok("2\t1"));
  assert.deepEqual(asked, ["counts"]);
});

test("without one, ahead is what no remote branch has", async () => {
  const { run } = git({ counts: noUpstream, remotes: REMOTE, unpushed: ok("4\n") });
  assert.equal((await askCounts(run)).stdout, "4\t0");
});

test("a repository without a remote has nothing to push to, so its history is not counted", async () => {
  const { asked, run } = git({ counts: noUpstream, remotes: ok("") });
  assert.equal(await askCounts(run), noUpstream);
  assert.deepEqual(asked, ["counts", "remotes"]);
});

test("a repository without a commit yet has no counts", async () => {
  const { run } = git({ counts: noUpstream, remotes: REMOTE, unpushed: { code: 128, stdout: "", stderr: "fatal: bad revision 'HEAD'" } });
  assert.equal(await askCounts(run), noUpstream);
});

test("a machine that is away at any of these questions gives no counts to go by", async () => {
  assert.equal(await askCounts(git({ counts: REJECTED }).run), REJECTED);
  assert.equal(await askCounts(git({ counts: noUpstream, remotes: REJECTED }).run), REJECTED);
  assert.equal(await askCounts(git({ counts: noUpstream, remotes: REMOTE, unpushed: REJECTED }).run), REJECTED);
});

test("changed files that could not be counted keep the number known for the same repository", () => {
  const old = { repo: "/r/a/.git", linked: false, ahead: 0, behind: 0, changed: 3 };
  const asked = { counts: ok("0\t0"), changes: REJECTED, old };
  assert.equal(answer({ top: ok("/r/a"), common: ok("/r/a/.git"), ...asked }).fact.changed, 3);
  assert.equal(answer({ top: ok("/r/b"), common: ok("/r/b/.git"), ...asked }).fact.changed, undefined);
  assert.equal(answer({ top: ok("/r/a"), common: ok("/r/a/.git"), ...asked, changes: ok("") }).fact.changed, 0);
  assert.equal(sameFacts(old, { ...old, changed: 0 }), false);
});

test("a first failure leaves the space's facts unknown for a while, so nothing moves on a guess", () => {
  const facts = { a: plain, c: linked("/r/.git") };
  const out = afterFailure({ facts, failed: {}, id: "c", now: 100 });
  assert.equal(Object.hasOwn(out.facts, "c"), false);
  assert.deepEqual(out.failed, { c: { tries: 1, at: 100, known: linked("/r/.git") } });
  assert.equal(retryAt(out.failed, new Set()), 100 + RETRY_AFTER);
});

test("a second failure falls back to what was known, else a plain folder, so moves are not blocked for good", () => {
  const once = afterFailure({ facts: { c: linked("/r/.git") }, failed: {}, id: "c", now: 100 });
  const twice = afterFailure({ ...once, id: "c", now: 6000 });
  assert.deepEqual(twice.facts.c, linked("/r/.git"));
  assert.equal(twice.failed.c.tries, 2);
  assert.equal(retryAt(twice.failed, new Set()), null);
  const fresh = afterFailure({ ...afterFailure({ facts: {}, failed: {}, id: "x", now: 0 }), id: "x", now: 5000 });
  assert.deepEqual(fresh.facts.x, plain);
});

test("an answer clears the failure and reports whether the facts changed", () => {
  const failed = { c: { tries: 2, at: 0, known: null } };
  const out = afterSuccess({ facts: { c: plain }, failed, id: "c", fact: linked("/r/.git") });
  assert.deepEqual(out.facts.c, linked("/r/.git"));
  assert.deepEqual(out.failed, {});
  assert.equal(out.changed, true);
  const facts = { a: main("/r/.git") };
  const same = afterSuccess({ facts, failed: {}, id: "a", fact: main("/r/.git") });
  assert.equal(same.facts, facts);
  assert.equal(same.changed, false);
});

test("which spaces are due to be asked again: a first failure after a short wait, later ones on the slow tick", () => {
  const failed = { a: { tries: 1, at: 0, known: null }, b: { tries: 1, at: 4000, known: null }, c: { tries: 3, at: 0, known: null } };
  const none = new Set();
  assert.deepEqual(dueRetries(failed, RETRY_AFTER, false, none), ["a"]);
  assert.deepEqual(dueRetries(failed, RETRY_AFTER, true, none), ["a", "c"]);
  assert.deepEqual(dueRetries({}, 99999, true, none), []);
  assert.equal(retryAt(failed, none), RETRY_AFTER);
});

test("a space already being asked, or waiting to be, is not due again and sets no retry time", () => {
  const failed = { a: { tries: 1, at: 0, known: null }, c: { tries: 3, at: 0, known: null } };
  assert.deepEqual(dueRetries(failed, RETRY_AFTER, true, new Set(["a", "c"])), []);
  assert.equal(retryAt(failed, new Set(["a"])), null);
});

test("the slow tick asks ahead/behind of every known repository, and asks failed spaces again in full", () => {
  const facts = { a: main("/r/a/.git"), p: plain, f: plain };
  const failed = { f: { tries: 2, at: 0, known: null } };
  assert.deepEqual(tickJobs({ facts, failed, now: 1, asking: new Set() }), [{ id: "a", all: false }, { id: "f", all: true }]);
});

test("a job is not queued twice: counts skip a space already queued or running; a full ask replaces queued counts", () => {
  const busy = new Set(["r"]);
  const q1 = enqueue([], busy, { id: "a", all: false });
  assert.deepEqual(q1, [{ id: "a", all: false }]);
  assert.equal(enqueue(q1, busy, { id: "a", all: false }), q1);
  assert.deepEqual(enqueue(q1, busy, { id: "r", all: false }), q1);
  const q2 = enqueue(q1, busy, { id: "a", all: true });
  assert.deepEqual(q2, [{ id: "a", all: true }]);
  assert.equal(enqueue(q2, busy, { id: "a", all: true }), q2);
  assert.equal(enqueue(q2, busy, { id: "a", all: false }), q2);
  assert.deepEqual(enqueue(q2, busy, { id: "r", all: true }), [{ id: "a", all: true }, { id: "r", all: true }]);
});

test("the next job to run is the first whose space is not being asked already", () => {
  const queue = [{ id: "r", all: true }, { id: "a", all: false }];
  assert.equal(nextJob(queue, new Set(["r"])), 1);
  assert.equal(nextJob(queue, new Set()), 0);
  assert.equal(nextJob(queue, new Set(["r", "a"])), -1);
});

test("closed spaces are forgotten: what was asked, the facts and the failures", () => {
  const state = { asked: { a: "k", z: "k" }, facts: { a: plain, z: plain }, failed: { z: { tries: 1, at: 0, known: null } } };
  const out = forgetDead(state, new Set(["a"]));
  assert.deepEqual(out, { asked: { a: "k" }, facts: { a: plain }, failed: {} });
  const kept = forgetDead(out, new Set(["a"]));
  assert.equal(kept.asked, out.asked);
  assert.equal(kept.facts, out.facts);
  assert.equal(kept.failed, out.failed);
});

test("facts are the same when repo, linked, ahead and behind are", () => {
  assert.equal(sameFacts(main("/r/.git"), main("/r/.git")), true);
  assert.equal(sameFacts(main("/r/.git"), linked("/r/.git")), false);
  assert.equal(sameFacts(undefined, plain), false);
  assert.equal(sameFacts({ ...plain, ahead: 1 }, plain), false);
});

test("the branch is asked with the rest: a detached HEAD is null, and a branch git could not give keeps the old one", () => {
  const branch = ok("dev\n");
  assert.deepEqual(answer({ top: ok("/r/a"), common: ok("/r/a/.git"), counts: ok("0\t0"), branch }), {
    fact: { repo: "/r/a/.git", linked: false, ahead: 0, behind: 0, branch: "dev" },
  });
  assert.equal(answer({ top: ok("/r/a"), common: ok("/r/a/.git"), counts: ok("0\t0"), branch: { code: 1, stdout: "", stderr: "" } }).fact.branch, null);
  const old = { repo: "/r/a/.git", linked: false, ahead: 0, behind: 0, branch: "dev" };
  assert.equal(answer({ top: ok("/r/a"), common: ok("/r/a/.git"), counts: ok("0\t0"), branch: REJECTED, old }).fact.branch, "dev");
  const broken = { code: 128, stdout: "", stderr: "fatal: unable to read HEAD" };
  assert.equal(answer({ top: ok("/r/a"), common: ok("/r/a/.git"), counts: ok("0\t0"), branch: broken, old }).fact.branch, "dev");
  assert.equal(sameFacts(old, { ...old, branch: "main" }), false);
});
