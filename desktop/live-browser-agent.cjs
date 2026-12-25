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
  console.log("Configured provider model", config.defaultModel);
  await fs.mkdir(path.join(home, "runtime"), { recursive: true });
  await fs.writeFile(
    path.join(home, "runtime/state.json"),
    JSON.stringify({
      config: {
        defaultModel: config.defaultModel,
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
      !["map", "read", "act", "press", "resolveControlHandoff"].includes(
        req.method.slice(10),
      )
    )
      throw Error("Out of test scope");
    if (req.method.startsWith("lyraComputer."))
      throw Error("Out of test scope");
    const r = await host(req);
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
    const server = require("node:http").createServer((req, res) => {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(
        '<title>AX check</title><input type=password placeholder="Human only">',
      );
    });
    const timer = setTimeout(() => app.exit(1), 200000);
    try {
      await new Promise((r) => server.listen(0, "127.0.0.1", r));
      const url = "http://127.0.0.1:" + server.address().port + "/";
      await open({ method: "lyraLumen.navigate", payload: { url } });
      const win = getSettings();
      win.show();
      win.focus();
      await wait(900);
      const web = win.contentView.children[0].webContents;
      const session = await call("agent.session.create", { workingDir: home });
      const sessionId = session.id;
      const token = crypto.randomUUID().slice(0, 8);
      const challenge = process.argv.includes("--deep");
      const text =
        "仅用内置浏览器工具操作当前 AX check 测试页。当前页面已打开。第一步只调用 browser_map({})，不要指定 tabId 或 frameId，其他可选参数均留空。若人工接管，交还控制权后必须重新调用 browser_map。" +
        (challenge
          ? "交还之后才会出现 Verify。用 browser_map(ax=true,query='Verify') 找到 Verify，使用 browser_act focus 聚焦，再 browser_press Enter 激活，读取页面。"
          : "") +
        "最后只返回网页上的校验码。禁止使用终端、文件、脚本、导航、其他工具或网站，禁止输入任何密码。";
      await call("agent.turn.send", { sessionId, text });
      let returned = false;
      for (let i = 0; i < 480 && !done; i++) {
        await wait(300);
        const { gates } = await call("agent.userGate.list", { sessionId });
        for (const g of gates) {
          if (g.kind === "permission") {
            const ok =
              challenge &&
              /browser|lyra_lumen/i.test(JSON.stringify(g.payload)) &&
              !/shell|file_write|terminal/i.test(JSON.stringify(g.payload));
            await call("agent.userGate.resolve", {
              sessionId,
              kind: g.kind,
              gateId: g.id,
              allowed: ok,
            });
            continue;
          }
          if (
            g.kind !== "clarification" ||
            g.payload.i18nKey !== "browserHandoff" ||
            returned
          )
            continue;
          console.log("Gate opened", g.kind);
          const start = Date.now();
          await wait(challenge ? 65000 : 25000);
          assert.ok(
            (await call("agent.userGate.list", { sessionId })).gates.some(
              (x) => x.id === g.id,
            ),
          );
          assert.equal(web.getURL(), url);
          await web.executeJavaScript(
            challenge
              ? `document.body.innerHTML='<div id="root"></div>';const b=document.createElement("button");b.setAttribute('aria-label','Verify');b.textContent='GO';b.onclick=()=>document.body.textContent='校验码 ${token}';document.getElementById("root").attachShadow({mode:"closed"}).append(b);void 0`
              : `document.body.textContent="校验码 ${token}";void 0`,
          );
          await win.webContents.executeJavaScript(
            `(async()=>{const state=await window.settings.command("state");await window.settings.command("manual-end",state.active,${JSON.stringify(url)})})()`,
          );
          console.log("Released after", Date.now() - start);
          returned = true;
        }
      }
      const s = await call("agent.session.read", { sessionId });
      console.log(
        "result",
        s.turnStatus,
        "matched",
        s.messages.some(
          (x) => x.role === "assistant" && x.text?.includes(token),
        ),
      );

      assert.ok(
        returned &&
          done &&
          s.messages.some(
            (x) => x.role === "assistant" && x.text?.includes(token),
          ),
      );
      assert.ok(trace.includes("lyraLumen.resolveControlHandoff"));
      if (challenge)
        assert.ok(
          trace.includes("lyraLumen.press") && trace.includes("lyraLumen.act"),
        );
      console.log("REAL MODEL PASS");
      app.quit();
    } catch (e) {
      console.error(e.message.slice(0, 180));
      app.exit(1);
    } finally {
      clearTimeout(timer);
      server.close();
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
