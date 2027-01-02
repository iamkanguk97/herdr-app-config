import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../../mods/usage/statusline.sh", import.meta.url));
const work = mkdtempSync(join(tmpdir(), "herdr-statusline-"));
after(() => rmSync(work, { recursive: true, force: true }));

const LIMITS = { five_hour: { used_percentage: 23.5, resets_at: 1798790400 }, seven_day: { used_percentage: 41.2, resets_at: 1799038800 } };
// The fields of Claude Code's documented input that matter here, among some that must not be kept.
const input = (more = {}) => ({
  cwd: "/home/me/secret project",
  session_id: "1f0c2a9e-aaaa-4bbb-8ccc-000000000001",
  transcript_path: "/home/me/.claude/projects/x/1f0c2a9e.jsonl",
  model: { id: "claude-opus-5-6", display_name: "Opus" },
  workspace: { current_dir: "/home/me/secret project", added_dirs: [] },
  cost: { total_cost_usd: 0.01, total_duration_ms: 45000, total_api_duration_ms: 2300 },
  context_window: { current_usage: { input_tokens: 8500 } },
  rate_limits: LIMITS,
  ...more,
});

const newHome = () => mkdtempSync(join(work, "home-"));
const folder = (home) => join(home, ".cache", "herdr-app-config");
const kept = (home) => (existsSync(folder(home)) ? readdirSync(folder(home)).sort() : []);
const FILE = "claude-1f0c2a9e-aaaa-4bbb-8ccc-000000000001.json";
const values = (home, file = FILE) => JSON.parse(readFileSync(join(folder(home), file), "utf8"));

function run(home, data, env = {}) {
  const text = typeof data === "string" ? data : JSON.stringify(data);
  const result = spawnSync("/bin/sh", [SCRIPT], { input: text, encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, ...env }, timeout: 10_000 });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  return result.stdout;
}

test("what Claude Code sends goes on unchanged", () => {
  for (const data of [input(), input({ cwd: "/tmp/back\\slash %s \"quoted\" 눈 ❄️" }), input({ rate_limits: undefined }), {}]) {
    assert.equal(run(newHome(), data).trimEnd(), JSON.stringify(data));
  }
  assert.equal(run(newHome(), "not json").trimEnd(), "not json");
});

test("only the limits are kept, in a file per session", () => {
  const home = newHome();
  run(home, input());
  run(home, input({ session_id: "other-session" }));
  assert.deepEqual(kept(home), [FILE, "claude-other-session.json"]);
  assert.deepEqual(values(home), { spent: 2300, rate_limits: LIMITS });
});

test("limits are found however the input is laid out", () => {
  const home = newHome();
  run(home, JSON.stringify(input(), null, 2));
  assert.deepEqual(values(home), { spent: 2300, rate_limits: LIMITS });
});

test("one limit alone, a limit that is null and a gateway's limit are kept as they came", () => {
  for (const rate_limits of [
    { seven_day: LIMITS.seven_day },
    { five_hour: null, seven_day: LIMITS.seven_day },
    { five_hour: LIMITS.five_hour, spend_limit: { used_percentage: 120, resets_at: 1798790400, period: "monthly" } },
  ]) {
    const home = newHome();
    run(home, input({ rate_limits }));
    assert.deepEqual(values(home).rate_limits, rate_limits);
  }
});

test("without limits or a session nothing is written", () => {
  for (const more of [{ rate_limits: undefined }, { rate_limits: null }, { session_id: undefined }, { session_id: "../../up" }]) {
    const home = newHome();
    run(home, input(more));
    assert.deepEqual(kept(home), [], JSON.stringify(more));
  }
});

test("text that looks like limits is not taken for them", () => {
  const home = newHome();
  const fake = '"rate_limits":{"five_hour":{"used_percentage":99,"resets_at":1}}';
  run(home, input({ cwd: `/tmp/${fake}`, rate_limits: undefined }));
  assert.deepEqual(kept(home), []);
  run(home, input({ session_name: fake }));
  assert.deepEqual(values(home).rate_limits, LIMITS);
});

test("a status line drawn again without a new answer leaves the file and its time alone", () => {
  const home = newHome();
  run(home, input());
  const path = join(folder(home), FILE);
  const old = new Date(Date.now() - 3_600_000);
  utimesSync(path, old, old);
  // Claude Code drops a limit whose reset time has passed, with no new answer behind it.
  run(home, input({ rate_limits: { seven_day: LIMITS.seven_day } }));
  assert.deepEqual(values(home).rate_limits, LIMITS);
  assert.ok(Math.abs(statSync(path).mtimeMs - old.getTime()) < 1000);

  run(home, input({ cost: { total_api_duration_ms: 2301 } }));
  assert.ok(Date.now() - statSync(path).mtimeMs < 10_000);
  assert.equal(values(home).spent, 2301);
});

test("a session seen for the first time has limits as old as its conversation", () => {
  const home = newHome();
  const transcript = join(home, "눈 talk.jsonl");
  writeFileSync(transcript, "{}");
  const then = new Date(Date.now() - 3 * 3_600_000);
  utimesSync(transcript, then, then);
  const age = () => Math.round((Date.now() - statSync(join(folder(home), FILE)).mtimeMs) / 3_600_000);
  run(home, input({ transcript_path: transcript }));
  assert.equal(age(), 3);
  // An answer after that is new, whatever the conversation's file says.
  run(home, input({ transcript_path: transcript, cost: { total_api_duration_ms: 2400 } }));
  assert.equal(age(), 0);
});

test("a new session has no conversation yet, and its limits are new", () => {
  const home = newHome();
  run(home, input({ transcript_path: join(home, "not there.jsonl"), cost: { total_api_duration_ms: 0 } }));
  assert.ok(Date.now() - statSync(join(folder(home), FILE)).mtimeMs < 10_000);
  assert.equal(values(home).spent, 0);
});

test("without the time spent on answers every draw counts as new", () => {
  const home = newHome();
  run(home, input({ cost: undefined }));
  const rate_limits = { five_hour: { used_percentage: 50, resets_at: 1798790400 } };
  run(home, input({ cost: undefined, rate_limits }));
  assert.deepEqual(values(home), { spent: null, rate_limits });
});

test("files of sessions quiet for over a day go, and nothing else does", () => {
  const home = newHome();
  mkdirSync(folder(home), { recursive: true });
  const age = (name, hours) => {
    const at = new Date(Date.now() - hours * 3_600_000);
    writeFileSync(join(folder(home), name), "{}");
    utimesSync(join(folder(home), name), at, at);
  };
  age("claude-old.json", 72);
  age("claude-today.json", 5);
  age("notes.txt", 72);
  run(home, input());
  assert.deepEqual(kept(home), [FILE, "claude-today.json", "notes.txt"]);
});

test("a folder that cannot be made costs the status line nothing", () => {
  const home = newHome();
  writeFileSync(join(home, ".cache"), "a file in the way");
  assert.equal(run(home, input()).trimEnd(), JSON.stringify(input()));
  assert.equal(run(join(home, "gone"), input(), { HOME: "" }).trimEnd(), JSON.stringify(input()));
});

test("the next command may end without reading, whatever the length of the input", () => {
  for (const length of [0, 300_000]) {
    for (let time = 0; time < 5; time++) {
      const home = newHome();
      // The pause lets the next command end before the script writes to it.
      const result = spawnSync("/bin/sh", ["-c", `{ sleep 0.05; cat; } | sh '${SCRIPT}' | { echo mine; }`], {
        input: JSON.stringify(input({ padding: "x".repeat(length) })), encoding: "utf8", env: { PATH: process.env.PATH, HOME: home }, timeout: 10_000,
      });
      assert.deepEqual([result.status, result.stdout, result.stderr], [0, "mine\n", ""]);
      assert.deepEqual(kept(home), [FILE]);
      assert.deepEqual(values(home), { spent: 2300, rate_limits: LIMITS });
    }
  }
});
