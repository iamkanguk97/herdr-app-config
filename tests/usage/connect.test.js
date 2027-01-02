import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const MOD = fileURLToPath(new URL("../../mods/usage/", import.meta.url));
// On macOS this is bash 3.2.
const BASH = "/bin/bash";
const work = mkdtempSync(join(tmpdir(), "herdr-connect-"));
after(() => rmSync(work, { recursive: true, force: true }));

const find = (name) => spawnSync("/bin/sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).stdout.trim();
const TOOLS = { python3: find("python3"), node: process.execPath, jq: find("jq") };
const usable = (tool) => Boolean(TOOLS[tool]) && spawnSync(TOOLS[tool], ["--version"]).status === 0;
// A PATH with what the scripts use and one JSON tool.
function bin(...tools) {
  const dir = mkdtempSync(join(work, "bin-"));
  for (const name of ["cat", "cp", "dirname", "find", "grep", "mkdir", "mv", "readlink", "rm", "rmdir", "sed", "sh", "touch", "tr"]) symlinkSync(find(name), join(dir, name));
  for (const tool of tools) symlinkSync(TOOLS[tool], join(dir, tool));
  return dir;
}
const ANY = bin(...Object.keys(TOOLS).filter(usable));

// A Herdr home with the mod's scripts in it.
function herdr(name = "herdr-") {
  const home = mkdtempSync(join(work, name));
  mkdirSync(join(home, "mods", "usage"), { recursive: true });
  for (const file of ["connect.sh", "statusline.sh"]) copyFileSync(join(MOD, file), join(home, "mods", "usage", file));
  return home;
}
// A HOME with Claude Code's settings folder.
function person(settings) {
  const dir = mkdtempSync(join(work, "person-"));
  mkdirSync(join(dir, ".claude"));
  if (settings !== undefined) writeFileSync(join(dir, ".claude", "settings.json"), typeof settings === "string" ? settings : `${JSON.stringify(settings, null, 2)}\n`);
  return dir;
}
const text = (dir, name = "settings.json") => readFileSync(join(dir, ".claude", name), "utf8");
const claude = (dir) => JSON.parse(text(dir));
const command = (dir) => claude(dir).statusLine.command;
const BACKUP = "settings.json.before-herdr-app-config";

const connect = (home, dir, action, { path = ANY, ...more } = {}) =>
  spawnSync(BASH, [join(home, "mods/usage/connect.sh"), action], { encoding: "utf8", env: { PATH: path, HOME: dir, ...more }, timeout: 10_000 });
function done(...args) {
  const result = connect(...args);
  assert.deepEqual([result.status, result.stderr], [0, ""]);
  return result.stdout;
}

const SENT = JSON.stringify({ name: "a b", session_id: "s1", cost: { total_api_duration_ms: 5 }, rate_limits: { five_hour: { used_percentage: 7, resets_at: 1 } } });
// Runs the status line command as Claude Code does: in a shell, with its input on stdin.
function draw(dir) {
  const result = spawnSync("/bin/sh", ["-c", command(dir)], { input: SENT, encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir }, timeout: 10_000 });
  return [result.status, result.stdout.trim()];
}
const keptLimits = (dir) => JSON.parse(readFileSync(join(dir, ".cache/herdr-app-config/claude-s1.json"), "utf8")).rate_limits;
// The files in the person's HOME.
const left = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => !entry.isDirectory())
  .map((entry) => join(relative(dir, entry.parentPath), entry.name)).sort();
const LIMITS = { five_hour: { used_percentage: 7, resets_at: 1 } };

// Several commands, both kinds of quotes, a backslash, a dollar and a comment at the end.
const MINE = `input=$(cat); printf '%s' "$input" | sed 's/.*"name":"\\([^"]*\\)".*/[\\1]/' # mine`;
const SETTINGS = { env: { NOTE: "눈 ❄️" }, statusLine: { type: "command", command: MINE, padding: 0 }, theme: "dark" };

for (const tool of Object.keys(TOOLS)) {
  const skip = !usable(tool) && `no ${tool}`;
  test(`on puts the script before the command, off brings the settings back (${tool})`, { skip }, () => {
    const path = bin(tool);
    const home = herdr();
    const dir = person(SETTINGS);
    const before = text(dir);
    assert.equal(done(home, dir, "check", { path }), "off\n");
    done(home, dir, "on", { path });
    assert.equal(done(home, dir, "check", { path }), "on\n");
    assert.deepEqual(claude(dir), { ...SETTINGS, statusLine: { ...SETTINGS.statusLine, command: command(dir) } });
    assert.deepEqual(Object.keys(claude(dir)), Object.keys(SETTINGS));
    assert.equal(text(dir, BACKUP), before);
    assert.deepEqual(draw(dir), [0, "[a b]"]);
    assert.deepEqual(keptLimits(dir), LIMITS);

    const connected = text(dir);
    done(home, dir, "on", { path });
    assert.equal(text(dir), connected);
    assert.equal(text(dir, BACKUP), before);

    done(home, dir, "off", { path });
    assert.equal(text(dir), before);
    assert.deepEqual(left(dir), [".claude/settings.json"]);
  });

  test(`without a status line the script goes in alone and shows nothing (${tool})`, { skip }, () => {
    const path = bin(tool);
    for (const before of [undefined, { theme: "dark" }]) {
      const home = herdr();
      const dir = person(before);
      done(home, dir, "on", { path });
      assert.equal(claude(dir).statusLine.type, "command");
      assert.deepEqual(draw(dir), [0, ""]);
      assert.deepEqual(keptLimits(dir), LIMITS);
      done(home, dir, "off", { path });
      assert.deepEqual(claude(dir), before ?? {});
    }
  });

  test(`settings that are not a JSON object are left alone (${tool})`, { skip }, () => {
    const path = bin(tool);
    for (const odd of ["{ not json", "[]", "null", ""]) {
      const home = herdr();
      const dir = person(odd);
      for (const action of ["check", "on", "off"]) {
        const result = connect(home, dir, action, { path });
        assert.equal(result.status, 1, `${action} ${odd}`);
        assert.match(result.stderr, /^connect\.sh: could not read .* as JSON\n$/);
      }
      assert.deepEqual(readdirSync(join(dir, ".claude")), ["settings.json"]);
      assert.equal(text(dir), odd);
    }
  });
}

test("the exit code and an input nobody reads are as without the script", () => {
  const home = herdr();
  const dir = person({ statusLine: { type: "command", command: "echo mine; exit 3" } });
  done(home, dir, "on");
  assert.deepEqual(draw(dir), [3, "mine"]);
  assert.deepEqual(keptLimits(dir), LIMITS);
});

test("the status line is as before when the script is gone", () => {
  for (const [settings, shown] of [[SETTINGS, "[a b]"], [{}, ""]]) {
    const home = herdr();
    const dir = person(settings);
    done(home, dir, "on");
    rmSync(join(home, "mods"), { recursive: true });
    assert.deepEqual(draw(dir), [0, shown]);
  }
});

test("off clears what connecting left, even when the command has been replaced since", () => {
  const home = herdr();
  const dir = person(SETTINGS);
  done(home, dir, "on");
  draw(dir);
  const replaced = { ...SETTINGS, statusLine: { type: "command", command: "echo new" } };
  writeFileSync(join(dir, ".claude", "settings.json"), JSON.stringify(replaced));
  done(home, dir, "off");
  assert.deepEqual(claude(dir), replaced);
  assert.deepEqual(left(dir), [".claude/settings.json"]);
});

test("settings that cannot be written are left alone, with nothing beside them", { skip: process.getuid?.() === 0 && "root may write anything" }, () => {
  const home = herdr();
  const dir = person(SETTINGS);
  const before = text(dir);
  for (const [path, mode, back] of [[".claude/settings.json", 0o444, 0o644], [".claude", 0o555, 0o755]]) {
    chmodSync(join(dir, path), mode);
    const on = connect(home, dir, "on");
    chmodSync(join(dir, path), back);
    assert.equal(on.status, 1);
    assert.match(on.stderr, /^connect\.sh: cannot write .*\n$/);
    assert.equal(text(dir), before);
    assert.deepEqual(left(dir), [".claude/settings.json"]);
  }
  done(home, dir, "on");
});

test("a command that would break behind the script is refused", () => {
  for (const mine of ["cat <<EOF\nmine\nEOF x", "echo mine \\"]) {
    const home = herdr();
    const dir = person({ statusLine: { type: "command", command: mine } });
    const on = connect(home, dir, "on");
    assert.equal(on.status, 1, mine);
    assert.match(on.stderr, /would not run/);
    assert.equal(command(dir), mine);
    assert.deepEqual(left(dir), [".claude/settings.json"]);
  }
});

test("settings that another program saves in the meantime are not overwritten", () => {
  const home = herdr();
  const dir = person(SETTINGS);
  // A node that saves the settings just after the new ones have been worked out from the old.
  const path = bin();
  const other = JSON.stringify({ theme: "light" });
  writeFileSync(join(path, "node"), `#!/bin/sh\n'${process.execPath}' "$@"; code=$?\ncase "$*" in *"delete data.statusLine"*) printf '%s' '${other}' >'${join(dir, ".claude", "settings.json")}' ;; esac\nexit $code\n`, { mode: 0o755 });
  const on = connect(home, dir, "on", { path });
  assert.equal(on.status, 1);
  assert.match(on.stderr, /changed in the meantime/);
  assert.equal(text(dir), other);
  assert.deepEqual(left(dir), [".claude/settings.json"]);
});

test("without a JSON tool off says what is left to do by hand, if anything", () => {
  const home = herdr();
  const dir = person(SETTINGS);
  const path = bin();
  done(home, dir, "off", { path });
  done(home, dir, "on");
  const off = connect(home, dir, "off", { path });
  assert.equal(off.status, 1);
  assert.match(off.stderr, /python3, node or jq.*by hand/);
});

test("a Herdr home with a quote, a space and a bracket in its name", () => {
  const home = herdr("it's [a] home-");
  const dir = person(SETTINGS);
  done(home, dir, "on");
  assert.deepEqual(draw(dir), [0, "[a b]"]);
  assert.deepEqual(keptLimits(dir), LIMITS);
  done(home, dir, "off");
  assert.deepEqual(claude(dir), SETTINGS);
});

test("another Herdr home takes the first one's place, and the first leaves the other's alone", () => {
  const dir = person(SETTINGS);
  const [first, second] = [herdr(), herdr()];
  done(first, dir, "on");
  assert.equal(done(second, dir, "check"), "off\n");
  done(second, dir, "on");
  const now = command(dir);
  assert.ok(now.includes(second) && !now.includes(first), now);
  draw(dir);
  done(first, dir, "off");
  assert.equal(command(dir), now);
  assert.deepEqual(left(dir), [".cache/herdr-app-config/claude-s1.json", ".claude/settings.json", `.claude/${BACKUP}`]);
  done(second, dir, "off");
  assert.deepEqual(claude(dir), SETTINGS);
});

test("the settings keep their link and who may read them", () => {
  const home = herdr();
  const dir = person();
  const real = join(dir, "dotfiles", "claude.json");
  mkdirSync(dirname(real));
  writeFileSync(real, JSON.stringify(SETTINGS));
  chmodSync(real, 0o600);
  symlinkSync("../dotfiles/claude.json", join(dir, ".claude", "settings.json"));
  done(home, dir, "on");
  assert.ok(lstatSync(join(dir, ".claude", "settings.json")).isSymbolicLink());
  assert.deepEqual([real, join(dir, ".claude", BACKUP)].map((file) => statSync(file).mode & 0o777), [0o600, 0o600]);
  assert.ok(JSON.parse(readFileSync(real, "utf8")).statusLine.command.includes(home));
  assert.deepEqual(readdirSync(dirname(real)), ["claude.json"]);
});

test("CLAUDE_CONFIG_DIR names the settings folder", () => {
  const home = herdr();
  const [dir, other] = [person(SETTINGS), person(SETTINGS)];
  done(home, dir, "on", { CLAUDE_CONFIG_DIR: join(other, ".claude") });
  assert.deepEqual(claude(dir), SETTINGS);
  assert.ok(command(other).includes(home));
});

test("without a settings folder there is nothing to connect", () => {
  const home = herdr();
  const dir = mkdtempSync(join(work, "person-"));
  assert.equal(done(home, dir, "check"), "none\n");
  done(home, dir, "off");
  const on = connect(home, dir, "on");
  assert.equal(on.status, 1);
  assert.match(on.stderr, /no Claude Code settings folder/);
  assert.deepEqual(readdirSync(dir), []);
});

test("a command changed by hand around the script stays, and off says so", () => {
  const home = herdr();
  const line = `sh '${home}/mods/usage/statusline.sh' | tee /dev/null`;
  const dir = person({ statusLine: { type: "command", command: line } });
  done(home, dir, "on");
  assert.equal(command(dir), line);
  const off = connect(home, dir, "off");
  assert.equal(off.status, 1);
  assert.match(off.stderr, /still names/);
  assert.equal(command(dir), line);
});
