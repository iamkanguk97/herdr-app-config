// gitArgs put to a real git, since only git says what its answers look like.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gitArgs, rootOf } from "../../mods/todo/projects.js";

const root = realpathSync(mkdtempSync(join(tmpdir(), "todo-git-")));
after(() => rmSync(root, { recursive: true, force: true }));

const env = {
  ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null",
  GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@example.com", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@example.com",
};
const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

// Asked from a folder that is no repository, as the mod asks from wherever Herdr runs.
function ask(folder, which) {
  const { status, stdout, stderr } = spawnSync("git", gitArgs(folder, which), { cwd: root, env, encoding: "utf8" });
  return { code: status, stdout, stderr };
}

function projectIn(folder) {
  const common = ask(folder, "common");
  const first = rootOf(common);
  return first === undefined ? rootOf(common, ask(folder, "toplevel")) : first;
}

function repository(name) {
  const dir = join(root, name);
  mkdirSync(dir);
  git(dir, "init", "--quiet", "--initial-branch=main");
  git(dir, "commit", "--quiet", "--allow-empty", "-m", "first");
  return dir;
}

const main = repository("main");

test("a main checkout answers itself", () => {
  assert.equal(projectIn(main), main);
});

test("a folder inside a repository answers the repository", () => {
  const deep = join(main, "src", "deep");
  mkdirSync(deep, { recursive: true });
  assert.equal(projectIn(deep), main);
});

test("a linked worktree answers the main checkout", () => {
  const linked = join(root, "linked");
  git(main, "worktree", "add", "--quiet", "-b", "feature", linked);
  assert.equal(projectIn(linked), main);
});

test("a plain folder is no repository", () => {
  const plain = join(root, "plain");
  mkdirSync(plain);
  assert.equal(projectIn(plain), false);
});

test("a folder that does not exist is no repository, and git still ran", () => {
  const gone = join(root, "gone");
  assert.notEqual(ask(gone, "common").code, 0);
  assert.equal(projectIn(gone), false);
});

test("a submodule answers its own top folder", () => {
  const source = repository("lib-source");
  git(main, "-c", "protocol.file.allow=always", "submodule", "add", "--quiet", source, "lib");
  assert.equal(projectIn(join(main, "lib")), join(main, "lib"));
});
