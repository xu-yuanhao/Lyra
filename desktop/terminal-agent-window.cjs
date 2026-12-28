const assert = require("node:assert/strict");
const mod = require("./workspace-agent.cjs"),
  bridge = mod.bridge;
let host;
let manager;
const terminals = require("./agent-terminals.cjs"),
  create = terminals.create,
  notifications = [];
terminals.create = (call, panes, ...rest) =>
  (manager = create(
    async (method, p) => {
      const result = await call(method, p);
      if (method === "agent.action.poke") notifications.push({ p, result });
      return result;
    },
    panes,
    ...rest,
  ));
mod.bridge = (...args) => (host = bridge(...args));
require.cache[require.resolve("./window-test.cjs")] = {
  exports: async ({ app, call, home, chat, getSettings }) => {
    try {
      const owner = (await call("agent.session.create", { workingDir: home }))
        .id;
      const run = (action, p = {}, sessionId = owner) =>
        host({
          method: "terminal." + action,
          payload: { ...p, runtimeCancellation: { sessionId } },
        });
      const opened = await run("write", {
        data: "",
        createNew: true,
        title: "Workbench test",
        sessionId: "",
        splitDirection: "horizontal",
        splitFromSessionId: "",
        cwd: home,
      });
      assert.equal(opened.target?.type, "ui", JSON.stringify(opened));
      const base = opened.sessionId;
      assert.equal(
        (await run("read", { sessionId: base, cursor: 0 })).sessionId,
        base,
      );
      const info = await run("list");
      assert.equal(
        info.terminals.find((t) => t.sessionId === base)?.title,
        "Workbench test",
      );
      assert.equal(
        (await run("write", { sessionId: base, data: "bad" }, "another"))
          .status,
        "blocked",
      );
      for (const splitDirection of ["horizontal", "vertical"]) {
        const child = await run("write", {
          data: "echo split-probe",
          appendNewline: true,
          splitFromSessionId: base,
          splitDirection,
          shellProfile: info.profiles[0],
        });
        assert.equal(child.target?.type, "ui", JSON.stringify(child));
        assert.notEqual(child.sessionId, base);
        assert.equal(
          (
            await run("write", {
              sessionId: child.sessionId,
              close: true,
              data: "",
            })
          ).output,
          "Closed",
        );
      }
      console.log(
        "visible creation, named group, ownership and both split axes passed",
      );
      await run("write", { sessionId: base, close: true, data: "" });
      await new Promise((resolve) => setTimeout(resolve, 350));
      const first = await run("write", {
        data: "node -e \"process.stdin.once('data',d=>{console.log(1234+Number(d));process.exit()})\"",
        appendNewline: true,
      });
      assert.ok(first.sessionId, JSON.stringify(first));
      const sessionId = first.sessionId;
      assert.equal((await run("list")).terminals.length, 1);
      assert.equal(
        (await run("read", { sessionId }, "another")).status,
        "blocked",
      );
      assert.equal(
        (await run("write", { sessionId: "", data: "bad" })).status,
        "blocked",
      );
      await new Promise((resolve) => setTimeout(resolve, 1000));
      let answer = await run("write", {
        sessionId,
        title: "null",
        data: "123",
        appendNewline: true,
      });
      let output = answer.output;
      for (let i = 0; i < 6 && !output.includes("1357"); i++) {
        answer = await run("read", {
          sessionId,
          cursor: answer.cursor,
          waitMs: 500,
        });
        output += answer.output;
      }
      assert.match(output, /1357/);
      console.log("interactive input, isolation and incremental output passed");
      await run("write", {
        sessionId,
        data: 'node -e "setInterval(()=>{},1000)"',
        appendNewline: true,
      });
      const pause = () => new Promise((resolve) => setTimeout(resolve, 200));
      for (let i = 0; i < 5; i++) await pause();
      await run("write", { sessionId, data: "\x03" });
      await pause();
      let probe = await run("write", {
        sessionId,
        data: 'node -p "5000+678"',
        appendNewline: true,
      });
      let proof = probe.output;
      for (let i = 0; i < 10 && !proof.includes("5678"); i++) {
        probe = await run("read", {
          sessionId,
          cursor: probe.cursor,
          waitMs: 400,
        });
        proof += probe.output;
      }
      assert.match(proof, /5678/);
      console.log("interrupt and shell reuse passed");
      const other = await run("write", {
        data: 'node -e "setTimeout(()=>console.log(2345+321),750)"',
        backgroundCommand: true,
      });
      assert.ok(other.sessionId, JSON.stringify(other));
      let end = other,
        text = end.output;
      for (let i = 0; i < 10 && end.running; i++) {
        end = await run("read", {
          sessionId: other.sessionId,
          cursor: end.cursor,
          waitMs: 500,
        });
        text += end.output;
      }
      assert.match(text, /2666/);
      assert.equal(end.running, false);
      assert.equal(end.exitCode, 0);
      for (const id of [sessionId, other.sessionId])
        assert.equal(
          (await run("write", { sessionId: id, close: true, data: "" })).output,
          "Closed",
        );
      assert.equal((await run("list")).terminals.length, 0);
      console.log("background completion, exit code and cleanup passed");
      for (let i = 0; i < 10 && !notifications.length; i++) await pause();
      assert.equal(notifications.length, 1);
      assert.equal(notifications[0].p.sessionId, owner);
      assert.ok(notifications[0].result.sent || notifications[0].result.queued);
      console.log("completion notification passed");
      await chat.webContents.executeJavaScript("window.chat.terminal()");
      let ui;
      for (let i = 0; i < 30 && !ui; i++) {
        await pause();
        ui = (await run("list")).terminals.find((t) => t.type === "ui");
      }
      assert.ok(ui);
      assert.equal(
        (await run("read", { sessionId: ui.sessionId })).sessionId,
        ui.sessionId,
      );
      assert.equal(
        (await run("write", { sessionId: ui.sessionId, data: "blocked" }))
          .status,
        "blocked",
      );
      console.log("workbench pane read and write protection passed");
      const workspace = getSettings().webContents;
      const stale = await workspace.executeJavaScript(`(async () => {
        const command = window.settings.command;
        const tab = (await command("state")).tabs.find(t => t.kind === "terminal");
        const group = tab.groups.find(g => g.id === tab.selected);
        const profiles = await command("shell-profiles", group.id);
        await command("new-terminal",group.id,profiles[0].id);
        const stale = await command("write",group.layout,"echo stale-input");
        await command("select-group",group.id);
        await command("write",group.layout,"echo current-input\\r");
        return stale;
      })()`);
      assert.equal(stale,"inactive");
      console.log("Queued input rejected on inactive group and resumed after selection");
      const pending = await host({
        method: "terminal.write",
        payload: {
          runtimeCancellation: { sessionId: owner, turnId: "stop-test" },
          data: "echo pending",
        },
      });
      assert.ok(pending.sessionId);
      manager.cancel(owner, "stop-test");
      for (
        let i = 0;
        i < 20 &&
        (await run("list")).terminals.some(
          (t) => t.sessionId === pending.sessionId,
        );
        i++
      )
        await pause();
      assert.ok(
        !(await run("list")).terminals.some(
          (t) => t.sessionId === pending.sessionId,
        ),
      );
      console.log("turn cancellation passed");
      getSettings()?.destroy();
      app.quit();
    } catch (e) {
      console.error(e);
      getSettings()?.destroy();
      app.exit(1);
    }
  },
};
process.argv.push("--self-test");
require("./main.cjs");
