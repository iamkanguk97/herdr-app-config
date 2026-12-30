import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../../mods/away-alert/notifier.sh", import.meta.url));
const skip = process.platform !== "darwin" && "macOS only";

const work = mkdtempSync(join(tmpdir(), "herdr-notifier-"));
after(() => rmSync(work, { recursive: true, force: true }));

function herdr(name, logo) {
  const app = join(work, name, "Herdr.app");
  mkdirSync(join(app, "Contents/Resources"), { recursive: true });
  writeFileSync(join(app, "Contents/Info.plist"), `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>CFBundleIconFile</key><string>Herdr</string></dict></plist>`);
  writeFileSync(join(app, "Contents/Resources/Herdr.icns"), logo);
  return app;
}

const sh = (command, ...args) => spawnSync(command, args, { encoding: "utf8" });
const build = (dir, app) => sh("/bin/bash", SCRIPT, dir, app);

test("the notifier has Herdr's name and logo, an id of its own and a valid signature", { skip }, () => {
  const dir = join(work, "with space", "away-alert");
  const made = build(dir, herdr("one", "logo"));
  assert.equal(made.status, 0, made.stderr);
  assert.equal(made.stdout, "built\n");
  const app = join(dir, "Herdr.app");
  const info = JSON.parse(sh("plutil", "-convert", "json", "-o", "-", join(app, "Contents/Info.plist")).stdout);
  assert.equal(info.CFBundleName, "Herdr");
  assert.equal(info.CFBundleIdentifier, "herdr-app-config.notifier");
  assert.equal(info.LSUIElement, true);
  assert.equal(info.CFBundleIconName, undefined);
  assert.equal(readFileSync(join(app, "Contents/Resources", `${info.CFBundleIconFile}.icns`), "utf8"), "logo");
  assert.equal(sh("codesign", "--verify", "--strict", app).status, 0);
  assert.deepEqual(readdirSync(dir).sort(), ["Herdr.app", "Herdr.app.sum"]);
});

test("it is built again only when Herdr's logo changes", { skip }, () => {
  const dir = join(work, "again");
  build(dir, herdr("two", "logo"));
  const first = statSync(join(dir, "Herdr.app")).ino;
  assert.equal(build(dir, herdr("two", "logo")).stdout, "");
  assert.equal(statSync(join(dir, "Herdr.app")).ino, first);
  assert.equal(build(dir, herdr("two", "new logo")).stdout, "built\n");
  assert.notEqual(statSync(join(dir, "Herdr.app")).ino, first);
});

test("without Herdr's logo it fails, says why and leaves nothing", { skip }, () => {
  const dir = join(work, "none");
  const made = build(dir, join(work, "missing", "Herdr.app"));
  assert.notEqual(made.status, 0);
  assert.notEqual(made.stderr, "");
  assert.throws(() => readdirSync(dir));
});
