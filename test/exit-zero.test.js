import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "autoformat.mjs");
const run = (args, cwd) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", cwd });

// A project whose formatter always fails with a message on stderr.
function failingProject() {
  const dir = mkdtempSync(path.join(tmpdir(), "autofmt-exit-"));
  const script = path.join(dir, "fmt.mjs");
  writeFileSync(script, 'process.stderr.write("fmt: syntax error at line 1\\n"); process.exit(2);');
  writeFileSync(
    path.join(dir, ".autoformat.json"),
    JSON.stringify({ formatters: [{ extensions: [".sql"], tool: "testfmt", command: "node", args: [script, "$FILE"] }] }),
  );
  const file = path.join(dir, "q.sql");
  writeFileSync(file, "select 1;");
  return { dir, file };
}

test("a failed format exits 1, for scripts and CI", () => {
  const { dir, file } = failingProject();
  const r = run([file], dir);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /0 formatted, 0 skipped, 1 failed/);
});

test("--exit-zero reports the same failure on stdout and exits 0, for the slash command", () => {
  const { dir, file } = failingProject();
  const r = run(["--exit-zero", file], dir);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /fail .*q\.sql \(testfmt\)/);
  assert.match(r.stdout, /0 formatted, 0 skipped, 1 failed/);
  assert.match(r.stdout, /fmt: syntax error at line 1/, "the formatter's own error is part of the report");
});

test("--exit-zero is not mistaken for a file to format", () => {
  const { dir, file } = failingProject();
  const r = run([file, "--exit-zero"], dir);
  assert.doesNotMatch(r.stdout, /exit-zero/);
});
