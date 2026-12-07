# autoformat

A Claude Code plugin that formats each file **right after Claude edits it**, using the formatter your project already configures — no extra config, no stale diffs.

When Claude writes or edits a file, a `PostToolUse` hook runs your project's formatter on just that file. If the file changes, Claude is told to re-read it before editing again, so its view of the file never drifts from what's on disk.

```
Claude edits src/api.ts  →  prettier --write src/api.ts  →  "re-read it before editing again"
```

## Install

```
/plugin marketplace add velutinous/claude-plugins
/plugin install autoformat@velutinous
```

The first line adds [one marketplace](https://github.com/velutinous/claude-plugins) that holds all of my Claude Code plugins; you only need it once.

That's it. The hook is active in every session once installed.

## What it runs

It only formats a file when the project is already set up for that formatter, so it never imposes a style you didn't ask for:

| Language | Formatter | Triggered by |
|----------|-----------|--------------|
| JS/TS, JSON, CSS, HTML, Vue, Svelte, Markdown, YAML, GraphQL | **Prettier** (`npx --no-install prettier --write`) | a `.prettierrc*` / `prettier.config.*`, or a `prettier` key/dependency in `package.json` |
| Python | **Ruff** (`ruff format`) | `ruff.toml`, `.ruff.toml`, or `[tool.ruff]` in `pyproject.toml` |
| Python | **Black** (`black --quiet`) | `[tool.black]` in `pyproject.toml` (used when Ruff isn't configured) |
| Go | **gofmt** (`gofmt -w`) | a `go.mod` in the tree |
| Rust | **rustfmt** (`rustfmt`) | a `Cargo.toml` (edition read from it) |

Detection walks up from the edited file, so it works in monorepos and subpackages. A file with no configured formatter is left untouched.

### Custom formatters

Drop a `.autoformat.json` anywhere in the tree to add or override a formatter. `$FILE` is replaced with the path being formatted:

```json
{
  "formatters": [
    { "extensions": [".sql"], "tool": "sqlfluff", "command": "sqlfluff", "args": ["format", "$FILE"] }
  ]
}
```

A custom entry wins over the built-in for the same extension.

## The `/autoformat:format` command

Run the same detection by hand on files you name, or on everything changed in the working tree:

```
/autoformat:format                 # files changed vs. git
/autoformat:format src/api.ts      # specific files
```

A plugin's command carries the plugin's name as a prefix; typing `/format` finds it in the menu.

Or run the same thing from a shell, with nothing to install:

```
npx -y github:velutinous/autoformat src/api.ts db/schema.sql
```

## Safe by design

The hook never blocks Claude's work. A missing formatter, a config it can't parse, a formatter that isn't installed, or a format run that fails — each just exits quietly and lets the edit stand. It only speaks up when a file actually changed.

## Development

```
node --test
```

Zero runtime dependencies. The detection logic (`lib/detect.js`) is pure and fully unit-tested; the hook and CLI are tested end to end with a custom formatter.

## License

MIT
