// Integration fixture: a local deterministic model, real Lyra turn, gates,
// accessibility service, Notepad and disk. The fixture never writes the message.
const fs = require("node:fs/promises"),
  http = require("node:http"),
  path = require("node:path"),
  os = require("node:os");
const { setTimeout: delay } = require("node:timers/promises"),
  assert = require("node:assert/strict");
const file = path.resolve(".test-output", "Lyra-Notepad-Check.txt");
const text = "Lyra Agent: Notepad input and save verified.";
const base = path.basename(file);
async function main() {
  assert.equal(process.platform, "win32");
  assert.equal(
    (await fs.stat(file)).size,
    0,
    "Open a new empty test file in Notepad first",
  );
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "Lyra-notepad-"));
  const conf = require("./providers.cjs").providers(home);
  const native = require("./workspace-agent.cjs").bridge(
    () => null,
    () => {
      throw Error();
    },
    conf.host,
  );
  let windowRef,
    editor,
    round = 0,
    done = false,
    failure;
  const actions = [];
  async function host(m) {
    if (!m.method.startsWith("lyraComputer.")) return native(m);
    const method = m.method.slice(13);
    if (method === "act") {
      const current = await native({
        method: "lyraComputer.observe",
        payload: {},
      });
      assert.equal(current.focusedWindow?.windowRef, windowRef);
      assert.ok(current.focusedWindow.title.includes(base));
      assert.equal(m.payload.osRef, editor);
      assert.ok(
        editor &&
          ((m.payload.action === "setText" && m.payload.text === text) ||
            (m.payload.action === "pressKey" && m.payload.key === "ctrl+s")),
      );
    }
    if (method === "focus")
      assert.ok(windowRef && m.payload.windowRef === windowRef);
    const r = await native(m);
    actions.push(method);
    console.log(method, m.payload?.action || "", r.ok, r.error?.kind || "");
    if (!r.ok) failure = Error(method + " " + r.error?.kind);
    if (method === "listApps") {
      const windows = r.apps
        .flatMap((a) => a.windows || [])
        .filter((w) => w.title.includes(base));
      if (windows.length !== 1) failure = Error("Ambiguous fixture");
      else windowRef = windows[0].windowRef;
      return { ok: true, windowRef };
    }
    if (method === "observe" && r.focusedWindow?.windowRef !== windowRef)
      failure = Error("Focus changed");
    if (method === "map") {
      const nodes = r.nodes.filter(
        (n) => /textbox|edit|document|textarea/i.test(n.role) && !n.secure,
      );
      console.log(
        "editor candidates",
        nodes
          .map((n) => [n.role, n.osRef, n.state?.focused, n.actions])
          .slice(0, 5),
      );
      editor = (
        nodes.find((n) => n.state?.focused) ||
        nodes.find((n) => n.role === "document") ||
        (nodes.length === 1 ? nodes[0] : null)
      )?.osRef;
      if (!editor) failure = Error("No editor");
      return { ok: true, editor };
    }
    return r;
  }
  host.paths = native.paths;
  host.stopComputer = native.stopComputer;
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    if (req.url.endsWith("/models")) {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ data: [{ id: "isolated-test" }] }));
    }
    const prompt = JSON.parse(body);
    if (!prompt.stream) {
      res.setHeader("Content-Type", "application/json");
      return res.end(
        JSON.stringify({
          choices: [
            {
              message: { role: "assistant", content: "OK" },
              finish_reason: "stop",
            },
          ],
        }),
      );
    }
    const [name, args] = failure
      ? []
      : [
          [
            "ToolSearch",
            {
              query:
                "select:computer_list_apps,computer_focus,computer_observe,computer_map,computer_act",
            },
          ],
          ["computer_list_apps", { maxApps: 100 }],
          ["computer_focus", { windowRef, mode: "shared" }],
          ["computer_observe", {}],
          ["computer_map", { maxNodes: 400, strategy: "document" }],
          ["computer_act", { osRef: editor, action: "setText", text }],
          [
            "computer_act",
            { osRef: editor, action: "pressKey", key: "ctrl+s" },
          ],
        ][round++] || [];
    if (!name) done = true;
    const delta = { role: "assistant", content: name ? "checking" : "done" };
    if (name)
      delta.tool_calls = [
        {
          index: 0,
          id: "probe" + round,
          type: "function",
          function: { name, arguments: JSON.stringify(args) },
        },
      ];
    res.setHeader("Content-Type", "text/event-stream");
    for (const [d, finish_reason] of [
      [delta, null],
      [{}, name ? "tool_calls" : "stop"],
    ])
      res.write(
        "data: " +
          JSON.stringify({
            id: "local",
            object: "chat.completion.chunk",
            model: "isolated-test",
            choices: [{ index: 0, delta: d, finish_reason }],
          }) +
          "\n\n",
      );
    res.end("data: [DONE]\n\n");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const rt = await require("./runtime.cjs").connect(home, () => {}, host);
  try {
    await conf.save(
      rt.call,
      {
        id: "local_openai_compatible",
        create: true,
        url: "http://127.0.0.1:" + server.address().port + "/v1",
        model: "isolated-test",
        secret: "",
      },
      new AbortController().signal,
    );
    const { id: sessionId } = await rt.call("agent.session.create", {
      workingDir: home,
    });
    await rt.call("agent.turn.send", {
      sessionId,
      text:
        "Use only computer tools in Notepad to enter " +
        text +
        " and save " +
        base,
    });
    for (let i = 0; i < 300 && !done && !failure; i++) {
      await delay(150);
      const { gates } = await rt.call("agent.userGate.list", { sessionId });
      for (const g of gates)
        if (g.kind === "permission")
          await rt.call("agent.userGate.resolve", {
            sessionId,
            kind: g.kind,
            gateId: g.id,
            allowed: true,
          });
    }
    if (failure) throw failure;
    assert.deepEqual(actions, [
      "listApps",
      "focus",
      "observe",
      "map",
      "act",
      "act",
    ]);
    await delay(1000);
    assert.equal((await fs.readFile(file, "utf8")).trim(), text);
    console.log("Verified", file);
  } finally {
    rt.close();
    native.stopComputer();
    server.closeAllConnections();
    server.close();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
