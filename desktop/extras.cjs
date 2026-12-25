const { msg } = require("./locale.cjs");
const http = require("node:http");
const { timingSafeEqual } = require("node:crypto");
async function callback(url, flow) {
  const target = new URL(url.searchParams.get("redirect_uri"));
  const expected = url.searchParams.get("state");
  if (
    !expected ||
    target.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(target.hostname) ||
    !["1455", "1456", "1457"].includes(target.port)
  )
    throw Error();
  const server = http.createServer((req, res) => {
    const u = URL.parse(req.url, target.origin);
    if (!u || flow.callback) {
      res.writeHead(400);
      res.end();
      return;
    }
    const a = Buffer.from(expected),
      b = Buffer.from(u.searchParams.get("state") || "");
    if (
      req.method !== "GET" ||
      req.headers.host !== target.host ||
      u.origin !== target.origin ||
      u.pathname !== target.pathname ||
      a.length !== b.length ||
      !timingSafeEqual(a, b) ||
      !u.searchParams.get("code")
    ) {
      res.writeHead(400);
      res.end();
      return;
    }
    flow.callback = u.href;
    res.writeHead(200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    });
    res.end(msg("authReturn"));
    server.close();
  });
  flow.close = () => {
    server.close();
    server.closeAllConnections();
  };
  return new Promise((resolve) => {
    server.once("error", () => resolve(false));
    server.listen(+target.port, "127.0.0.1", () => resolve(true));
  });
}
function extras(call, config, emit, openAuth) {
  let flow;
  function end() {
    flow?.close?.();
    flow?.closeTab?.();
    if (flow) clearTimeout(flow.timer);
    flow = null;
  }
  async function changed() {
    const c = await config.read(call, true);
    emit({ model: c.current?.model || null });
  }
  return async (req, signal) => {
    const { action, provider } = req;
    if (action === "about") {
      const { app } = require("electron");
      return {
        version: app.getVersion(),
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        platform: process.platform + " " + process.arch,
      };
    }
    if (action === "projects" || action === "add-project")
      return (await call("agent.projects.list")).projects.map(
        ({ id, name, path, available }) => ({ id, name, path, available }),
      );
    if (action === "source" || action === "source-save") {
      const r =
        action === "source"
          ? await call("agent.skills.list")
          : await call("agent.skills.updateStoreConfig", { indexUrl: req.url });
      return r.store.indexUrl === "lyra://skills/dynamic"
        ? "https://clawhub.ai"
        : r.store.indexUrl;
    }
    if (action === "cancel") {
      end();
      return;
    }
    if (
      action === "finish" &&
      req.poll &&
      flow?.provider === provider &&
      !flow.callback
    )
      return false;
    const providers = (
      await call("agent.accounts.loginProviders")
    ).providers.filter((p) => p.statusMethod === "lyra-subscription");
    const { accounts, defaultProvider } = await call("agent.accounts.list");
    if (action === "accounts")
      return providers.map((p) => {
        const a = accounts.find((a) => a.provider === p.id);
        return {
          id: p.id,
          name: p.displayName,
          connected: !!a,
          who: a?.email || a?.displayName || "",
          active: defaultProvider === p.id,
        };
      });
    if (!providers.some((p) => p.id === provider) || signal.aborted)
      throw Error();
    if (action === "start") {
      end();
      const { safeStorage } = require("electron");
      if (
        !safeStorage.isEncryptionAvailable() ||
        (process.platform === "linux" &&
          safeStorage.getSelectedStorageBackend?.() === "basic_text")
      )
        throw Error(msg("loginStorage"));
      const f = (flow = { provider });
      signal.addEventListener(
        "abort",
        () => {
          if (flow === f) end();
        },
        { once: true },
      );
      f.timer = setTimeout(() => {
        if (flow === f) end();
      }, 300000);
      const r = await call("agent.accounts.loginStart", {
        provider,
        account: req.account,
      });
      if (f !== flow) throw Error();
      f.id = r.flowId;
      let manual = false;
      if (r.authUrl) {
        const u = new URL(r.authUrl);
        if (u.protocol !== "https:" || u.username || u.password) throw Error();
        if (!r.userCode) manual = !(await callback(u, f));
        if (f !== flow) {
          f.close?.();
          throw Error();
        }
        try {
          f.closeTab = openAuth(u.href);
        } catch (e) {
          end();
          throw e;
        }
      }
      return {
        authUrl: r.authUrl || undefined,
        code: r.userCode || "",
        manual,
        auto: !!r.authUrl && !manual && !r.userCode,
      };
    }
    if (action === "finish") {
      const f = flow;
      if (!f?.id || f.provider !== provider || f.busy) throw Error();
      if (req.poll && !f.callback) return false;
      f.busy = true;
      try {
        await call("agent.accounts.loginComplete", {
          provider,
          flowId: f.id,
          callbackInput: f.callback || req.callback,
          requireSecureStore: true,
        });
        if (flow === f) end();
      } finally {
        f.busy = false;
      }
    } else if (action === "refresh") {
      if (!accounts.some((a) => a.provider === provider)) throw Error();
      await call("agent.models.refresh", { provider });
    } else if (action === "switch" || action === "remove") {
      if (!accounts.some((a) => a.provider === provider)) throw Error();
      if (action === "remove") {
        await call("agent.models.delete", { provider, scope: "provider" });
        await config.forgetSubscription(provider);
      } else {
        const p = (await config.read(call, true)).list.find(
          (p) => p.id === provider,
        );
        if (!p?.model) throw Error(msg("noAccountModels"));
        await call("agent.models.switch", { provider, model: p.model });
      }
    } else throw Error();
    await changed();
    return true;
  };
}
module.exports = { extras, callback };
