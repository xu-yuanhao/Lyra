const { app, safeStorage } = require("electron"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const wait = require("node:timers/promises").setTimeout;
const runtime = require("./runtime.cjs"),
  connect = runtime.connect;
let open,
  trace = [],
  done = false;
runtime.connect = async (home, event, host, ...rest) => {
  const real = path.join(app.getPath("appData"), "LyraNext");
  const { config } = JSON.parse(
    await fs.readFile(path.join(real, "runtime/state.json"), "utf8"),
  );
  const id = config.defaultProvider,
    provider = config.providers[id];
  assert.ok(provider.apiKeyRef?.desktopId);
  const requested = process.env.LYRA_TEST_MODEL || config.defaultModel;
  assert.ok(provider.models.some(m => m.id === requested && m.enabled !== false));
  provider.defaultModel = requested;
  console.log("Configured provider model", process.env.LYRA_TEST_MODEL || config.defaultModel);
  await fs.mkdir(path.join(home, "runtime"), { recursive: true });
  await fs.writeFile(
    path.join(home, "runtime/state.json"),
    JSON.stringify({
      config: {
        defaultModel: process.env.LYRA_TEST_MODEL || config.defaultModel,
        defaultProvider: id,
        providers: { [id]: provider },
        proactiveEnabled: false,
      },
    }),
  );
  const vault = require("./providers.cjs").providers(real, safeStorage);
  open = host;
  const restricted = async (req) => {
    console.log("host", req.method, req.payload?.reason || "");
    if (
      req.method === "sensitiveValues.resolveForAgentUse" &&
      req.payload.ref?.desktopId === provider.apiKeyRef.desktopId
    )
      return vault.host(req).catch((e) => {
        console.log("storage failure", e.code || e.name);
        throw e;
      });
    if (
      req.method.startsWith("lyraLumen.") &&
      !["navigate", "map", "read", "act", "press", "type", "wait", "scroll", "see", "vact", "reload", "resolveControlHandoff"].includes(
        req.method.slice(10),
      )
    )
      throw Error("Out of test scope");
    if (req.method.startsWith("lyraComputer."))
      throw Error("Out of test scope");
    const r = await host(req);
    if (req.method === "lyraLumen.navigate") {
      const win = require("electron").BrowserWindow.getAllWindows().find(w=>w.contentView.children.length);
      if (win && !win.isVisible()) win.showInactive();
    }
    if (req.method.startsWith("lyraLumen.")) {
      trace.push(req.method);
      console.log(
        req.method,
        req.payload.interaction || "",
        !!req.payload.ax,
        r?.kind || r?.status || r?.ok,
        r?.controls?.length,
        req.payload.frameId,
        req.payload.tabId,
        r?.message?.slice(0, 95),
      );
    }
    return r;
  };
  restricted.paths = host.paths;
  return connect(
    home,
    (e, n) => {
      if(e.kind === "turnState" || e.kind === "providerRetry") console.log("state", Date.now(),e.kind,e.state,e.reason);
      if (e.kind === "turnFinished") {
        done = true;
        console.log("turnFinished", e.status);
      }
      event(e, n);
    },
    restricted,
    ...rest,
  );
};
require.cache[require.resolve("./window-test.cjs")] = {
  exports: async ({ call, home, getSettings }) => {
    const timer = setTimeout(() => app.exit(1), 900000);
    try {
      const text = process.env.LYRA_TEST_PROMPT;
      assert.ok(text);
      console.log("profile",home,"start",Date.now(),"model",process.env.LYRA_TEST_MODEL);
      const session = await call("agent.session.create", { workingDir: home });
      const sessionId = session.id;
      const {turnId} = await call("agent.turn.send", { sessionId, text });
      const deadline = Date.now() + 870000;
      let stopping = false;
      const handled = new Set();
      while (!done) {
        await wait(1200);
        if (!done && !stopping && Date.now() > deadline) {
          stopping = true;
          console.log("Test timeout, cancelling turn", turnId);
          await call("agent.turn.cancel",{sessionId,turnId});
        }
        const { gates } = await call("agent.userGate.list", { sessionId });
        for(const g of gates) {
          if(handled.has(g.id)) continue;
          handled.add(g.id);
          console.log("gate", g.kind, g.payload?.i18nKey || "");
          if (g.kind === "clarification") {
            const answer = g.payload.i18nKey === "browserHandoff" ? "Cancel" : "暂不补充信息，按通用情况继续，注明假设和无法核实的部分。";
            await call("agent.clarification.respond",{sessionId,clarificationId:g.id,answer});
          } else if(g.kind==="permission") {
            await call("agent.userGate.resolve",{sessionId,kind:g.kind,gateId:g.id,allowed:false});
          } else throw Error("Unexpected user gate");
        }
      }
      await wait(1500);
      const snapshot = await call("agent.session.read", { sessionId });
      const pages = await open({method:"workbench.listTabs",payload:{}});
      console.log("retained", JSON.stringify(pages.tabs.map(t=>[t.tabId,t.title,t.loading])));
      const { DatabaseSync } = require("node:sqlite");
      const db = new DatabaseSync(path.join(home, "runtime", "sessions", sessionId, "session.sqlite"), {readOnly:true});
      try {
        const {runtime_turns_json: data} = db.prepare("SELECT runtime_turns_json FROM session_bundle").get();
        const calls = JSON.parse(data).at(-1).providerMetadata.providerAttempts;
        const models = [...new Set(calls.map(c=>c.model))];
        console.log("Actual model IDs",models);
        assert.deepEqual(models,[process.env.LYRA_TEST_MODEL],"Unexpected provider selection");
      } finally { db.close(); }
      console.log("end",Date.now(),snapshot.turnStatus);
      app.quit();
    } catch (e) {
      console.error(e.message.slice(0, 180));
      app.exit(1);
    } finally {
      clearTimeout(timer);

    }
  },
};
// Keep Electron's registered encryption context. Runtime, tabs and sessions remain isolated.
const setPath = app.setPath.bind(app);
app.setPath = (key, val) =>
  setPath(
    key,
    key === "userData" ? path.join(app.getPath("appData"), "LyraNext") : val,
  );
app.whenReady().then(() => {
  const s = require("electron").session;
  const from = s.fromPartition.bind(s),
    temp = "lyra-test-" + crypto.randomUUID();
  s.fromPartition = (key, ...args) =>
    from(key === "persist:lyra-browsing" ? temp : key, ...args);
});
process.argv.push("--self-test");
require("./main.cjs");
