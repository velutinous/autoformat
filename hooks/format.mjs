#!/usr/bin/env node
// autoformat PostToolUse hook.
//
// Claude Code runs this after every Write/Edit. It reads the hook payload from
// stdin, figures out the project's formatter for the edited file, runs it on
// that one file, and — only if the file actually changed — tells Claude to
// re-read it. A missing formatter, a parse error, or a failed format run never
// blocks Claude's work: the hook just exits 0 and stays quiet.

import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { detectFormatter } from "../lib/detect.js";

function readStdin() {
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

function hashFile(p) {
  try {
    return createHash("sha1").update(readFileSync(p)).digest("hex");
  } catch {
    return null;
  }
}

function done() {
  process.exit(0);
}

let payload = null;
try {
  payload = JSON.parse(readStdin());
} catch {
  done();
}

const filePath = payload && payload.tool_input && payload.tool_input.file_path;
if (typeof filePath !== "string" || filePath === "" || !existsSync(filePath)) done();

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

let fmt = null;
try {
  fmt = detectFormatter(filePath, io);
} catch {
  done();
}
if (!fmt) done();

const before = hashFile(filePath);
let res = null;
try {
  res = spawnSync(fmt.command, fmt.args, {
    cwd: fmt.cwd,
    encoding: "utf8",
    timeout: 20000,
    stdio: ["ignore", "pipe", "pipe"],
  });
} catch {
  done();
}
if (!res || res.error || res.status !== 0) done(); // never block on a format failure

const after = hashFile(filePath);
if (before !== null && after !== null && before !== after) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PostToolUse",
        additionalContext: `autoformat: reformatted ${path.basename(
          filePath,
        )} with ${fmt.tool}. The file on disk changed; re-read it before editing again.`,
      },
    }) + "\n",
  );
}
done();
