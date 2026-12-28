const test = require("node:test"),
  assert = require("node:assert/strict"),
  path = require("node:path");
const { locate, external, browse } = require("./destinations.cjs");
test("local targets resolve relative to the conversation and preserve project keys", async () => {
  for (const name of [
    "src/citation.tsx:23:4",
    "src/citation.tsx#L23",
    path.resolve("src/citation.tsx"),
  ]) {
    const result = await locate(name, __dirname);
    assert.equal(result.key, "src/citation.tsx");
    assert.equal(result.folder, path.resolve("src"));
  }
  const parent = await locate("../AGENTS.md", __dirname);
  assert.equal(parent.root, path.resolve(".."));
  assert.equal(parent.key, "AGENTS.md");
});
test("bare file names use unique explicit in-project directories only", async () => {
  const src = path.resolve("src");
  const result = await locate("citation.tsx#L23-L25", __dirname, [src]);
  assert.equal(result.key, "src/citation.tsx");
  const canonical = await locate("citation.tsx", path.toNamespacedPath(__dirname), [src]);
  assert.equal(canonical.key, "src/citation.tsx");
  await assert.rejects(locate("Cargo.toml", __dirname, [path.resolve("..")]));
  if (process.platform === "win32")
    assert.equal((await locate("/"+src.replaceAll("\\","/"), __dirname)).folder,src);
});
test("no remote paths, arbitrary executable selection or launchable links", async () => {
  for (const raw of [
    "//remote/x",
    "\\\\remote\\x",
    "https://example.org/",
    "file:///etc",
    "bad\0name",
  ])
    await assert.rejects(locate(raw, __dirname));
  await assert.rejects(browse("https://example.org/", "unknown-browser"));
  for (const name of ["bad.exe", "bad.lnk", "bad.desktop", "bad.url"])
    assert.equal(await external(name, name, {}), false);
});
