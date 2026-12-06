import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { detectFormatter, findUp } from "../lib/detect.js";

// Build an io backed by an in-memory map of absolute path -> contents.
// A path present with value null exists but has no readable text.
function fakeIo(files) {
  const map = new Map(Object.entries(files));
  return {
    exists: (p) => map.has(p),
    readText: (p) => (map.has(p) ? map.get(p) : null),
  };
}

test("prettier: detected from a .prettierrc for a .ts file", () => {
  const io = fakeIo({ "/proj/.prettierrc": "{}" });
  const r = detectFormatter("/proj/src/a.ts", io);
  assert.equal(r.tool, "prettier");
  assert.equal(r.command, "npx");
  assert.deepEqual(r.args, ["--no-install", "prettier", "--write", "/proj/src/a.ts"]);
  assert.equal(r.cwd, "/proj");
});

test("prettier: detected from a 'prettier' key in package.json", () => {
  const io = fakeIo({ "/proj/package.json": JSON.stringify({ prettier: { semi: false } }) });
  const r = detectFormatter("/proj/a.css", io);
  assert.equal(r.tool, "prettier");
});

test("prettier: detected from devDependencies", () => {
  const io = fakeIo({ "/proj/package.json": JSON.stringify({ devDependencies: { prettier: "^3" } }) });
  const r = detectFormatter("/proj/a.md", io);
  assert.equal(r.tool, "prettier");
});

test("prettier: a package.json without prettier is not enough", () => {
  const io = fakeIo({ "/proj/package.json": JSON.stringify({ dependencies: { react: "^18" } }) });
  assert.equal(detectFormatter("/proj/a.js", io), null);
});

test("prettier: config found two directories up", () => {
  const io = fakeIo({ "/proj/.prettierrc.json": "{}" });
  const r = detectFormatter("/proj/src/deep/a.jsx", io);
  assert.equal(r.tool, "prettier");
  assert.equal(r.cwd, "/proj");
});

test("non-prettier extension returns null even with a prettier config", () => {
  const io = fakeIo({ "/proj/.prettierrc": "{}" });
  assert.equal(detectFormatter("/proj/main.go", io), null);
});

test("python: ruff via [tool.ruff] in pyproject.toml", () => {
  const io = fakeIo({ "/p/pyproject.toml": "[tool.ruff]\nline-length = 100\n" });
  const r = detectFormatter("/p/m.py", io);
  assert.equal(r.tool, "ruff");
  assert.deepEqual(r.args, ["format", "/p/m.py"]);
});

test("python: ruff via ruff.toml", () => {
  const io = fakeIo({ "/p/ruff.toml": "line-length = 88\n" });
  assert.equal(detectFormatter("/p/m.py", io).tool, "ruff");
});

test("python: black via [tool.black]", () => {
  const io = fakeIo({ "/p/pyproject.toml": "[tool.black]\nline-length = 88\n" });
  const r = detectFormatter("/p/m.py", io);
  assert.equal(r.tool, "black");
  assert.deepEqual(r.args, ["--quiet", "/p/m.py"]);
});

test("python: ruff wins when both ruff and black are configured", () => {
  const io = fakeIo({ "/p/pyproject.toml": "[tool.black]\n\n[tool.ruff.format]\n" });
  assert.equal(detectFormatter("/p/m.py", io).tool, "ruff");
});

test("python: no config returns null", () => {
  const io = fakeIo({ "/p/pyproject.toml": "[build-system]\n" });
  assert.equal(detectFormatter("/p/m.py", io), null);
});

test("go: gofmt via go.mod", () => {
  const io = fakeIo({ "/g/go.mod": "module x\n" });
  const r = detectFormatter("/g/cmd/main.go", io);
  assert.equal(r.tool, "gofmt");
  assert.deepEqual(r.args, ["-w", "/g/cmd/main.go"]);
  assert.equal(r.cwd, "/g");
});

test("rust: rustfmt with edition read from Cargo.toml", () => {
  const io = fakeIo({ "/r/Cargo.toml": '[package]\nname = "x"\nedition = "2021"\n' });
  const r = detectFormatter("/r/src/lib.rs", io);
  assert.equal(r.tool, "rustfmt");
  assert.deepEqual(r.args, ["--edition", "2021", "/r/src/lib.rs"]);
});

test("rust: no edition key omits the flag", () => {
  const io = fakeIo({ "/r/Cargo.toml": '[package]\nname = "x"\n' });
  assert.deepEqual(detectFormatter("/r/src/lib.rs", io).args, ["/r/src/lib.rs"]);
});

test("custom: .autoformat.json overrides and substitutes $FILE", () => {
  const io = fakeIo({
    "/c/.autoformat.json": JSON.stringify({
      formatters: [{ extensions: [".sql"], tool: "sqlfluff", command: "sqlfluff", args: ["format", "$FILE"] }],
    }),
  });
  const r = detectFormatter("/c/db/q.sql", io);
  assert.equal(r.tool, "sqlfluff");
  assert.equal(r.command, "sqlfluff");
  assert.deepEqual(r.args, ["format", "/c/db/q.sql"]);
  assert.equal(r.cwd, "/c");
});

test("custom: a config entry beats the built-in for the same extension", () => {
  const io = fakeIo({
    "/c/.prettierrc": "{}",
    "/c/.autoformat.json": JSON.stringify({
      formatters: [{ extensions: [".ts"], command: "my-fmt", args: ["$FILE"] }],
    }),
  });
  const r = detectFormatter("/c/a.ts", io);
  assert.equal(r.command, "my-fmt");
  assert.equal(r.tool, "my-fmt"); // tool defaults to command name
});

test("custom: default args are just the file when args omitted", () => {
  const io = fakeIo({
    "/c/.autoformat.json": JSON.stringify({ formatters: [{ extensions: [".txt"], command: "tidy" }] }),
  });
  assert.deepEqual(detectFormatter("/c/a.txt", io).args, ["/c/a.txt"]);
});

test("unknown extension returns null", () => {
  const io = fakeIo({ "/p/package.json": JSON.stringify({ devDependencies: { prettier: "^3" } }) });
  assert.equal(detectFormatter("/p/image.png", io), null);
});

test("findUp stops at the root and returns null", () => {
  let calls = 0;
  const r = findUp("/a/b/c", () => {
    calls++;
    return null;
  });
  assert.equal(r, null);
  assert.equal(calls >= 3, true); // visited c, b, a (at least)
});
