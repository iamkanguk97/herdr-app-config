import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  accessSync, appendFileSync, constants, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync,
  symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("..", import.meta.url));
// On macOS this is bash 3.2, the one `curl | bash` gets there.
const BASH = "/bin/bash";
const MANIFEST = ".herdr-app-config.files";

const work = mkdtempSync(join(tmpdir(), "herdr-install-"));
after(() => rmSync(work, { recursive: true, force: true }));

const read = (...parts) => readFileSync(join(...parts), "utf8");

function tree(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort();
}

function put(dir, files) {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
}

// Hidden files and what Herdr writes into mod folders are not part of the setup.
const NOT_OURS = /(^|\/)(\.[^/]*|jsconfig\.json|[^/]*\.d\.ts)$/;
const FILES = ["layouts", "mods", "themes"]
  .flatMap((root) => tree(join(REPO, root)).map((file) => `${root}/${file}`))
  .filter((file) => !NOT_OURS.test(file))
  .sort();
const LAYOUT = FILES.find((file) => /^layouts\/[^/]+\.json$/.test(file)).slice("layouts/".length, -".json".length);
const MODS = [...new Set(FILES.filter((file) => file.startsWith("mods/")).map((file) => file.split("/")[1]))];
const INSTALLED = [MANIFEST, ...FILES].sort();

// A working copy as a developer has it: `herdr-app check` and Finder have left their files in it.
const CLONE = join(work, "clone");
for (const file of ["install.sh", "uninstall.sh", ...FILES]) {
  mkdirSync(dirname(join(CLONE, file)), { recursive: true });
  cpSync(join(REPO, file), join(CLONE, file));
}
for (const mod of MODS) {
  put(join(CLONE, "mods", mod), { "jsconfig.json": "working copy", "gpui-kit.d.ts": "working copy", ".DS_Store": "working copy" });
}

const which = (name) =>
  process.env.PATH.split(delimiter).map((dir) => join(dir, name)).find((file) => {
    try {
      accessSync(file, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });

const COMMANDS = [
  "basename", "cat", "cmp", "cp", "curl", "dirname", "find", "grep", "gzip", "head", "mkdir", "mktemp", "mv", "rm", "rmdir",
  "sed", "sort", "tar",
].filter(which);
const JSON_TOOLS = { python3: which("python3"), node: process.execPath, jq: which("jq") };
const usable = (tool) => Boolean(JSON_TOOLS[tool]) && spawnSync(JSON_TOOLS[tool], ["--version"]).status === 0;

// Like the real one, `check` writes into the folder it checks.
const HERDR_APP = `#!/bin/sh
echo "$*" >>"$STUB_LOG"
case "$1" in
  check)
    echo "written by check" >"$2/jsconfig.json"
    if [ -n "$STUB_CHECK_FAILS" ]; then echo "check failed: $2"; exit 1; fi
    echo "check passed: $2" ;;
  status) printf '{\\n  "zoom": 1.0,\\n  "layout": "%s",\\n  "errors": []\\n}\\n' "$STUB_SHOWN" ;;
  do) echo '{ "ok": true }' ;;
esac
`;

let bins = 0;
// A PATH with only what the scripts use, the given JSON tools and a stand-in for herdr-app.
function bin(tools) {
  const dir = join(work, `bin-${bins++}`);
  mkdirSync(dir);
  for (const name of COMMANDS) symlinkSync(which(name), join(dir, name));
  for (const name of tools) symlinkSync(JSON_TOOLS[name], join(dir, name));
  writeFileSync(join(dir, "herdr-app"), HERDR_APP, { mode: 0o755 });
  return dir;
}
const ANY_TOOL = bin(Object.keys(JSON_TOOLS).filter(usable));

const newHome = () => mkdtempSync(join(work, "home-"));
const calls = (home) => (existsSync(`${home}.log`) ? read(`${home}.log`).trim().split("\n") : []);
const env = (home, { path = ANY_TOOL, ...extra } = {}) => ({
  PATH: path,
  HOME: join(work, "no-home"),
  TMPDIR: tmpdir(),
  HERDR_APP_HOME: home,
  STUB_LOG: `${home}.log`,
  STUB_SHOWN: "main",
  STUB_CHECK_FAILS: "",
  ...extra,
});
const run = (script, args, home, options) =>
  spawnSync(BASH, [join(CLONE, script), ...args], { encoding: "utf8", env: env(home, options), timeout: 30000 });

test("a first install copies the setup's files, lists them and shows the layout", () => {
  const home = newHome();
  const result = run("install.sh", ["--yes"], home);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(tree(home), INSTALLED);
  for (const file of FILES) assert.ok(readFileSync(join(home, file)).equals(readFileSync(join(REPO, file))), file);
  assert.deepEqual(read(home, MANIFEST).trim().split("\n").sort(), FILES);
  const ran = calls(home);
  assert.equal(ran.filter((call) => call.startsWith("check ")).length, MODS.length);
  assert.equal(ran.at(-1), `do layout.switch --name ${LAYOUT}`);
  for (const mod of MODS) assert.equal(read(CLONE, "mods", mod, "jsconfig.json"), "working copy");
});

test("running it again updates its files and removes the ones the setup dropped", () => {
  const home = newHome();
  assert.equal(run("install.sh", ["--yes"], home).status, 0);
  const changed = FILES.find((file) => file.endsWith("/main.js"));
  writeFileSync(join(home, changed), "an older version");
  const dropped = { [`mods/${MODS[0]}/old/gone.js`]: "old", "themes/gone.json": "{}" };
  put(home, dropped);
  appendFileSync(join(home, MANIFEST), `${Object.keys(dropped).join("\n")}\n`);

  const result = run("install.sh", ["--yes"], home);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(tree(home), INSTALLED);
  assert.equal(read(home, changed), read(REPO, changed));
  assert.deepEqual(read(home, MANIFEST).trim().split("\n").sort(), FILES);
  assert.ok(!existsSync(join(home, "mods", MODS[0], "old")));
});

test("a file it did not install is never overwritten, and nothing else is installed either", () => {
  const home = newHome();
  const taken = FILES.find((file) => file.endsWith("/main.js"));
  put(home, { [taken]: "someone else's mod" });
  const result = run("install.sh", ["--yes"], home);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, new RegExp(taken));
  assert.deepEqual(tree(home), [taken]);
  assert.equal(read(home, taken), "someone else's mod");
});

test("files already there with the same content are taken over", () => {
  const home = newHome();
  const same = FILES.find((file) => file.endsWith("/main.js"));
  put(home, { [same]: read(REPO, same) });
  const result = run("install.sh", ["--yes"], home);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(read(home, MANIFEST).trim().split("\n").sort(), FILES);
});

for (const tool of Object.keys(JSON_TOOLS)) {
  test(`option flags are saved in settings.json beside what was there (${tool} only)`, { skip: !usable(tool) && `no ${tool}` }, () => {
    const path = bin([tool]);
    const home = newHome();
    const before = {
      zoom: 1,
      note: "눈 ❄️",
      layouts: { main: { pane_gaps: "off" }, [LAYOUT]: { season: "auto", mine: "kept" } },
    };
    const text = `${JSON.stringify(before, null, 2)}\n`;
    writeFileSync(join(home, "settings.json"), text);

    const result = run("install.sh", ["--season", "winter", "--effects=light", "--season-colors", "off", "--yes"], home, { path });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(read(home, "settings.json")), {
      ...before,
      layouts: { main: { pane_gaps: "off" }, [LAYOUT]: { season: "winter", mine: "kept", effects: "light", season_colors: false } },
    });
    assert.equal(read(home, "settings.json.bak"), text);

    const fresh = newHome();
    assert.equal(run("install.sh", ["--season-colors", "on", "--yes"], fresh, { path }).status, 0);
    assert.deepEqual(JSON.parse(read(fresh, "settings.json")), { layouts: { [LAYOUT]: { season_colors: true } } });
    assert.ok(!existsSync(join(fresh, "settings.json.bak")));
  });
}

test("a wrong option value stops before anything is installed and lists the choices", () => {
  const home = newHome();
  const value = run("install.sh", ["--season", "monsoon", "--yes"], home);
  assert.notEqual(value.status, 0);
  for (const choice of ["auto", "spring", "summer", "autumn", "winter"]) assert.match(value.stderr, new RegExp(choice));
  assert.deepEqual(tree(home), []);

  const key = run("install.sh", ["--weather", "rain", "--yes"], home);
  assert.notEqual(key.status, 0);
  for (const flag of ["--season", "--season-colors", "--effects"]) assert.ok(key.stderr.includes(flag), key.stderr);
  assert.deepEqual(tree(home), []);
});

test("--yes leaves settings.json alone", () => {
  const home = newHome();
  writeFileSync(join(home, "settings.json"), '{"zoom":1}\n');
  const result = run("install.sh", ["--yes"], home);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(home, "settings.json"), '{"zoom":1}\n');
  assert.deepEqual(tree(home), [...INSTALLED, "settings.json"].sort());
});

test("without a terminal it asks nothing and installs", async () => {
  const home = newHome();
  writeFileSync(join(home, "settings.json"), '{"zoom":1}\n');
  // detached: a session of its own, so there is no terminal to ask on.
  const child = spawn(BASH, [join(CLONE, "install.sh")], { detached: true, stdio: "ignore", env: env(home), timeout: 30000 });
  const [code] = await once(child, "close");
  assert.equal(code, 0);
  assert.equal(read(home, "settings.json"), '{"zoom":1}\n');
  assert.deepEqual(tree(home), [...INSTALLED, "settings.json"].sort());
});

test("without python3, node or jq it installs, but stops when given option flags", () => {
  const path = bin([]);
  const home = newHome();
  const plain = run("install.sh", ["--yes"], home, { path });
  assert.equal(plain.status, 0, plain.stderr);
  assert.deepEqual(tree(home), INSTALLED);

  const other = newHome();
  const flagged = run("install.sh", ["--season", "winter", "--yes"], other, { path });
  assert.notEqual(flagged.status, 0);
  assert.match(flagged.stderr, /python3, node or jq/);
  assert.deepEqual(tree(other), []);
});

test("a mod that fails herdr-app check stops the install before anything is copied", () => {
  const home = newHome();
  const result = run("install.sh", ["--yes"], home, { STUB_CHECK_FAILS: "1" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /check failed/);
  assert.deepEqual(tree(home), []);
});

test("piped into bash it downloads the setup and installs the same files", { skip: !which("curl") && "no curl" }, () => {
  cpSync(CLONE, join(work, "herdr-app-config-main"), { recursive: true });
  const tarball = join(work, "main.tar.gz");
  const packed = spawnSync(which("tar"), ["-czf", tarball, "-C", work, "herdr-app-config-main"], {
    env: { ...process.env, COPYFILE_DISABLE: "1" },
  });
  assert.equal(packed.status, 0);

  const home = newHome();
  const cwd = mkdtempSync(join(work, "cwd-"));
  const result = spawnSync(BASH, ["-s", "--", "--yes"], {
    input: read(CLONE, "install.sh"),
    cwd,
    encoding: "utf8",
    env: env(home, { HERDR_APP_CONFIG_TARBALL: `file://${tarball}` }),
    timeout: 30000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(tree(home), INSTALLED);
  for (const file of FILES) assert.ok(readFileSync(join(home, file)).equals(readFileSync(join(REPO, file))), file);
  assert.deepEqual(tree(cwd), []);
});

test("uninstall removes what was installed and nothing else", () => {
  const home = newHome();
  const mine = { "mods/other/main.js": "mine", "themes/mine.json": "{}", "layouts/main.json": "{}", "settings.json": '{"zoom":1}\n' };
  put(home, mine);
  assert.equal(run("install.sh", ["--season", "winter", "--yes"], home).status, 0);
  // What Herdr adds once it has shown the mods and the layout.
  for (const mod of MODS) put(join(home, "mods", mod), { "jsconfig.json": "herdr", "gpui-kit.d.ts": "herdr" });
  put(home, { [`layouts/.state/${LAYOUT}.json`]: "{}" });

  const result = run("uninstall.sh", [], home, { STUB_SHOWN: LAYOUT });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(tree(home), [...Object.keys(mine), `layouts/.state/${LAYOUT}.json`, "settings.json.bak"].sort());
  assert.equal(read(home, "mods/other/main.js"), "mine");
  for (const mod of MODS) assert.ok(!existsSync(join(home, "mods", mod)), mod);
  assert.ok(calls(home).includes("do layout.switch --name main"));
});

test("uninstall does not switch layouts when another one is shown", () => {
  const home = newHome();
  assert.equal(run("install.sh", ["--yes"], home).status, 0);
  const result = run("uninstall.sh", [], home, { STUB_SHOWN: "main" });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(tree(home), []);
  assert.ok(!calls(home).includes("do layout.switch --name main"));
});

test("uninstall with nothing installed changes nothing", () => {
  const home = newHome();
  put(home, { "mods/other/main.js": "mine" });
  const result = run("uninstall.sh", [], home);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(tree(home), ["mods/other/main.js"]);
});
