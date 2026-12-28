import { test } from "node:test";
import assert from "node:assert/strict";
import { camera } from "./camera";
test("opening crops the sidebar, then reveals the complete window without resizing the app", () => {
  for (const [w, h] of [
    [375, 810],
    [1280, 800],
    [1920, 900],
    [844, 390],
  ]) {
    const start = camera(w, h, 256, 0);
    assert.equal(start.left + 256 * start.scale, 0);
    assert.ok(Math.abs(start.left + start.frameWidth * start.scale - w) < 0.01);
    let previous = start;
    for (let i = 1; i <= 100; i++) {
      const current = camera(w, h, 256, i / 100);
      assert.ok(current.scale < previous.scale);
      assert.ok(current.left > previous.left);
      assert.equal(current.frameWidth, start.frameWidth);
      assert.equal(current.frameHeight, start.frameHeight);
      previous = current;
    }
    assert.ok(previous.left > 0 && previous.top >= 57);
  }
});
