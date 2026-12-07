---
description: Format files with the project's configured formatter (Prettier, Ruff, Black, gofmt, rustfmt, or custom)
argument-hint: "[path ...]"
allowed-tools: Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/autoformat.mjs" *)
---

Run the project's configured code formatter.

!`node "${CLAUDE_PLUGIN_ROOT}/scripts/autoformat.mjs" --exit-zero $ARGUMENTS`

The output above lists each file that was formatted, skipped (no formatter
configured for that type), or failed. If a file was reformatted, re-read it
before making further edits. Report the result briefly to the user.
