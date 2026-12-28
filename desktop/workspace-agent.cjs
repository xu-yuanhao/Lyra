// Only advertise routes that have an executor in this desktop host.
const paths = {
  "lyraLumen.dialog": "/tools/browser/dialog",
  "lyraLumen.reload": "/tools/browser/reload",
  "lyraLumen.see": "/tools/browser/see",
  "lyraLumen.vact": "/tools/browser/vact",
  "lyraLumen.upload": "/tools/browser/upload",
  "lyraLumen.drag": "/tools/browser/drag",

  "lyraLumen.map": "/tools/browser/map",
  "lyraLumen.read": "/tools/browser/read",
  "lyraLumen.act": "/tools/browser/act",
  "lyraLumen.type": "/tools/browser/type",
  "lyraLumen.press": "/tools/browser/press",
  "lyraLumen.scroll": "/tools/browser/scroll",
  "lyraLumen.wait": "/tools/browser/wait",

  "workbench.listTabs": "/tools/workbench/list_tabs",
  "workbench.readWorkspace": "/tools/workbench/read_workspace",
  "workbench.readTab": "/tools/workbench/read_tab",
  "workbench.activateTab": "/tools/workbench/activate_tab",
  "workbench.closeTab": "/tools/workbench/close_tab",
  "lyraLumen.navigate": "/tools/browser/navigate",
};
function safe(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .slice(0, 160);
}
function address(raw) {
  try {
    const u = new URL(raw);
    if (["http:", "https:"].includes(u.protocol))
      return (u.origin + u.pathname).slice(0, 512);
  } catch {}
}
function turnEnvironment(now = new Date(), platform = process.platform, os = require("node:os")) {
  const system = platform === "win32" ? os.version()
    : platform === "darwin" ? "macOS (Darwin kernel)"
    : platform === "linux" ? "Linux kernel" : platform;
  const pad = n => String(n).padStart(2, "0");
  return {
    currentTime: [now.getFullYear(), pad(now.getMonth()+1), pad(now.getDate())].join("-")
      + " " + pad(now.getHours()) + ":" + pad(now.getMinutes()),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "local",
    timezoneOffsetMinutes: -now.getTimezoneOffset(),
    deviceSummary: [system, os.release(), os.machine()].join(" "),
  };
}

function bridge(get, show, fallback, protectedValues) {
  const computer = require("./computer-host.cjs");
  const native = computer.create(protectedValues);
  const host = async (request) => {
    if (request.method === "lyraLumen.resolveControlHandoff")
      return get()?.agent.resolveHandoff(request.payload) ?? stale();
    if (request.method.startsWith("lyraComputer."))
      return native.handle(request);
    const { method, payload } = request;
    if (method === "workbench.browser.readRenderedSnapshot") {
      try {
        return await require("./reader-host.cjs").render(payload);
      } catch (e) {
        return {ok:false,message:String(e.message).slice(0,300)};
      }
    }
    if (method !== "agent.readTurnContext" && !Object.hasOwn(paths, method))
      return fallback(request);
    // Strict tool schemas can encode omitted optional fields as JSON null.
    // Normalize only this host's arguments, preserving false and required IDs.
    const p = Object.fromEntries(
      Object.entries(payload ?? {}).filter(([, value]) => value !== null),
    );
    // Optional selectors may arrive as JSON null or its serialized string.
    const omitted = value => value === null || (typeof value === "string" && /^(?:null|undefined)?$/i.test(value.trim()));
    // An explicit invalid mutation target must never fall back to another tab.
    if (
      method.startsWith("lyraLumen.") &&
      method !== "lyraLumen.navigate" &&
      omitted(p.tabId) &&
      [
        "lyraLumen.map",
        "lyraLumen.read",
        "lyraLumen.see",
        "lyraLumen.wait",
      ].includes(method)
    )
      delete p.tabId;
    if (omitted(p.tabId) && (method === "workbench.readTab" ||
        (method === "lyraLumen.navigate" && p.newTab === true))) delete p.tabId;
    if (
      p.tabId !== undefined &&
      (typeof p.tabId !== "string" || !p.tabId.trim())
    )
      return stale();
    if (
      method === "lyraLumen.navigate" &&
      p.newTab !== undefined &&
      typeof p.newTab !== "boolean"
    )
      return blocked(
        "newTab must be a boolean. Retry browser_navigate with newTab=true and no tabId.",
      );
    const ws = get()?.agent;
    if (
      omitted(p.frameId) &&
      ["lyraLumen.map", "lyraLumen.read", "lyraLumen.wait"].includes(method)
    )
      delete p.frameId;
    if (ws?.manual?.() && method.startsWith("lyraLumen.")) {
      if (p.runtimeCancellation?.turnId) return ws.handoff(p);
      if (
        ["lyraLumen.map", "lyraLumen.wait", "lyraLumen.read"].includes(method)
      ) {
        const resumed = await ws.waitManual(p.timeoutMs);
        if (!resumed || ws !== get()?.agent)
          return blocked(
            "User control pending. Wait for confirmation before refreshing browser_map.",
          );
      } else
        return blocked(
          "User has control. Wait for the user, then refresh browser_map. Never replay a previous action.",
        );
    }
    const state = () =>
      get()?.agent.snapshot() ?? {
        hostCapabilityAvailable: true,
        open: false,
        tabs: [],
        activeTabId: null,
        activeTab: null,
      };
    if (method === "agent.readTurnContext") {
      const workbench = state(),
        a = workbench.activeTab;
      return {
        workbench: {
          ...workbench,
          tabs: workbench.tabs.slice(0, 32),
          tabCount: workbench.tabs.length,
        },
        persona: turnEnvironment(),
        workspace: {
          activeTab: a ? {
            tabId: a.tabId,
            kind: a.kind,
            title: Array.from(String(a.title ?? "").replace(/[\u0000-\u001f\u007f]/g, " ")).slice(0, 100).join(""),
          } : null,
        },
        personaSignalsAllowed: false,
      };
    }
    if (
      method === "workbench.readWorkspace" ||
      method === "workbench.listTabs"
    ) {
      const s = state();
      if (method === "workbench.readWorkspace")
        return {
          ...s,
          visibleTabs: s.activeTab
            ? [
                await ws.operate("workbench.readTab", {
                  ...p,
                  tabId: s.activeTab.tabId,
                }),
              ]
            : [],
        };
      if (p.scope === "active" || p.scope === "visible")
        s.tabs = s.tabs.filter((t) => t[p.scope]);
      return s;
    }
    if (method === "lyraLumen.navigate") {
      if (p.targetMode && p.targetMode !== "live")
        return blocked("Only visible workspace navigation is available.");
      const url = typeof p.url === "string" && URL.parse(p.url);
      if (
        !url ||
        !["https:", "http:"].includes(url.protocol) ||
        url.username ||
        url.password
      )
        return blocked("Expected an HTTP(S) URL without credentials.");
      if (p.tabId !== undefined && p.newTab === true)
        return blocked(
          "Retry browser_navigate with newTab=true and no tabId, or provide a tabId without newTab to replace that page. Do not use shell commands or scripts to control the workspace.",
        );
      if (p.tabId !== undefined || (p.newTab === false && state().activeTab?.kind === "browser"))
        return ws?.operate(method, p, url.href) ?? missingTab();
      if (ws?.pending())
        return blocked("Resolve the pending close confirmation first.");
      const tab = show("browser", undefined, undefined, ws?.environment());
      return get().agent.navigation(
        tab,
        p.timeoutMs,
        p.runtimeCancellation,
        url.href,
      );
    }
    return ws?.operate(method, p) ?? missingTab();
  };
  host.paths = [...Object.values(paths), ...computer.paths];
  host.stopComputer = native.stop;
  return host;
}
const blocked = (message) => ({
  ok: false,
  status: "blocked",
  message,
  content: message,
});
function observation(tab) {
  return {
    tab,
    tabId: tab.tabId,
    content:
      [
        tab.url,
        tab.currentFile,
        tab.shell,
        tab.loading ? "loading" : "",
        tab.hasUnsavedChanges ? "unsaved changes" : "",
      ]
        .filter(Boolean)
        .join(" | ") || tab.title,
  };
}
// Never redirect a stale action to an unrelated active tab. Only expose
// live, automation-eligible browser handles, not page contents or URL queries.
function missingTab(state) {
  const tabs=(state?.tabs??[]).filter(t=>t.kind==="browser");
  const current=tabs.slice(0,12).map(t=>({tabId:t.tabId,origin:URL.parse(t.url)?.origin}));
  const hint=current.length
    ? "Use a matching live tabId or open a new page. Current tabs: "+JSON.stringify(current)
    : "No available browser tab.";
  return {...blocked("No matching workspace tab. Nothing was dispatched. "+hint+" For a new page use browser_navigate with newTab=true and no tabId."),
    code:"workspace_tab_missing",dispatched:false};
}
const stale = () =>
  blocked(
    "No matching workspace tab. Use a current tabId. For a new page use browser_navigate with newTab=true and no tabId.",
  );
// Same commit-before-ready contract as Lyra agent-navigation-ready.ts.
// A client-side redirect can abort loadURL while a replacement is loading.

function loadDocument(w, url) {
  return new Promise((resolve) => {
    let committed = false,
      failure = "",
      settled = false,
      timer,
      settle;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearTimeout(settle);
      for (const [event, handler] of Object.entries(listeners))
        w.removeListener(event, handler);
      resolve(result);
    };
    const ready = () => {
      if (!committed || settled) return;
      clearTimeout(settle);
      const dest = w.getURL();
      const probe = async () => {
        if (
          settled ||
          !committed ||
          w.isDestroyed() ||
          !address(dest) ||
          dest !== w.getURL()
        )
          return;
        // Read only a readiness bit. A redirect shell or Chromium error page
        // must never be reported as an observed destination.
        const visible = await w.mainFrame.executeJavaScript(`(() => {
                if (!/^https?:$/.test(document.URL.split('/')[0])) return false
                const body = document.body, text = body?.innerText?.trim()
                if (!document.title && /^Application error: a (client|server)-side exception/i.test(text)) return "application-error"
                return !!(text || body?.querySelector("iframe,canvas,video,img,svg,embed,input"))
              })()`)
          .catch(() => false);
        if (settled || !committed || w.isDestroyed() || dest !== w.getURL())
          return;
        if (visible === "application-error")
          return finish({
            error: "Application error in the destination document",
          });
        if (visible) finish(true);
        else settle = setTimeout(probe, 250);
      };
      settle = setTimeout(probe, 180);
    };
    const stopped = () => {
      if (w.isDestroyed()) return finish({ error: failure || "Closed" });
      if (
        !w.isLoadingMainFrame() &&
        failure &&
        !committed &&
        failure !== "ERR_ABORTED"
      )
        finish({ error: failure });
    };
    const listeners = {
      "did-start-navigation": (event, _, same, main) => {
        if ((event.isMainFrame ?? main) && !(event.isSameDocument ?? same))
          committed = false;
      },
      "did-navigate": (_, dest) => {
        committed = !!address(dest);
        failure = "";
        ready();
      },
      "did-navigate-in-page": (_, dest, main) => {
        if (main && address(dest)) {
          committed = true;
          ready();
        }
      },
      "dom-ready": ready,
      "did-finish-load": ready,
      "did-stop-loading": stopped,
      "did-fail-load": (_, code, desc, _dest, main) => {
        if (main && code !== -3) finish({ error: desc + " (" + code + ")" });
      },
      destroyed: () => finish({ error: failure || "Closed" }),
    };
    for (const [event, handler] of Object.entries(listeners))
      w.on(event, handler);
    timer = setTimeout(() => finish("loading"), 30000);
    w.loadURL(url).then(ready, (err) => {
      if (settled) return;
      failure = err.code || "Load failed";
      if (err.errno !== -3 && err.code !== "ERR_ABORTED")
        finish({ error: failure });
      else setImmediate(stopped);
    });
  });
}
function attach({
  manualControl,
  call,
  tabs,
  active,
  win,
  activate,
  close,
  navigate,
  disposed,
  pending,
}) {
  // Ids are private to this window and this tab lifetime (even singleton settings).
  const ids = new WeakMap();
  function id(t) {
    if (!ids.has(t)) ids.set(t, "tab-" + crypto.randomUUID());
    return ids.get(t);
  }
  function available(t) {
    return t && !t.authorization && t.env !== "temporary";
  }
  function describe(t) {
    const browser = t.kind === "browser";
    const url = browser ? address(t.url) : undefined;
    return {
      tabId: id(t),
      id: id(t),
      kind: t.kind,
      pageKind: t.kind,
      visible: t.id === active() && win.isVisible() && !win.isMinimized(),
      observable: !t.manual && !t.navigationError,
      ...(t.navigationError ? {navigationError:safe(t.navigationError)} : {}),
      ...(t.manual ? { manualControl: true } : {}),
      observationKind: browser ? (url ? "page" : "search-home") : t.kind,
      title: safe(
        browser && /^https?:\/\//i.test(t.title) ? address(t.title) : t.title,
      ),
      url,
      active: t.id === active(),
      loading: !!t.view?.webContents.isLoadingMainFrame(),
      hasUnsavedChanges: !!t.dirty,
      currentFile: t.kind === "files" ? safe(t.documents?.at(-1)) : undefined,
      shell:
        t.kind === "terminal"
          ? safe(t.groups?.find((g) => g.id === t.selected)?.shellName)
          : undefined,
    };
  }
  function snapshot() {
    const list = disposed()
      ? []
      : [...tabs.values()].filter(available).map(describe);
    const a = list.find((t) => t.active) ?? null;
    return {
      hostCapabilityAvailable: true,
      open: !disposed(),
      tabs: list,
      activeTab: a,
      activeTabId: a?.tabId ?? null,
    };
  }
  async function navigation(t, timeoutMs, runtimeCancellation, url) {
    navigate(t, url, true);
    const load = t.navigation,
      web = t.view?.webContents;
    if (!web || web.isDestroyed())
      return blocked("Page unavailable. Inspect the current browser tabs.");
    require("./builder.cjs").bind(web,runtimeCancellation?.sessionId);
    const budget =
      Number.isFinite(timeoutMs) && timeoutMs > 0
        ? Math.min(timeoutMs, 30000)
        : 30000;
    let timer;
    try {
      const result = await Promise.race([
        load,
        new Promise((resolve) => {
          timer = setTimeout(
            () => resolve("loading"),
            Math.min(9000, Math.max(0, budget - 250)),
          );
        }),
      ]);
      if (
        disposed() ||
        tabs.get(t.id) !== t ||
        load !== t.navigation ||
        !available(t) ||
        !t.url
      )
        return stale();
      if (result?.error || t.error || web.isDestroyed()) {
        const tabId = id(t);
        return {
          ...blocked(
            "Navigation failed: " +
              (t.navigationError || result?.error || "closed") +
              ". Tab " +
              tabId +
              ". Stay in browser tools; do not use scripts or desktop capture.",
          ),
          tabId,
          status: "failed",
        };
      }
      const tab = describe(t);
      if (result === true && !web.isDestroyed()) {
        tab.url = address(web.getURL()) ?? tab.url;
        tab.title = safe(web.getTitle());
        tab.documentReady = true;
        tab.loading = false;
        if (runtimeCancellation && t.id === active() && !web.isLoadingMainFrame()) {
          await require("./browser-surface.cjs")
            .run(
              web,
              "indicate",
              { runtimeCancellation },
              tab.tabId,
              () =>
                available(t) &&
                !disposed() &&
                tabs.get(active()) === t &&
                !web.isDestroyed(),
            )
            .catch(() => {});
        }
      }
      if (
        disposed() ||
        tabs.get(t.id) !== t ||
        load !== t.navigation ||
        !available(t)
      )
        return stale();
      if (t.navigationError || web.isDestroyed())
        return blocked(t.navigationError || "Closed");
      return {
        ...tab,
        ok: result === true,
        status: result === "loading" ? "uncertain" : "completed",
        message:
          result === "loading"
            ? "Tab already opened: " +
              tab.tabId +
              ". Still loading. Keep this tabId. Read it after loading or work on other independent pages. Do not duplicate this navigation."
            : "Document loaded: " +
              tab.url +
              " " +
              tab.title +
              " (tabId=" +
              tab.tabId +
              "). Navigation only. Verify content before claiming results. For requested references cite public URLs, never internal tab IDs. A login or challenge is not a completed lookup.",
      };
    } finally {
      clearTimeout(timer);
    }
  }
  async function readFiles(t, p) {
    const base = observation(describe(t));
    if (t.id !== active())
      return {
        ...base,
        content:
          base.content +
          " | Inactive. Activate this tab before reading its live contents.",
      };
    const number = (v, min, max, fallback) =>
      Number.isSafeInteger(v) && v >= min ? Math.min(max, v) : fallback;
    const options = {
      detail: p.detail === "full" ? "full" : "summary",
      maxChars: number(p.maxChars, 1, 16000, 4000),
      maxEntries: number(p.maxEntries, 1, 100, 20),
      offset: number(p.offset, 0, 2147483647, 0),
      entryOffset: number(p.entryOffset, 0, 2147483647, 0),
    };
    const { port1, port2 } = new (require("electron").MessageChannelMain)();
    let timer;
    try {
      const data = await new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), 3000);
        port1.once("message", (e) => resolve(e.data));
        port1.start();
        win.webContents.postMessage("observe-files", [t.id, options], [port2]);
      });
      if (disposed() || tabs.get(t.id) !== t || active() !== t.id)
        return stale();
      if (!data || !Object.keys(data).length)
        return {
          ...base,
          content: "Workspace view not ready. Retry browser_read.",
        };
      const content = JSON.stringify({ root: t.root, ...data });
      return {
        ...base,
        content:
          content.length <= 48000
            ? content
            : content.slice(0, 48000) + " [truncated; lower maxEntries]",
      };
    } finally {
      clearTimeout(timer);
      port1.close();
    }
  }
  function operate(method, p, url) {
    if (disposed()) return stale();
    const requested = p.tabId;
    const current =
      method === "workbench.readTab" || method.startsWith("lyraLumen.");
    const t = [...tabs.values()].find(
      (t) =>
        available(t) &&
        (requested === undefined && current
          ? t.id === active()
          : id(t) === requested),
    );
    if (!t) return missingTab(snapshot());
    if (t.manual || tabs.get(active())?.manual)
      return blocked(
        "Manual control active. Ask the user to resume in the browser. Then refresh browser_map. Do not repeat the previous action.",
      );
    const epoch = t.controlEpoch;
    if (method === "workbench.readTab")
      return t.files || t.manager ? readFiles(t, p) : observation(describe(t));
    if (pending())
      return blocked("Resolve the pending close confirmation first.");
    if (method.startsWith("lyraLumen.") && !url) {
      if (t.navigationError) {
        return {
          ...blocked("Navigation failed: " + safe(t.navigationError) +
            ". This tab has no document. Do not repeat reads. Navigate to an alternative source or report the access limit."),
          tabId:id(t), status:"failed", documentReady:false,
        };
      }
      const valid = () =>
        !disposed() &&
        available(t) &&
        !t.manual &&
        epoch === t.controlEpoch &&
        (tabs.get(active()) === t ||
          (requested !== undefined && method === "lyraLumen.read" && !tabs.get(active())?.manual)) &&
        t.kind === "browser" &&
        !pending() &&
        t.view &&
        !t.view.webContents.isDestroyed() &&
        address(t.view.webContents.getURL());
      if (requested && t.kind === "browser" && tabs.get(active()) !== t && method !== "lyraLumen.read")
        return blocked("This tab is in the background. Use browser_read with its tabId for text, or activate the existing tab before mapping or interacting. Do not open another copy.");
      if (!valid() || (p.targetMode && p.targetMode !== "live")) return stale();
      const web = t.view.webContents,
        op = method.slice(10),
        surface = require("./browser-surface.cjs");
      return require("./browser-dialog.cjs")
        .guard(web, id(t), p, op, async () => {
          if (!valid() || t.view.webContents !== web)
            throw Error("Tab changed. Refresh the workspace snapshot.");
          if (op === "reload") {
            surface.release(web);
            return new Promise((resolve) => {
              const finish = (result) => {
                clearTimeout(timer);
                web.off("did-stop-loading", stop);
                web.off("destroyed", stop);
                resolve(result);
              };
              const stop = () =>
                finish(
                  !valid() || t.view.webContents !== web
                    ? stale()
                    : t.error
                      ? blocked(
                          "Reload failed. Inspect the tab before retrying.",
                        )
                      : {
                          ok: true,
                          tabId: id(t),
                          content:
                            "Reloaded. Use browser_map for fresh references.",
                        },
                );
              const timer = setTimeout(
                () =>
                  finish(
                    blocked("Reload still pending. Verify before retrying."),
                  ),
                Math.min(25000, p.timeoutMs || 15000),
              );
              web.once("did-stop-loading", stop);
              web.once("destroyed", stop);
              if (p.ignoreCache === true) web.reloadIgnoringCache();
              else web.reload();
            });
          }
          const currentPage = web.getURL();
          const runSurface = (options) => surface.run(
            web,
            op,
            options,
            id(t),
            () => valid() && t.view.webContents === web,
          );
          const observed = await runSurface(p).catch(async (error) => {
            // A rotating child frame invalidates its text, not the main document.
            // Discard the entire mixed sample and take one fresh main-frame sample.
            if (!["read", "map"].includes(op) || p.frameId || p.explainRef || p.ax || error.message !== "Frame changed. Map again." ||
                !valid() || t.view.webContents !== web || currentPage !== web.getURL()) throw error;
            const fresh = await runSurface({...p,frameId:"main"});
            return {...fresh,partial:true};
          });
          if (
            op === "map" &&
            observed.needsUser &&
            valid() &&
            t.view.webContents === web
          ) {
            manualControl(t, true);
            if (p.runtimeCancellation?.turnId) return handoff(p);
            return blocked(
              "Manual sign-in required. Ask the user to complete login and return control in the browser. Then use browser_map again. Do not request passwords or one-time codes.",
            );
          }
          return observed;
        })
        .catch((e) =>
          t.manual && p.runtimeCancellation?.turnId
            ? handoff(p)
            : {
                ...blocked(e.message),
                tabId: id(t),
                nextRecommendedAction:
                  op === "vact" ? "browser_see" : "browser_map",
                instruction:
                  "Observe current state first. Never automatically repeat an action.",
              },
        );
    }
    if (method === "workbench.closeTab") {
      if (
        t.dirty ||
        t.kind === "terminal" ||
        t.kind === "settings" ||
        t.busy ||
        t.view?.webContents.isCurrentlyAudible()
      )
        return blocked("This tab requires manual closure in Lyra.");
      close(t);
      return {
        closed: true,
        tabId: requested,
        activeTabId: snapshot().activeTabId,
      };
    }
    if (method === "lyraLumen.navigate" && (t.kind !== "browser" || t.busy))
      return blocked("Select a browser tab.");
    activate(t);
    if (win.isMinimized()) win.restore();
    win.focus();
    if (url) {
      return navigation(t, p.timeoutMs, p.runtimeCancellation, url);
    }
    return { activated: true, ...describe(t) };
  }
  function environment() {
    const t = tabs.get(active());
    return available(t) && t.kind === "browser" ? t.env : "personal";
  }
  const manual = () => !!tabs.get(active())?.manual;
  function waitManual(timeoutMs) {
    const t = tabs.get(active());
    return new Promise((resolve) => {
      const stop = Date.now() + Math.min(20000, Number(timeoutMs) || 15000);
      const poll = () => {
        if (
          disposed() ||
          !available(t) ||
          tabs.get(active()) !== t ||
          pending()
        )
          return resolve(false);
        if (!t.manual) return resolve(true);
        if (Date.now() >= stop) return resolve(false);
        setTimeout(poll, 100);
      };
      poll();
    });
  }
  // A browser operation yields to the runtime clarification gate. No long-running IPC.
  const holds = new Map();
  function handoff(p) {
    const t = tabs.get(active()),
      owner = p.runtimeCancellation;
    if (
      !available(t) ||
      !t.manual ||
      !t.view ||
      t.view.webContents.isDestroyed() ||
      !owner?.sessionId ||
      !owner.turnId ||
      !owner.toolCallId ||
      (p.tabId && p.tabId !== id(t))
    )
      return stale();
    // One active owner per tab. A second session cannot inherit the first user's approval.
    if (
      [...holds.values()].some(
        (v) =>
          v.t === t &&
          (v.owner.sessionId !== owner.sessionId ||
            v.owner.turnId !== owner.turnId),
      )
    )
      return blocked(
        "Another task is waiting for this tab. Do not interact with it.",
      );
    const handoffId = crypto.randomUUID();
    holds.set(handoffId, { t, owner, epoch: t.controlEpoch });
    return {
      kind: "lyraLumenControlHandoff",
      tabId: id(t),
      targetMode: "live",
      needsUserAction: {
        kind: "shared_control_interrupted",
        tabId: id(t),
        handoffId,
        targetMode: "live",
      },
      content:
        "Human control interrupted this operation. After continue_agent, use browser_map to inspect the current page before proceeding. Do not replay the interrupted operation or request passwords or verification codes in chat.",
    };
  }
  function resolveHandoff(p) {
    const entry = holds.get(p.handoffId);
    if (
      !entry ||
      !["sessionId", "turnId", "toolCallId"].every(
        (k) => entry.owner[k] === p[k],
      )
    )
      return stale();
    const { t, epoch } = entry;
    holds.delete(p.handoffId);
    if (
      p.decision !== "continue_agent" ||
      disposed() ||
      pending() ||
      !available(t) ||
      t !== tabs.get(active()) ||
      t.controlEpoch !== epoch ||
      !t.manual ||
      id(t) !== p.tabId ||
      !t.view ||
      t.view.webContents.isDestroyed()
    )
      return stale();
    if (![...holds.values()].some((v) => v.t === t && v.epoch === epoch))
      manualControl(t, false);
    return {
      ok: true,
      tabId: p.tabId,
      decision: p.decision,
      kind: "lyraLumenControlDecision",
    };
  }
  async function answer(entry) {
    if (!entry.clarificationId || entry.answering) return;
    entry.answering = true;
    try {
      await call("agent.clarification.respond", {
        sessionId: entry.gateSession,
        clarificationId: entry.clarificationId,
        answer: "continue_agent",
        selectedOption: "continue_agent",
      });
    } catch (e) {
      entry.answering = false;
      throw e;
    }
  }
  function releaseManual(t) {
    const entries = [...holds.values()].filter(
      (v) => v.t === t && v.epoch === t.controlEpoch,
    );
    if (!entries.length) return manualControl(t, false);
    for (const entry of entries) entry.ready = true;
    return Promise.all(entries.map(answer));
  }
  function lifecycle(e) {
    require("./builder.cjs").lifecycle(tabs,e);
    for (const [key, v] of holds) {
      if (v.owner.turnId !== e.turnId) continue;
      if (e.kind === "turnFinished" || e.kind === "turnInterrupted" || e.state === "cancelled" ||
          (e.kind === "toolFinished" && e.tool?.id === v.owner.toolCallId))
        holds.delete(key);
      else if (
        e.kind === "clarificationRequested" &&
        e.toolCallId === v.owner.toolCallId &&
        e.i18nKey === "browserHandoff"
      ) {
        v.clarificationId = e.clarificationId;
        v.gateSession = e.sessionId;
        if (v.ready) void answer(v).catch(() => {});
      }
    }
  }
  function abandon(t) {
    for (const [key, v] of holds)
      if (!t || v.t === t) {
        holds.delete(key);
        void call("agent.turn.cancel", {
          sessionId: v.owner.sessionId,
          turnId: v.owner.turnId,
        }).catch(() => {});
      }
  }
  return {
    citationId: t => available(t) && tabs.get(t.id) === t ? id(t) : undefined,
    snapshot,
    operate,
    navigation,
    environment,
    pending,
    manual,
    waitManual,
    handoff,
    resolveHandoff,
    releaseManual,
    lifecycle,
    abandon,
  };
}
module.exports = { loadDocument, bridge, attach, turnEnvironment };
