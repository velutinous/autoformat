import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const HOOK = path.join(here, "..", "hooks", "format.mjs");

// Run the hook with a given stdin payload. Returns { status, stdout }.
function runHook(payload) {
  const res = spawnSync("node", [HOOK], {
    input: typeof payload === "string" ? payload : JSON.stringify(payload),
    encoding: "utf8",
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

function tmp() {
  return mkdtempSync(path.join(tmpdir(), "autofmt-"));
}

// Write a custom formatter config pointing at a tiny node script.
function wireFormatter(dir, extensions, scriptBody) {
  const script = path.join(dir, "fmt.mjs");
  writeFileSync(script, scriptBody);
  writeFileSync(
    path.join(dir, ".autoformat.json"),
    JSON.stringify({ formatters: [{ extensions, tool: "testfmt", command: "node", args: [script, "$FILE"] }] }),
  );
}

test("malformed JSON on stdin exits 0 with no output", () => {
  const r = runHook("not json {");
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
});

test("missing file_path exits 0", () => {
  const r = runHook({ tool_name: "Write", tool_input: {} });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
});

test("a nonexistent file exits 0", () => {
  const r = runHook({ tool_input: { file_path: "/no/such/file-xyz.ts" } });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
});

test("a file with no configured formatter exits 0 and stays quiet", () => {
  const dir = tmp();
  const f = path.join(dir, "notes.txt");
  writeFileSync(f, "hello");
  const r = runHook({ tool_input: { file_path: f } });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
  assert.equal(readFileSync(f, "utf8"), "hello"); // untouched
});

test("runs the formatter and reports the change when the file is rewritten", () => {
  const dir = tmp();
  wireFormatter(
    dir,
    [".sql"],
    'import{readFileSync,writeFileSync}from"node:fs";const p=process.argv[2];writeFileSync(p,readFileSync(p,"utf8").toUpperCase());',
  );
  const f = path.join(dir, "q.sql");
  writeFileSync(f, "select 1;");
  const r = runHook({ tool_input: { file_path: f } });
  assert.equal(r.status, 0);
  assert.equal(readFileSync(f, "utf8"), "SELECT 1;");
  const out = JSON.parse(r.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, "PostToolUse");
  assert.match(out.hookSpecificOutput.additionalContext, /reformatted q\.sql with testfmt/);
});

test("stays quiet when the formatter makes no change", () => {
  const dir = tmp();
  wireFormatter(dir, [".sql"], 'process.exit(0);'); // touches nothing
  const f = path.join(dir, "q.sql");
  writeFileSync(f, "select 1;");
  const r = runHook({ tool_input: { file_path: f } });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
});

test("a failing formatter never blocks (exit 0, no output)", () => {
  const dir = tmp();
  wireFormatter(dir, [".sql"], 'process.exit(3);'); // non-zero
  const f = path.join(dir, "q.sql");
  writeFileSync(f, "select 1;");
  const r = runHook({ tool_input: { file_path: f } });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
});

test("finds the config from a nested file and formats it", () => {
  const dir = tmp();
  wireFormatter(
    dir,
    [".sql"],
    'import{readFileSync,writeFileSync}from"node:fs";const p=process.argv[2];writeFileSync(p,readFileSync(p,"utf8").toUpperCase());',
  );
  const sub = path.join(dir, "db", "queries");
  mkdirSync(sub, { recursive: true });
  const f = path.join(sub, "q.sql");
  writeFileSync(f, "select 2;");
  const r = runHook({ tool_input: { file_path: f } });
  assert.equal(r.status, 0);
  assert.equal(readFileSync(f, "utf8"), "SELECT 2;");
});
