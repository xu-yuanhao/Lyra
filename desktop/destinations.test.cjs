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
