const test = require("node:test");
const assert = require("node:assert/strict");
const { bridge, turnEnvironment } = require("./workspace-agent.cjs");

test("local clock, time zone and OS without screen or identity", () => {
  const now = new Date(2026, 0, 4, 9, 3);
  for (const [platform, name] of Object.entries({
    linux: "Linux kernel", darwin: "macOS (Darwin kernel)", win32: "Windows 11",
  })) {
    assert.deepEqual(turnEnvironment(now, platform, {version: () => "Windows 11", release: () => "1.2", machine: () => "arm64"}), {
      currentTime: "2026-01-04 09:03",
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      timezoneOffsetMinutes: -now.getTimezoneOffset(),
      deviceSummary: name + " 1.2 arm64",
    });
  }
});

test("workspace follows active tab without copying URL", async () => {
  let activeTab = { tabId: "1", title: "A".repeat(130), kind: "browser", url: "https://example.org/" };
  const host = bridge(() => ({ agent: { snapshot: () => ({ activeTab, tabs: [] }) } }));
  const read = () => host({ method: "agent.readTurnContext", payload: {} });
  const ctx = await read();
  assert.equal(ctx.personaSignalsAllowed, false);
  assert.deepEqual(ctx.workspace.activeTab, { tabId: "1", kind: "browser", title: "A".repeat(100) });
  activeTab = null;
  assert.equal((await read()).workspace.activeTab, null);
});
