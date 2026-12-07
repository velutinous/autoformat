# Changelog

## [0.1.1] - 2026-12-07

### Fixed

- `/autoformat:format` now runs outside auto mode. The command pre-approves the plugin's own script with `allowed-tools`; without that, Claude Code refuses to run a command embedded in a slash command and the whole invocation stops.
- `/autoformat:format` now shows its report when there is something to report. The script exits 1 in that case, and Claude Code discards the output of an embedded command that exits non-zero, so Claude never saw the result. The command now passes `--exit-zero`. The CLI's exit codes are unchanged for scripts and CI.
- With `--exit-zero`, a formatter's own error message is part of the report instead of going to a separate stream.

### Changed

- Install from the shared marketplace: `/plugin marketplace add velutinous/claude-plugins`, then `/plugin install autoformat@velutinous`. The marketplace file in this repository is gone. Several of my plugins each declared a marketplace with the same name, Claude Code keeps one marketplace per name, and installing a second plugin could stop the first from loading.
- The README names the slash command by its full name, `/autoformat:format`, and shows how to run the CLI without installing it (`npx -y github:velutinous/autoformat`).

### Added

- `--exit-zero` on the CLI: print the same report, error messages included, on stdout and always exit 0.

- `test/wiring.test.js`: checks that each command is pre-approved for exactly the script it runs, passes `--exit-zero`, and points at a script that exists in the plugin.

### How this was checked

Unit tests (including new CLI tests for `--exit-zero`), `claude plugin validate`, and an install through the shared marketplace with Claude Code 2.1.337. The slash-command fixes follow the Claude Code documentation for embedded commands; they have not yet been exercised in a live Claude session.

## [0.1.0] - 2026-12-06

First release.
