import test from "node:test";
import assert from "node:assert/strict";
import { preferredLanguage } from "./language";
test("system language prefers supported tags in quality order", () => {
  for (const [value, expected] of [
    ["zh-TW,en-US;q=0.5", "zh"],
    ["en-US,zh;q=0.8", "en"],
    ["ja,en;q=0.2,zh-Hans;q=0.8", "zh"],
    ["zh;q=0", "en"],
    [null, "en"],
  ])
    assert.equal(preferredLanguage(value), expected);
});
