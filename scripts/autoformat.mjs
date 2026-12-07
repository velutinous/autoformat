#!/usr/bin/env node
// autoformat CLI — run the project's formatter on files you name, or on every
// file changed in the working tree. Same detection the hook uses, so you can
// try it by hand or drop it into CI.
//
//   autoformat               format files changed vs. git
//   autoformat src/a.ts b.py format specific files
//   autoformat --help

import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { detectFormatter } from "../lib/detect.js";

// --exit-zero: print the same report but always exit 0. The slash command
// passes it, because Claude Code throws away the output of a command that
// exits non-zero, and a report of problems is exactly what Claude should see.
const EXIT_ZERO = process.argv.includes("--exit-zero");
if (EXIT_ZERO) {
  process.argv = process.argv.filter((arg) => arg !== "--exit-zero");
  // Keep the whole report, error messages included, on stdout.
  process.stderr.write = process.stdout.write.bind(process.stdout);
}
const exit = (code) => process.exit(EXIT_ZERO ? 0 : code);

function usage() {
  process.stdout.write(
    [
      "autoformat — run your project's formatter on changed or named files",
      "",
      "Usage:",
      "  autoformat [file ...]   format the given files (default: git-changed files)",
      "  autoformat --help",
      "  autoformat --exit-zero  report failures but always exit 0",
      "",
      "Formatters: Prettier, Ruff, Black, gofmt, rustfmt, or custom (.autoformat.json).",
      "A file is skipped when its project configures no formatter for that type.",
      "",
    ].join("\n"),
  );
}

function hashFile(p) {
  try {
    return createHash("sha1").update(readFileSync(p)).digest("hex");
  } catch {
    return null;
  }
}

function gitChangedFiles() {
  const res = spawnSync("git", ["ls-files", "-m", "-o", "--exclude-standard"], {
    encoding: "utf8",
  });
  if (res.status !== 0 || !res.stdout) return [];
  return res.stdout.split("\n").map((s) => s.trim()).filter(Boolean);
}

const argv = process.argv.slice(2);
if (argv.includes("-h") || argv.includes("--help")) {
  usage();
  exit(0);
}

let files = argv.filter((a) => !a.startsWith("-"));
if (files.length === 0) files = gitChangedFiles();

const io = {
  exists: existsSync,
  readText: (p) => {
    try {
      return readFileSync(p, "utf8");
    } catch {
      return null;
    }
  },
};

let formatted = 0;
let skipped = 0;
let failed = 0;

for (const file of files) {
  if (!existsSync(file)) {
    continue;
  }
  const fmt = detectFormatter(file, io);
  if (!fmt) {
    skipped++;
    process.stdout.write(`skip  ${file} (no formatter)\n`);
    continue;
  }
  const before = hashFile(file);
  // With --exit-zero the formatter's stderr joins stdout, so its error is in the report.
  const res = spawnSync(fmt.command, fmt.args, { cwd: fmt.cwd, stdio: ["inherit", "inherit", EXIT_ZERO ? 1 : "inherit"] });
  if (!res || res.error || res.status !== 0) {
    failed++;
    process.stdout.write(`fail  ${file} (${fmt.tool})\n`);
    continue;
  }
  const after = hashFile(file);
  if (before !== after) {
    formatted++;
    process.stdout.write(`fmt   ${file} (${fmt.tool})\n`);
  } else {
    process.stdout.write(`ok    ${file} (${fmt.tool})\n`);
  }
}

process.stdout.write(`\n${formatted} formatted, ${skipped} skipped, ${failed} failed\n`);
exit(failed ? 1 : 0);
