// Only exercise a dedicated local window. Never dispatch an action by title alone.
const { app, BrowserWindow } = require("electron");
const assert = require("node:assert/strict");
const { setTimeout: delay } = require("node:timers/promises");
const { create, paths, focusedSource } = require("./computer-host.cjs");
app.commandLine.appendSwitch("force-renderer-accessibility");
app
  .whenReady()
  .then(async () => {
    const fs = require("node:fs/promises"),
      path = require("node:path");
    const home = await fs.mkdtemp(
      path.join(require("node:os").tmpdir(), "LyraVaultFixture-"),
    );
    let approve = false;
    const vault = require("./protected-values.cjs").create(
      home,
      require("electron").safeStorage,
      async () => approve,
    );
    const host = create(vault);
    const invoke = (method, payload = {}) =>
      host.handle({ method: "lyraComputer." + method, payload });
    const title = "LyraProbe" + require("node:crypto").randomUUID();
    const w = new BrowserWindow({
      width: 440,
      height: 250,
      show: false,
      webPreferences: { sandbox: true },
    });
    try {
      assert.equal(paths.length, 9);
      assert.equal(
        focusedSource([{ id: "window:42:0" }], { windowRef: "winwin:0x2a" }).id,
        "window:42:0",
      );
      assert.equal(
        focusedSource([{ name: "A" }, { name: "A" }], { title: "A" }),
        undefined,
      );
      await w.loadURL(
        "data:text/html," +
          encodeURIComponent(
            "<title>" +
              title +
              "</title><button autofocus onclick=\"this.textContent='Verified'\">" +
              title +
              "</button><input type=password aria-label=protected-test>",
          ),
      );
      w.show();
      w.focus();
      await delay(650);
      assert.equal(
        (await invoke("act", { osRef: "lyb::1", action: "press" })).error.kind,
        "wrongToolFamily",
      );
      assert.equal(
        (
          await invoke("focus", {
            mode: "background-semantic",
            pid: process.pid,
          })
        ).error.kind,
        "foregroundStealBlocked",
      );
      assert.equal((await invoke("act", { credentialFill: true })).ok, false);
      const apps = await invoke("listApps", { maxApps: 100 });
      assert.ok(apps.ok);
      const target = apps.apps
        .flatMap((a) => a.windows ?? [])
        .find((item) => item.title.includes(title));
      assert.ok(target?.windowRef, "Fixture must appear in native enumeration");
      w.focus();
      await delay(200);
      const result = await invoke("focus", {
        windowRef: target.windowRef,
        mode: "shared",
      });
      if (!result.ok && result.error?.kind === "focusFailed") {
        const observed = await invoke("observe");
        assert.notEqual(observed.focusedWindow?.windowRef, target.windowRef);
        console.warn(
          "OS refused foreground transfer. Verified refusal; skipping foreground-only steps.",
        );
        return;
      }
      assert.ok(result.ok, result.error?.kind);
      const observation = await invoke("observe");
      assert.ok(observation.focusedWindow?.title.includes(title));
      const snap = await invoke("map", { maxNodes: 400 });
      assert.ok(snap.snapshotId);
      const found = await invoke("find", {
        nameIncludes: title,
        maxResults: 50,
      });
      const node = found.nodes?.find(
        (n) => n.name === title && n.role.toLowerCase().includes("button"),
      );
      assert.ok(node, "Probe button missing");
      assert.ok((await invoke("explain", { osRef: node.osRef })).ok);
      const shot = await invoke("see", { scope: "focused-window" });
      assert.ok(shot.screenshot?.data.length, "Focused capture missing");
      assert.ok(
        w.isFocused() &&
          (await invoke("observe")).focusedWindow?.title.includes(title),
      );
      const action = await invoke("act", {
        osRef: node.osRef,
        action: "press",
      });
      assert.ok(action.ok, action.error?.kind);
      await delay(300);
      assert.equal(
        await w.webContents.executeJavaScript(
          "document.querySelector('button').textContent",
        ),
        "Verified",
      );
      const diff = await invoke("diff", {
        baselineSnapshotId: snap.snapshotId,
      });
      assert.ok(diff.ok, diff.error?.kind);
      const secret = require("node:crypto").randomUUID();
      const list = await vault.manage({
        action: "save",
        value: secret,
        label: "Test only",
      });
      assert.ok(!JSON.stringify(list).includes(secret));
      const id = list[0].id;
      assert.ok(
        !(
          await fs.readFile(
            path.join(home, "protected-values", id + ".json"),
            "utf8",
          )
        ).includes(secret),
      );
      const field = (
        await invoke("map", { strategy: "document", maxNodes: 400 })
      ).nodes.find((n) => n.secure);
      assert.ok(field, "Missing secure field");
      const request = {
        action: "setText",
        sensitiveValueRef: { id },
        osRef: field.osRef,
      };
      assert.equal((await invoke("act", request)).ok, false);
      approve = true;
      assert.equal(
        (await invoke("act", { ...request, osRef: node.osRef })).ok,
        false,
      );
      const filled = await invoke("act", request);
      assert.deepEqual(filled, { ok: true, credentialFill: true });
      assert.ok(
        await w.webContents.executeJavaScript(
          "document.querySelector('input').value===" + JSON.stringify(secret),
        ),
      );
      assert.ok(
        !JSON.stringify(await invoke("map", { strategy: "document" })).includes(
          secret,
        ),
      );
      await vault.manage({ action: "delete", id });
      assert.equal((await invoke("act", request)).ok, false);
      console.log("Native computer loop and encrypted credential fill passed");
    } finally {
      host.stop();
      w.destroy();
      await fs.rm(home, { recursive: true, force: true });
    }
  })
  .then(
    () => app.exit(0),
    (e) => {
      console.error(e);
      app.exit(1);
    },
  );
