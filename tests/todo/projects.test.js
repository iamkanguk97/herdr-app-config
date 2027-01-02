import { test } from "node:test";
import assert from "node:assert/strict";
import { gitArgs, rootOf, foldersOf, projectOf, projectsOf, ownerKey, unasked } from "../../mods/todo/projects.js";
import { space, list } from "../space-groups/fixtures.js";

const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const FAILED = { code: 128, stdout: "", stderr: "fatal: not a git repository" };
const tabs = (...ids) => ids.map((id) => ({ id }));
const pane = (tab, cwd, more = {}) => ({ pane: `p-${tab}-${cwd}`, tab, terminal: `t-${tab}-${cwd}`, cwd, ...more });

test("git is asked in the folder with -C, so a folder that is gone is an answer and not a failure to start", () => {
  assert.deepEqual(gitArgs("/r/a", "common"), ["-C", "/r/a", "rev-parse", "--path-format=absolute", "--git-common-dir"]);
  assert.deepEqual(gitArgs("/r/a", "toplevel"), ["-C", "/r/a", "rev-parse", "--path-format=absolute", "--show-toplevel"]);
});

test("the project is the folder that holds the shared .git", () => {
  assert.equal(rootOf(ok("/Users/me/dev/herdr-app-config/.git\n")), "/Users/me/dev/herdr-app-config");
  assert.equal(rootOf(ok("/.git\n")), "/");
});

test("a folder git does not know is no repository", () => {
  assert.equal(rootOf(FAILED), false);
  assert.equal(rootOf(ok("\n")), false);
});

test("a git folder that is not named .git needs the top folder asked too", () => {
  const modules = ok("/r/main/.git/modules/lib\n");
  assert.equal(rootOf(modules), undefined);
  assert.equal(rootOf(modules, ok("/r/main/lib\n")), "/r/main/lib");
  assert.equal(rootOf(ok("/srv/bare.git\n"), FAILED), false);
});

test("a space's folders are where its terminals are now, tab by tab", () => {
  const s = space("a", { tabs: tabs("t1", "t2"), folder: "/made/here" });
  const panes = [pane("t2", "/two"), pane("t1", "/one"), pane("t1", "/one-b"), pane("t2", "/one"), pane("other", "/elsewhere")];
  assert.deepEqual(foldersOf(s, panes), ["/one", "/one-b", "/two"]);
});

test("mod panes and terminals with no folder are passed over", () => {
  const s = space("a", { tabs: tabs("t1") });
  const panes = [{ pane: "p1", tab: "t1", terminal: null, mod: "files", cwd: "/mod" }, pane("t1", null), pane("t1", "/real")];
  assert.deepEqual(foldersOf(s, panes), ["/real"]);
});

test("a space with no terminal is where it was made, if anywhere", () => {
  assert.deepEqual(foldersOf(space("a", { tabs: tabs("t1"), folder: "/made/here" }), []), ["/made/here"]);
  assert.deepEqual(foldersOf(space("a", { folder: "" }), []), []);
});

test("the first terminal inside a repository decides, even behind one that is outside", () => {
  const s = space("blog", { tabs: tabs("t1", "t2") });
  const panes = [pane("t1", "/workspace"), pane("t2", "/workspace/blog/posts")];
  const known = { "/workspace": false, "/workspace/blog/posts": "/workspace/blog" };
  assert.deepEqual(projectOf(s, panes, known), { kind: "project", key: "project:/workspace/blog", folder: "/workspace/blog", name: "blog" });
});

test("a worktree's space and the main checkout's space are one project", () => {
  const known = { "/dev/app": "/dev/app", "/worktrees/app/feature": "/dev/app" };
  const main = projectOf(space("a", { tabs: tabs("t1") }), [pane("t1", "/dev/app")], known);
  const tree = projectOf(space("b", { tabs: tabs("t2") }), [pane("t2", "/worktrees/app/feature")], known);
  assert.equal(main.key, tree.key);
});

test("a folder not asked about yet leaves the project open", () => {
  const s = space("a", { tabs: tabs("t1", "t2") });
  const panes = [pane("t1", "/first"), pane("t2", "/second")];
  assert.deepEqual(projectOf(s, panes, { "/second": "/second" }), { kind: "pending" });
  assert.deepEqual(projectOf(s, panes, {}), { kind: "pending" });
});

test("a space with no terminal in a repository has a list of its own, under its name", () => {
  const s = space("w7", { name: "JUMBO-APP", tabs: tabs("t1") });
  assert.deepEqual(projectOf(s, [pane("t1", "/workspace")], { "/workspace": false }), { kind: "space", key: "space:w7", id: "w7", name: "JUMBO-APP" });
  assert.deepEqual(projectOf(space("w8", { folder: "" }), [], {}), { kind: "space", key: "space:w8", id: "w8", name: "w8" });
});

test("a space on another computer is not handled", () => {
  const s = space("vps/w1", { machine: "vps", tabs: tabs("vps/t1") });
  assert.deepEqual(projectOf(s, [pane("vps/t1", "/srv/app")], { "/srv/app": "/srv/app" }), { kind: "remote" });
});

test("a list file's owner and a space's project meet in one key", () => {
  assert.equal(ownerKey({ kind: "project", folder: "/dev/app" }), "project:/dev/app");
  assert.equal(ownerKey({ kind: "space", id: "w7" }), "space:w7");
  assert.equal(ownerKey(null), null);
});

test("git is asked about this computer's folders it has not answered for, the shown space's first", () => {
  const spaces = list(
    space("a", { tabs: tabs("t1") }), space("b", { tabs: tabs("t2"), active: true }), space("vps/c", { machine: "vps", tabs: tabs("vps/t3") }),
  );
  const panes = [pane("t1", "/one"), pane("t1", "/shared"), pane("t2", "/two"), pane("t2", "/shared"), pane("vps/t3", "/far")];
  assert.deepEqual(unasked(spaces, panes, {}), ["/two", "/shared", "/one"]);
  assert.deepEqual(unasked(spaces, panes, { "/two": false, "/one": "/one" }), ["/shared"]);
});

const APP = { kind: "project", key: "project:/dev/app", folder: "/dev/app", name: "app" };

test("a folder git did not answer for is passed over, and the answer says it is not sure", () => {
  const s = space("w1", { name: "blog", tabs: tabs("t1", "t2") });
  assert.deepEqual(projectOf(s, [pane("t1", "/a")], { "/a": null }), { kind: "space", key: "space:w1", id: "w1", name: "blog", unsure: true });
  assert.deepEqual(projectOf(s, [pane("t1", "/a"), pane("t2", "/dev/app")], { "/a": null, "/dev/app": "/dev/app" }), { ...APP, unsure: true });
  assert.deepEqual(projectOf(s, [pane("t1", "/dev/app"), pane("t2", "/a")], { "/a": null, "/dev/app": "/dev/app" }), APP);
  assert.deepEqual(unasked(list(s), [pane("t1", "/a")], { "/a": null }), []);
});

test("while git has not answered, or could not, a space stays on the project it had", () => {
  const s = space("w1", { name: "blog", tabs: tabs("t1") });
  const before = projectsOf(list(s), [pane("t1", "/dev/app")], { "/dev/app": "/dev/app" });
  assert.deepEqual(before, { projects: { w1: APP }, settled: { w1: APP } });
  const asking = projectsOf(list(s), [pane("t1", "/dev/app/src")], { "/dev/app": "/dev/app" }, before.settled);
  assert.deepEqual(asking, { projects: { w1: APP }, settled: { w1: APP } });
  const failed = projectsOf(list(s), [pane("t1", "/dev/app/src")], { "/dev/app": "/dev/app", "/dev/app/src": null }, asking.settled);
  assert.deepEqual(failed, { projects: { w1: APP }, settled: { w1: APP } });
});

test("with no project from before, a space waits for git, and is on its own list when git could not answer", () => {
  const s = space("w1", { name: "blog", tabs: tabs("t1") });
  assert.deepEqual(projectsOf(list(s), [pane("t1", "/a")], {}), { projects: { w1: { kind: "pending" } }, settled: {} });
  const own = { kind: "space", key: "space:w1", id: "w1", name: "blog", unsure: true };
  assert.deepEqual(projectsOf(list(s), [pane("t1", "/a")], { "/a": null }), { projects: { w1: own }, settled: {} });
});

test("git's answer replaces the project a space had, also when the answer is no repository", () => {
  const s = space("w1", { name: "blog", tabs: tabs("t1") });
  const own = { kind: "space", key: "space:w1", id: "w1", name: "blog" };
  assert.deepEqual(projectsOf(list(s), [pane("t1", "/tmp")], { "/tmp": false }, { w1: APP }), { projects: { w1: own }, settled: { w1: own } });
});

test("a space kept on its own list while git is asked shows the name the space has now, and a closed space is forgotten", () => {
  const renamed = space("w1", { name: "notes", tabs: tabs("t1") });
  const own = { kind: "space", key: "space:w1", id: "w1", name: "blog" };
  const now = projectsOf(list(renamed), [pane("t1", "/new")], {}, { w1: own, gone: APP });
  assert.deepEqual(now, { projects: { w1: { ...own, name: "notes" } }, settled: { w1: { ...own, name: "notes" } } });
});
