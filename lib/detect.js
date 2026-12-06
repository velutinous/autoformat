// autoformat — decide which formatter should run on a file.
//
// Pure logic, depends only on node:path. All filesystem access is passed in as
// `io`, so this module is fully testable and never touches the disk itself.
//
//   detectFormatter(filePath, io) -> { tool, command, args, cwd } | null
//
//   io.exists(path)   -> boolean
//   io.readText(path) -> string | null
//
// A returned `args` array has had the "$FILE" placeholder replaced with the
// absolute path of the file to format, so the result is ready to spawn.

import path from "node:path";

// Extensions Prettier knows how to format out of the box.
const PRETTIER_EXT = new Set([
  ".js", ".jsx", ".mjs", ".cjs",
  ".ts", ".tsx", ".mts", ".cts",
  ".json", ".jsonc", ".json5",
  ".css", ".scss", ".less",
  ".html", ".htm", ".vue", ".svelte",
  ".md", ".markdown", ".mdx",
  ".yaml", ".yml",
  ".graphql", ".gql",
]);

// Standalone Prettier config files (any one of these marks a project as using it).
const PRETTIER_CONFIGS = [
  ".prettierrc",
  ".prettierrc.json", ".prettierrc.jsonc", ".prettierrc.json5",
  ".prettierrc.yaml", ".prettierrc.yml", ".prettierrc.toml",
  ".prettierrc.js", ".prettierrc.cjs", ".prettierrc.mjs",
  "prettier.config.js", "prettier.config.cjs", "prettier.config.mjs",
];

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// Walk from `startDir` up to the filesystem root, calling visit(dir) on each.
// Returns the first truthy result, or null if the root is reached first.
function findUp(startDir, visit) {
  let dir = path.resolve(startDir);
  for (;;) {
    const hit = visit(dir);
    if (hit) return hit;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function hasPrettierDependency(pkgText) {
  const pkg = parseJson(pkgText || "");
  if (!pkg || typeof pkg !== "object") return false;
  if (pkg.prettier !== undefined) return true; // inline "prettier" config key
  for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
    const deps = pkg[field];
    if (deps && typeof deps === "object" && Object.prototype.hasOwnProperty.call(deps, "prettier")) {
      return true;
    }
  }
  return false;
}

// A project-local .autoformat.json can define or override formatters:
//   { "formatters": [ { "extensions": [".sql"], "tool": "sqlfluff",
//                       "command": "sqlfluff", "args": ["format", "$FILE"] } ] }
// Custom formatters win over the built-ins, so you can wire up anything.
function customFormatter(ext, startDir, io) {
  return findUp(startDir, (dir) => {
    const cfgPath = path.join(dir, ".autoformat.json");
    if (!io.exists(cfgPath)) return null;
    const cfg = parseJson(io.readText(cfgPath) || "");
    if (!cfg || !Array.isArray(cfg.formatters)) return null;
    for (const f of cfg.formatters) {
      if (!f || typeof f.command !== "string") continue;
      const exts = Array.isArray(f.extensions) ? f.extensions.map((e) => String(e).toLowerCase()) : [];
      if (!exts.includes(ext)) continue;
      return {
        tool: typeof f.tool === "string" ? f.tool : f.command,
        command: f.command,
        args: Array.isArray(f.args) && f.args.length ? f.args.map(String) : ["$FILE"],
        cwd: dir,
      };
    }
    return null;
  });
}

function builtinFormatter(ext, startDir, io) {
  if (PRETTIER_EXT.has(ext)) {
    return findUp(startDir, (dir) => {
      const configured =
        PRETTIER_CONFIGS.some((name) => io.exists(path.join(dir, name)));
      if (configured) return { tool: "prettier", command: "npx", args: ["--no-install", "prettier", "--write", "$FILE"], cwd: dir };
      const pkgPath = path.join(dir, "package.json");
      if (io.exists(pkgPath) && hasPrettierDependency(io.readText(pkgPath))) {
        return { tool: "prettier", command: "npx", args: ["--no-install", "prettier", "--write", "$FILE"], cwd: dir };
      }
      return null;
    });
  }

  if (ext === ".py") {
    // Ruff is preferred when configured; otherwise Black.
    const ruff = findUp(startDir, (dir) => {
      if (io.exists(path.join(dir, "ruff.toml")) || io.exists(path.join(dir, ".ruff.toml"))) {
        return { tool: "ruff", command: "ruff", args: ["format", "$FILE"], cwd: dir };
      }
      const pyproject = path.join(dir, "pyproject.toml");
      if (io.exists(pyproject) && /\[tool\.ruff\b/.test(io.readText(pyproject) || "")) {
        return { tool: "ruff", command: "ruff", args: ["format", "$FILE"], cwd: dir };
      }
      return null;
    });
    if (ruff) return ruff;
    return findUp(startDir, (dir) => {
      const pyproject = path.join(dir, "pyproject.toml");
      if (io.exists(pyproject) && /\[tool\.black\]/.test(io.readText(pyproject) || "")) {
        return { tool: "black", command: "black", args: ["--quiet", "$FILE"], cwd: dir };
      }
      return null;
    });
  }

  if (ext === ".go") {
    return findUp(startDir, (dir) =>
      io.exists(path.join(dir, "go.mod"))
        ? { tool: "gofmt", command: "gofmt", args: ["-w", "$FILE"], cwd: dir }
        : null,
    );
  }

  if (ext === ".rs") {
    return findUp(startDir, (dir) => {
      const cargo = path.join(dir, "Cargo.toml");
      if (!io.exists(cargo)) return null;
      const m = (io.readText(cargo) || "").match(/^\s*edition\s*=\s*"(\d{4})"/m);
      const args = m ? ["--edition", m[1], "$FILE"] : ["$FILE"];
      return { tool: "rustfmt", command: "rustfmt", args, cwd: dir };
    });
  }

  return null;
}

export function detectFormatter(filePath, io) {
  const abs = path.resolve(filePath);
  const ext = path.extname(abs).toLowerCase();
  const startDir = path.dirname(abs);

  const found = customFormatter(ext, startDir, io) || builtinFormatter(ext, startDir, io);
  if (!found) return null;

  return {
    tool: found.tool,
    command: found.command,
    args: found.args.map((a) => (a === "$FILE" ? abs : a.replace("$FILE", abs))),
    cwd: found.cwd,
  };
}

export { findUp, PRETTIER_EXT };
