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
  "basename", "bash", "cat", "cmp", "cp", "curl", "dirname", "find", "grep", "gzip", "head", "mkdir", "mktemp", "mv", "readlink", "rm", "rmdir",
  "sed", "sh", "sort", "stty", "tar", "tr",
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

// A setup of its own for the questions, so what they show does not depend on the real layout's wording.
const ASKING = join(work, "asking");
put(ASKING, {
  "mods/bowl/main.js": "export default {};\n",
  "themes/plain.json": "{}\n",
  "layouts/fruits.json": JSON.stringify({
    id: "root",
    type: "row",
    options: {
      fruit: {
        kind: "choice",
        label: "Fruit",
        description: "Apple: red\nPear: green\nPlum: purple",
        default: "pear",
        choices: [{ value: "apple", label: "A" }, { value: "pear", label: "P" }, { value: "plum", label: "L" }],
      },
      peeled: { kind: "switch", label: "Peeled", default: false },
      size: {
        kind: "choice",
        label: "Size",
        description: "How big each piece is.",
        default: "small",
        choices: [{ value: "small", label: "S" }, { value: "medium", label: "M" }, { value: "large", label: "L" }],
      },
    },
    children: [],
  }),
});
cpSync(join(REPO, "install.sh"), join(ASKING, "install.sh"));

const NO_TERMINAL = !usable("python3") && "no python3 to make a terminal with";
const KEY = { up: "\x1b[A", down: "\x1b[B", enter: "\r" };

// What a terminal shows after `out`, for the few control sequences the installer prints.
function screen(out) {
  const lines = [""];
  let row = 0;
  let col = 0;
  for (const part of out.split(/(\x1b\[[0-9;?]*[A-Za-z]|\r|\n)/)) {
    if (part === "\n") {
      row += 1;
      if (row === lines.length) lines.push("");
    } else if (part === "\r") {
      col = 0;
    } else if (part.startsWith("\x1b[")) {
      if (part.endsWith("A")) row = Math.max(0, row - (Number(part.slice(2, -1)) || 1));
      if (part.endsWith("K")) lines[row] = lines[row].slice(0, col);
    } else if (part) {
      lines[row] = lines[row].slice(0, col).padEnd(col) + part + lines[row].slice(col + part.length);
      col += part.length;
    }
  }
  return lines.map((line) => line.trimEnd()).join("\n");
}

// Runs argv in a terminal of its own. Each step waits until its text shows, then types its keys.
function inTerminal(argv, steps, home, options) {
  const run = spawnSync(JSON_TOOLS.python3, [join(REPO, "tests", "terminal.py"), JSON.stringify(steps), ...argv], {
    encoding: "utf8",
    env: env(home, { TERM: "xterm-256color", ...options }),
    timeout: 30000,
  });
  assert.equal(run.status, 0, run.stderr);
  const result = JSON.parse(run.stdout);
  return { ...result, screen: screen(result.out) };
}

const ask = (args, steps, home, options) => inTerminal([BASH, join(ASKING, "install.sh"), ...args], steps, home, options);
const fruits = (home) => JSON.parse(read(home, "settings.json")).layouts.fruits;
const ENTER_ALL = [["1. Fruit", KEY.enter], ["2. Peeled", KEY.enter], ["3. Size", KEY.enter]];

test("each question is a numbered list, with the description's lines as the choices when there is one per choice", { skip: NO_TERMINAL }, () => {
  const result = ask([], ENTER_ALL, newHome());
  assert.equal(result.code, 0, result.out);
  assert.deepEqual(result.unseen, []);
  const shown = result.screen.slice(result.screen.indexOf("1. Fruit"), result.screen.indexOf("Installed"));
  assert.equal(
    shown,
    [
      "1. Fruit",
      "",
      "  Apple: red",
      "❯ Pear: green",
      "  Plum: purple",
      "",
      "2. Peeled",
      "",
      "  on",
      "❯ off",
      "",
      "3. Size",
      "",
      "How big each piece is.",
      "",
      "❯ small",
      "  medium",
      "  large",
      "",
      "",
    ].join("\n"),
  );
});

test("the arrow keys move the pointer and Enter saves the choice it is on", { skip: NO_TERMINAL }, () => {
  const home = newHome();
  const steps = [["1. Fruit", KEY.down + KEY.enter], ["2. Peeled", KEY.up + KEY.enter], ["3. Size", KEY.down + KEY.down + KEY.enter]];
  const result = ask([], steps, home);
  assert.equal(result.code, 0, result.out);
  assert.deepEqual(result.unseen, []);
  assert.deepEqual(fruits(home), { fruit: "plum", peeled: true, size: "large" });
  const shown = result.screen.slice(result.screen.indexOf("1. Fruit"), result.screen.indexOf("2. Peeled"));
  assert.equal(shown, ["1. Fruit", "", "  Apple: red", "  Pear: green", "❯ Plum: purple", "", ""].join("\n"));
});

test("the pointer stops at the first and the last choice", { skip: NO_TERMINAL }, () => {
  const home = newHome();
  const steps = [
    ["1. Fruit", KEY.up + KEY.up + KEY.enter],
    ["2. Peeled", KEY.down + KEY.down + KEY.up + KEY.enter],
    ["3. Size", KEY.down + KEY.down + KEY.down + KEY.enter],
  ];
  const result = ask([], steps, home);
  assert.equal(result.code, 0, result.out);
  assert.deepEqual(fruits(home), { fruit: "apple", peeled: true, size: "large" });
});

test("Enter without moving the pointer leaves that option as it is", { skip: NO_TERMINAL }, () => {
  const home = newHome();
  writeFileSync(join(home, "settings.json"), '{"zoom":1}\n');
  const result = ask([], ENTER_ALL, home);
  assert.equal(result.code, 0, result.out);
  assert.deepEqual(result.unseen, []);
  assert.equal(read(home, "settings.json"), '{"zoom":1}\n');
  assert.ok(!existsSync(join(home, "settings.json.bak")));
});

test("an option given as a flag is not asked, and the others are numbered from 1", { skip: NO_TERMINAL }, () => {
  const home = newHome();
  const result = ask(["--fruit", "apple"], [["1. Peeled", KEY.enter], ["2. Size", KEY.down + KEY.enter]], home);
  assert.equal(result.code, 0, result.out);
  assert.deepEqual(result.unseen, []);
  assert.ok(!result.screen.includes("Fruit"), result.screen);
  assert.deepEqual(fruits(home), { fruit: "apple", size: "medium" });
});

test("in the real layout only Season's description has one line per choice, so only it is listed by its lines", () => {
  const options = JSON.parse(read(REPO, "layouts", `${LAYOUT}.json`)).options;
  const listedByLines = Object.keys(options).filter((key) => {
    const choices = options[key].kind === "switch" ? 2 : options[key].choices.length;
    return (options[key].description ?? "").split("\n").length === choices;
  });
  assert.deepEqual(listedByLines, ["season"]);
});

for (const tool of Object.keys(JSON_TOOLS)) {
  const skip = NO_TERMINAL || (!usable(tool) && `no ${tool}`);
  test(`the pointer starts on the choice saved in settings.json, else on the default (${tool} only)`, { skip }, () => {
    const home = newHome();
    put(home, { "settings.json": JSON.stringify({ layouts: { fruits: { fruit: "plum", peeled: true, size: "huge" } } }) });
    const steps = [["1. Fruit", KEY.up + KEY.enter], ["2. Peeled", KEY.down + KEY.enter], ["3. Size", KEY.down + KEY.enter]];
    const result = ask([], steps, home, { path: bin([tool]) });
    assert.equal(result.code, 0, result.out);
    assert.deepEqual(result.unseen, []);
    assert.deepEqual(fruits(home), { fruit: "pear", peeled: false, size: "medium" });
  });
}

const COLOR = /\x1b\[[0-9;]*m/;

test("only the line the pointer is on is in color", { skip: NO_TERMINAL }, () => {
  const result = ask([], ENTER_ALL, newHome());
  assert.equal(result.code, 0, result.out);
  const line = (text) => result.out.split("\n").find((row) => row.includes(text));
  assert.match(line("❯ Pear: green"), /\x1b\[[0-9;]+m❯ Pear: green\x1b\[0?m/);
  assert.doesNotMatch(line("Apple: red"), COLOR);
  assert.doesNotMatch(line("Plum: purple"), COLOR);
});

test("NO_COLOR leaves the pointer and no color", { skip: NO_TERMINAL }, () => {
  const result = ask([], ENTER_ALL, newHome(), { NO_COLOR: "1" });
  assert.equal(result.code, 0, result.out);
  assert.doesNotMatch(result.out, COLOR);
  assert.ok(result.screen.includes("❯ Pear: green"), result.screen);
});

test("a terminal that cannot move the cursor is asked to type the choice", { skip: NO_TERMINAL }, () => {
  const home = newHome();
  const steps = [["(default pear): ", "plum\n"], ["(default off): ", "\n"], ["(default small): ", "tiny\n"], ["not one of them", "large\n"]];
  const result = ask([], steps, home, { TERM: "dumb" });
  assert.equal(result.code, 0, result.out);
  assert.deepEqual(result.unseen, []);
  assert.deepEqual(fruits(home), { fruit: "plum", size: "large" });
  const shown = result.screen.slice(result.screen.indexOf("1. Fruit"), result.screen.indexOf("2. Peeled"));
  assert.equal(
    shown,
    ["1. Fruit", "", "Apple: red", "Pear: green", "Plum: purple", "", "apple / pear / plum (default pear): plum", "", ""].join("\n"),
  );
});

test("Ctrl-C at a question installs nothing and gives the terminal back as it was", { skip: NO_TERMINAL }, () => {
  const home = newHome();
  // stty reports how the terminal was left; the trap keeps this shell alive when the Ctrl-C is a signal.
  const outer = [BASH, "-c", 'trap : INT; "$@"; code=$?; stty -a; exit "$code"', "outer", BASH, join(ASKING, "install.sh")];
  const result = inTerminal(outer, [["1. Fruit", "\x03"]], home);
  assert.equal(result.code, 130, result.out);
  assert.deepEqual(tree(home), []);
  const left = result.out.slice(result.out.indexOf("speed "));
  assert.match(left, /\secho\s/);
  assert.match(left, /\sisig\s/);
  assert.ok(result.out.includes("\x1b[?25l"), "the cursor is hidden while the lists are shown");
  assert.ok(result.out.lastIndexOf("\x1b[?25h") > result.out.lastIndexOf("\x1b[?25l"), "the cursor is shown again");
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

// The setup packed the way GitHub serves a branch.
function tarball() {
  const file = join(work, "main.tar.gz");
  if (!existsSync(file)) {
    cpSync(CLONE, join(work, "herdr-app-config-main"), { recursive: true });
    const packed = spawnSync(which("tar"), ["-czf", file, "-C", work, "herdr-app-config-main"], {
      env: { ...process.env, COPYFILE_DISABLE: "1" },
    });
    assert.equal(packed.status, 0);
  }
  return file;
}

test("piped into bash it downloads the setup and installs the same files", { skip: !which("curl") && "no curl" }, () => {
  const home = newHome();
  const cwd = mkdtempSync(join(work, "cwd-"));
  const result = spawnSync(BASH, ["-s", "--", "--yes"], {
    input: read(CLONE, "install.sh"),
    cwd,
    encoding: "utf8",
    env: env(home, { HERDR_APP_CONFIG_TARBALL: `file://${tarball()}` }),
    timeout: 30000,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(tree(home), INSTALLED);
  for (const file of FILES) assert.ok(readFileSync(join(home, file)).equals(readFileSync(join(REPO, file))), file);
  assert.deepEqual(tree(cwd), []);
});

test("piped into bash it takes the keys from the terminal, not from the script", { skip: NO_TERMINAL || (!which("curl") && "no curl") }, () => {
  const home = newHome();
  const piped = [BASH, "-c", '"$0" -s <"$1"', BASH, join(CLONE, "install.sh")];
  const steps = [["1. Season", KEY.down + KEY.enter], ["2. Seasonal colors", KEY.enter], ["3. Seasonal effect", KEY.enter], ["4. Finished mark", KEY.enter]];
  const result = inTerminal(piped, steps, home, { HERDR_APP_CONFIG_TARBALL: `file://${tarball()}` });
  assert.equal(result.code, 0, result.out);
  assert.deepEqual(result.unseen, []);
  assert.deepEqual(JSON.parse(read(home, "settings.json")), { layouts: { [LAYOUT]: { season: "spring" } } });
  assert.deepEqual(tree(home), [...INSTALLED, "settings.json"].sort());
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

test("uninstall removes the notifier app that away-alert built", () => {
  const home = join(work, "with-notifier");
  mkdirSync(home);
  assert.equal(run("install.sh", ["--yes"], home).status, 0);
  put(home, { "data/away-alert/Herdr.app/Contents/Info.plist": "x", "data/away-alert/Herdr.app.sum": "1", "data/other/kept": "x" });
  assert.equal(run("uninstall.sh", [], home).status, 0);
  assert.deepEqual(tree(home).filter((file) => file.startsWith("data/")), ["data/other/kept"]);
  assert.ok(!existsSync(join(home, "data/away-alert")));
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

// Claude Code's settings folder in a HOME of its own. What connecting does to it is in usage/connect.test.js.
const SETTINGS = { statusLine: { type: "command", command: "cat >/dev/null; echo mine", padding: 0 }, theme: "dark" };
function person(text = `${JSON.stringify(SETTINGS, null, 2)}\n`) {
  const dir = mkdtempSync(join(work, "person-"));
  put(dir, { ".claude/settings.json": text });
  return dir;
}
const claude = (dir) => JSON.parse(read(dir, ".claude", "settings.json"));

test("--status-line on connects Claude Code's status line, off gives it back", () => {
  const home = newHome();
  const dir = person();
  const on = run("install.sh", ["--status-line", "on", "--yes"], home, { HOME: dir });
  assert.equal(on.status, 0, on.stderr);
  assert.ok(claude(dir).statusLine.command.includes(join(home, "mods/usage/statusline.sh")));
  assert.ok(!existsSync(join(home, "settings.json")), "it is not an option of the layout");
  const off = run("install.sh", ["--status-line", "off", "--yes"], home, { HOME: dir });
  assert.equal(off.status, 0, off.stderr);
  assert.deepEqual(claude(dir), SETTINGS);
});

test("uninstall gives Claude Code's status line back", () => {
  const home = newHome();
  const dir = person();
  assert.equal(run("install.sh", ["--status-line", "on", "--season", "winter", "--yes"], home, { HOME: dir }).status, 0);
  assert.deepEqual(JSON.parse(read(home, "settings.json")), { layouts: { [LAYOUT]: { season: "winter" } } });
  const result = run("uninstall.sh", [], home, { HOME: dir });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(claude(dir), SETTINGS);
  assert.deepEqual(tree(home), ["settings.json"]);
});

test("uninstall goes on when the status line was changed by hand around the script, and says so", () => {
  const home = newHome();
  const command = `sh '${home}/mods/usage/statusline.sh' | tee /dev/null`;
  const dir = person(JSON.stringify({ statusLine: { type: "command", command } }));
  assert.equal(run("install.sh", ["--yes"], home, { HOME: dir }).status, 0);
  const result = run("uninstall.sh", [], home, { HOME: dir });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(claude(dir).statusLine.command, command);
  assert.match(result.stderr, /still names/);
  assert.deepEqual(tree(home), []);
});

test("Claude Code settings that cannot be read, or are not there, stop --status-line on before anything is changed", () => {
  for (const [dir, message] of [[person("{ not json"), /as JSON; nothing was changed/], [mkdtempSync(join(work, "person-")), /no Claude Code settings folder.*; nothing was changed/]]) {
    const before = tree(dir);
    const home = newHome();
    const result = run("install.sh", ["--status-line", "on", "--yes"], home, { HOME: dir });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, message);
    assert.deepEqual(tree(home), []);
    assert.deepEqual(tree(dir), before);
  }
});

test("a status line that cannot be connected fails the install, which is otherwise complete", () => {
  const home = newHome();
  const dir = person(JSON.stringify({ statusLine: { type: "command", command: "echo mine \\" } }));
  const result = run("install.sh", ["--status-line", "on", "--yes"], home, { HOME: dir });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /would not run[^]*everything else is installed/);
  assert.deepEqual(tree(home), INSTALLED);
});

test("without --status-line nothing of Claude Code's is touched, and --yes says how to connect", () => {
  for (const text of [undefined, "{ not json"]) {
    const home = newHome();
    const dir = person(text);
    const before = read(dir, ".claude", "settings.json");
    const result = run("install.sh", ["--yes"], home, { HOME: dir });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(read(dir, ".claude", "settings.json"), before);
    assert.deepEqual(tree(join(dir, ".claude")), ["settings.json"]);
    assert.equal(result.stdout.includes(`bash ${home}/mods/usage/connect.sh on`), text === undefined, result.stdout);
  }
});

const REAL = [["1. Season", KEY.enter], ["2. Seasonal colors", KEY.enter], ["3. Seasonal effect", KEY.enter], ["4. Finished mark", KEY.enter]];
const askReal = (steps, home, dir) => inTerminal([BASH, join(CLONE, "install.sh")], steps, home, { HOME: dir });

test("connecting is the last question, and Enter alone leaves Claude Code's settings as they are", { skip: NO_TERMINAL }, () => {
  const dir = person();
  const before = read(dir, ".claude", "settings.json");
  const result = askReal([...REAL, ["5. Claude Code", KEY.enter]], newHome(), dir);
  assert.equal(result.code, 0, result.out);
  assert.deepEqual(result.unseen, []);
  assert.equal(read(dir, ".claude", "settings.json"), before);
  const shown = result.screen.slice(result.screen.indexOf("5. Claude Code"), result.screen.indexOf("Installed"));
  assert.match(shown, /~\/\.claude\/settings\.json/);
  assert.match(shown, /\n {2}on\n❯ off\n/);
});

test("answering on connects, and it is not asked again once connected", { skip: NO_TERMINAL }, () => {
  const home = newHome();
  const dir = person();
  const first = askReal([...REAL, ["5. Claude Code", KEY.up + KEY.enter]], home, dir);
  assert.equal(first.code, 0, first.out);
  assert.ok(claude(dir).statusLine.command.includes(home));
  assert.ok(!existsSync(join(home, "settings.json")));
  const second = askReal(REAL, home, dir);
  assert.equal(second.code, 0, second.out);
  assert.ok(!second.screen.includes("5. "), second.screen);
  assert.ok(claude(dir).statusLine.command.includes(home));
});

test("without Claude Code there is no question about it", { skip: NO_TERMINAL }, () => {
  const result = askReal(REAL, newHome(), mkdtempSync(join(work, "person-")));
  assert.equal(result.code, 0, result.out);
  assert.ok(!result.screen.includes("5. "), result.screen);
});
