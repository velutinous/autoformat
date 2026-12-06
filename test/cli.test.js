import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(here, "..", "scripts", "autoformat.mjs");

function runCli(args, cwd) {
  const res = spawnSync("node", [CLI, ...args], { encoding: "utf8", cwd });
  return { status: res.status, stdout: res.stdout };
}

test("--help prints usage and exits 0", () => {
  const r = runCli(["--help"]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /run your project's formatter/);
});

test("formats a named file via a custom formatter", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "autofmt-cli-"));
  const script = path.join(dir, "fmt.mjs");
  writeFileSync(
    script,
    'import{readFileSync,writeFileSync}from"node:fs";const p=process.argv[2];writeFileSync(p,readFileSync(p,"utf8").toUpperCase());',
  );
  writeFileSync(
    path.join(dir, ".autoformat.json"),
    JSON.stringify({ formatters: [{ extensions: [".sql"], tool: "testfmt", command: "node", args: [script, "$FILE"] }] }),
  );
  const f = path.join(dir, "q.sql");
  writeFileSync(f, "select 1;");
  const r = runCli([f]);
  assert.equal(r.status, 0);
  assert.equal(readFileSync(f, "utf8"), "SELECT 1;");
  assert.match(r.stdout, /1 formatted/);
});

test("skips a file with no formatter and reports it", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "autofmt-cli-"));
  const f = path.join(dir, "readme.txt");
  writeFileSync(f, "hi");
  const r = runCli([f]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /skip/);
  assert.match(r.stdout, /0 formatted, 1 skipped/);
});
