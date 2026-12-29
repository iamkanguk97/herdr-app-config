import { test } from "node:test";
import assert from "node:assert/strict";
import { GIT_ARGS, REJECTED, gitFacts, withCounts, withBranch, withChanges, parentsOf, withWorktrees, listed, settled } from "../../mods/space-groups/git.js";
import { space, list, READY, main, linked, plain } from "./fixtures.js";

const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const fail = { code: 128, stdout: "", stderr: "fatal: not a git repository" };

test("GIT_ARGS are plain git calls, and status takes no lock a git in a terminal could run into", () => {
  assert.deepEqual(GIT_ARGS, {
    toplevel: ["rev-parse", "--path-format=absolute", "--show-toplevel"],
    common: ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    counts: ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"],
    branch: ["symbolic-ref", "--quiet", "--short", "HEAD"],
    changes: ["--no-optional-locks", "status", "--porcelain", "--untracked-files=all"],
    remotes: ["for-each-ref", "--count=1", "refs/remotes"],
    unpushed: ["rev-list", "--count", "HEAD", "--not", "--remotes"],
  });
});

test("a main checkout: common dir is <toplevel>/.git", () => {
  assert.deepEqual(gitFacts(ok("/r/app\n"), ok("/r/app/.git\n"), ok("2\t5\n")), {
    repo: "/r/app/.git", linked: false, ahead: 2, behind: 5,
  });
});

test("a linked worktree: common dir elsewhere, the main checkout's .git is the repo", () => {
  assert.deepEqual(gitFacts(ok("/wt/app/feat\n"), ok("/r/app/.git\n"), ok("0\t0\n")), {
    repo: "/r/app/.git", linked: true, ahead: 0, behind: 0,
  });
});

test("a submodule is a main checkout, though its git folder lies in the repository around it", () => {
  assert.deepEqual(gitFacts(ok("/r/app/sub\n"), ok("/r/app/.git/modules/sub\n"), fail), {
    repo: "/r/app/.git/modules/sub", linked: false, ahead: null, behind: null,
  });
});

test("trailing slashes do not make a main checkout look linked", () => {
  assert.equal(gitFacts(ok("/r/app/\n"), ok("/r/app/.git/\n"), fail).linked, false);
  assert.equal(gitFacts(ok("C:/r/app\r\n"), ok("C:/r/app/.git\r\n"), fail).linked, false);
});

test("no upstream leaves ahead and behind unknown", () => {
  const facts = gitFacts(ok("/r/app"), ok("/r/app/.git"), { code: 128, stdout: "", stderr: "no upstream" });
  assert.equal(facts.ahead, null);
  assert.equal(facts.behind, null);
  assert.deepEqual(gitFacts(ok("/r/app"), ok("/r/app/.git"), ok("garbage")).ahead, null);
});

test("not a repository, or git that could not run, is a known plain folder", () => {
  assert.deepEqual(gitFacts(fail, fail, fail), plain);
  assert.deepEqual(gitFacts(null, null, null), plain);
  assert.deepEqual(gitFacts(ok("/r/app"), null, null), plain);
  assert.deepEqual(gitFacts(ok(""), ok(""), ok("")), plain);
});

test("a linked worktree's parent is the main checkout of the same repository", () => {
  const spaces = list("app", "other", "feat");
  const facts = { app: main("/r/app/.git"), other: plain, feat: linked("/r/app/.git") };
  assert.deepEqual(parentsOf(spaces, facts), { feat: "app" });
});

test("a parent may come after its child in Herdr's order", () => {
  const spaces = list("feat", "app");
  assert.deepEqual(parentsOf(spaces, { feat: linked("/r/.git"), app: main("/r/.git") }), { feat: "app" });
});

test("a linked worktree whose main checkout has no space has no parent", () => {
  const spaces = list("feat", "x");
  assert.deepEqual(parentsOf(spaces, { feat: linked("/r/.git"), x: main("/other/.git") }), {});
});

test("parents stay on the same machine", () => {
  const spaces = list(space("app"), space("feat", { machine: "vps" }));
  assert.deepEqual(parentsOf(spaces, { app: main("/r/.git"), feat: linked("/r/.git") }), {});
});

test("two spaces in one main checkout: children go to the first in Herdr's order", () => {
  const spaces = list("feat", "app2", "app1");
  const facts = { feat: linked("/r/.git"), app1: main("/r/.git"), app2: main("/r/.git") };
  assert.deepEqual(parentsOf(spaces, facts), { feat: "app2" });
});

test("spaces with unknown facts are neither parents nor children", () => {
  const spaces = list("app", "feat");
  assert.deepEqual(parentsOf(spaces, { feat: linked("/r/.git") }), {});
  assert.deepEqual(parentsOf(spaces, { app: main("/r/.git") }), {});
});

test("listed: spaces present and every machine ready, so a missing space is really closed", () => {
  assert.equal(listed(list("a"), READY), true);
  assert.equal(listed([], READY), false);
  assert.equal(listed(list("a"), [...READY, { name: "vps", layout: "loading" }]), false);
});

test("settled: spaces present, every machine ready, every space's facts known", () => {
  const spaces = list("a", "b");
  const facts = { a: plain, b: plain };
  assert.equal(settled(spaces, READY, facts), true);
  assert.equal(settled([], READY, {}), false);
  assert.equal(settled(spaces, [...READY, { name: "vps", layout: "loading" }], facts), false);
  assert.equal(settled(spaces, [...READY, { name: "vps", layout: "unavailable" }], facts), false);
  assert.equal(settled(spaces, READY, { a: plain }), false);
});

test("withCounts refreshes ahead and behind and keeps the rest", () => {
  const fact = { repo: "/r/.git", linked: false, ahead: 1, behind: 0 };
  assert.deepEqual(withCounts(fact, ok("0\t3\n")), { repo: "/r/.git", linked: false, ahead: 0, behind: 3 });
  assert.deepEqual(withCounts(fact, fail), { repo: "/r/.git", linked: false, ahead: null, behind: null });
  assert.deepEqual(withCounts(fact, null), { repo: "/r/.git", linked: false, ahead: null, behind: null });
});

test("withCounts gives the same object when nothing changed, and leaves a plain folder alone", () => {
  const fact = { repo: "/r/.git", linked: true, ahead: 2, behind: 0 };
  assert.equal(withCounts(fact, ok("2 0")), fact);
  assert.equal(withCounts(plain, ok("2\t0")), plain);
});

test("withBranch takes the branch git names, null when HEAD is detached, and keeps it when git was not reached", () => {
  const fact = { repo: "/r/.git", linked: false, ahead: 0, behind: 0 };
  assert.deepEqual(withBranch(fact, ok("feature/x\n")), { ...fact, branch: "feature/x" });
  assert.deepEqual(withBranch(fact, { code: 1, stdout: "", stderr: "" }), { ...fact, branch: null });
  const known = { ...fact, branch: "dev" };
  assert.equal(withBranch(known, ok("dev")), known);
  assert.equal(withBranch(known, REJECTED), known);
  assert.equal(withBranch(plain, ok("dev")), plain);
});

test("withBranch reads only exit code 1 as a detached HEAD; any other failure keeps the branch known before", () => {
  const known = { repo: "/r/.git", linked: false, ahead: 0, behind: 0, branch: "dev" };
  assert.equal(withBranch(known, { code: 128, stdout: "", stderr: "fatal: unable to read HEAD" }), known);
  assert.equal(withBranch(known, { code: 1, stdout: "", stderr: "" }).branch, null);
});

test("withChanges counts the files git lists, one a line, and none for a clean folder", () => {
  const fact = { repo: "/r/.git", linked: false, ahead: 0, behind: 0 };
  assert.deepEqual(withChanges(fact, ok(" M a\n?? b\n")), { ...fact, changed: 2 });
  assert.deepEqual(withChanges(fact, ok("")), { ...fact, changed: 0 });
});

test("withChanges gives the same object when the number is the same, git gave no answer, or the folder is plain", () => {
  const known = { repo: "/r/.git", linked: false, ahead: 0, behind: 0, changed: 1 };
  assert.equal(withChanges(known, ok("R  a -> b\n")), known);
  assert.equal(withChanges(known, REJECTED), known);
  assert.equal(withChanges(known, fail), known);
  assert.equal(withChanges(known, null), known);
  assert.equal(withChanges(plain, ok(" M a\n")), plain);
});

test("withWorktrees names a main checkout's space and its open worktrees, and any other space alone", () => {
  const spaces = list("one", "app", "two", "x", space("far", { machine: "vps" }));
  const facts = { one: linked("/r/.git"), app: main("/r/.git"), two: linked("/r/.git"), x: main("/x/.git"), far: linked("/r/.git") };
  assert.deepEqual(withWorktrees("app", spaces, facts), ["app", "one", "two"]);
  assert.deepEqual(withWorktrees("one", spaces, facts), ["one"]);
  assert.deepEqual(withWorktrees("x", spaces, facts), ["x"]);
  assert.deepEqual(withWorktrees("app", spaces, {}), ["app"], "git has not answered yet");
});
