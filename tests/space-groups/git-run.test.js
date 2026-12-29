// The questions of GIT_ARGS put to a real git, since only git says what its answers look like.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GIT_ARGS, gitFacts, withChanges, withCounts } from "../../mods/space-groups/git.js";
import { askCounts } from "../../mods/space-groups/asking.js";

const root = mkdtempSync(join(tmpdir(), "space-groups-git-"));
after(() => rmSync(root, { recursive: true, force: true }));

const env = {
  ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com",
};
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const asker = (cwd) => async (args) => {
  const { status, stdout, stderr } = spawnSync("git", args, { cwd, env, encoding: "utf8" });
  return { code: status, stdout, stderr };
};
const commit = (cwd, message) => git(cwd, "commit", "--quiet", "--allow-empty", "-m", message);
const FACT = { repo: "/r/.git", linked: false, ahead: null, behind: null };
const countsIn = async (cwd) => {
  const { ahead, behind } = withCounts(FACT, await askCounts(asker(cwd)));
  return { ahead, behind };
};

function repository(name) {
  const dir = join(root, name);
  mkdirSync(dir);
  git(dir, "init", "--quiet", "--initial-branch=main");
  return dir;
}

// A clone of a remote that has one commit on main.
function clone(name) {
  const seed = repository(`${name}-seed`);
  commit(seed, "first");
  git(root, "clone", "--quiet", "--bare", seed, `${name}.git`);
  git(root, "clone", "--quiet", `${name}.git`, name);
  return join(root, name);
}

test("changed files: each file of a new folder, a name with a line break once, and none that is ignored", async () => {
  const dir = repository("changes");
  writeFileSync(join(dir, ".gitignore"), "*.log\n");
  writeFileSync(join(dir, "kept"), "1");
  git(dir, "add", ".");
  commit(dir, "first");
  const changed = async () => withChanges(FACT, await asker(dir)(GIT_ARGS.changes)).changed;
  assert.equal(await changed(), 0);
  mkdirSync(join(dir, "새 폴더"));
  for (const file of ["하나", "둘", "x.log"]) writeFileSync(join(dir, "새 폴더", file), "");
  writeFileSync(join(dir, "two\nlines"), "");
  writeFileSync(join(dir, "kept"), "2");
  assert.equal(await changed(), 4);
});

test("a branch never pushed: the commits no remote branch has", async () => {
  const dir = clone("fresh");
  assert.deepEqual(await countsIn(dir), { ahead: 0, behind: 0 });
  git(dir, "switch", "--quiet", "-c", "feature");
  commit(dir, "one");
  commit(dir, "two");
  assert.deepEqual(await countsIn(dir), { ahead: 2, behind: 0 });
});

test("a branch whose remote branch was deleted counts the same way", async () => {
  const dir = clone("gone");
  git(dir, "switch", "--quiet", "-c", "feature");
  commit(dir, "one");
  git(dir, "push", "--quiet", "-u", "origin", "feature");
  assert.deepEqual(await countsIn(dir), { ahead: 0, behind: 0 });
  git(dir, "push", "--quiet", "origin", "--delete", "feature");
  assert.deepEqual(await countsIn(dir), { ahead: 1, behind: 0 });
});

test("a worktree is linked; the main checkout and a submodule are not", async () => {
  const lib = repository("lib");
  commit(lib, "first");
  const dir = repository("app");
  commit(dir, "first");
  git(dir, "worktree", "add", "--quiet", "-b", "feature", join(root, "app-feature"));
  git(dir, "-c", "protocol.file.allow=always", "submodule", "--quiet", "add", lib, "sub");
  const linked = async (cwd) => {
    const ask = asker(cwd);
    return gitFacts(await ask(GIT_ARGS.toplevel), await ask(GIT_ARGS.common), null).linked;
  };
  assert.deepEqual([await linked(dir), await linked(join(root, "app-feature")), await linked(join(dir, "sub"))], [false, true, false]);
});

test("without a remote, or without a commit, there is nothing to count", async () => {
  const dir = repository("alone");
  assert.deepEqual(await countsIn(dir), { ahead: null, behind: null });
  commit(dir, "one");
  assert.deepEqual(await countsIn(dir), { ahead: null, behind: null });
});
