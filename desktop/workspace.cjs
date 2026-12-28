const { msg } = require("./locale.cjs");
const engines = {
  bing: "https://www.bing.com/search?q=",
  google: "https://www.google.com/search?q=",
  duckduckgo: "https://duckduckgo.com/?q=",
  baidu: "https://www.baidu.com/s?wd=",
};
async function browserPreferences(home) {
  const fs = require("node:fs/promises");
  const path = require("node:path").join(home, "browser-search.json");
  const profileFile = require("node:path").join(home, "web-profiles.json");
  const raw = await fs.readFile(profileFile, "utf8").catch(() => "[]");
  let environments = new Map();
  try {
    for (const [id, name] of JSON.parse(raw))
      if (
        typeof id === "string" &&
        /^web-[0-9a-f-]{36}$/.test(id) &&
        typeof name === "string"
      )
        environments.set(id, name);
  } catch {}
  let editing = false;
  const saved = await fs.readFile(path, "utf8").catch(() => "");
  let engine = Object.hasOwn(engines, saved) ? saved : "bing",
    saving = false;
  return {
    get environments() {
      return environments;
    },
    async editProfile(action, id, value, clear) {
      if (editing) throw Error(msg("unsupportedOperation"));
      const next = new Map(environments);
      if (action === "env-create") id = "web-" + crypto.randomUUID();
      else if (!next.has(id)) throw Error(msg("invalidName"));
      if (action === "env-delete") next.delete(id);
      else {
        const name = typeof value === "string" ? value.trim() : "";
        if (
          !name ||
          name.length > 48 ||
          [...next].some(
            ([key, n]) => key !== id && n.toLowerCase() === name.toLowerCase(),
          ) ||
          ["personal", "work", "temporary"].some((k) => name === msg(k))
        )
          throw Error(msg("invalidName"));
        next.set(id, name);
      }
      editing = true;
      try {
        await fs.writeFile(profileFile + ".tmp", JSON.stringify([...next]), {
          mode: 0o600,
        });
        if (action === "env-delete") await clear(id);
        await fs.rename(profileFile + ".tmp", profileFile);
        environments = next;
        return action === "env-delete" ? "personal" : id;
      } finally {
        editing = false;
      }
    },
    get engine() {
      return engine;
    },
    async change(value) {
      if (typeof value !== "string" || !Object.hasOwn(engines, value) || saving)
        throw Error(msg("engineError"));
      if (value === engine) return;
      saving = true;
      try {
        await fs.writeFile(path + ".tmp", value);
        await fs.rename(path + ".tmp", path);
        engine = value;
      } catch {
        throw Error(msg("engineError"));
      } finally {
        saving = false;
      }
    },
  };
}
function destination(input, engine = "bing") {
  if (typeof input !== "string" || !input.trim() || input.length > 8192)
    throw Error(msg("enterAURLOrSearchQuery"));
  const text = input.trim();
  if (/^https?:\/\//i.test(text)) return checked(text);
  if (
    /^(?:localhost|(?:[\p{L}\d-]+\.)+[\p{L}\d-]+)(?::\d+)?(?:[/?#]|$)/iu.test(
      text,
    ) &&
    !/[\s]/.test(text)
  )
    return checked("https://" + text);
  if (/^[a-z][a-z\d+.-]*:/i.test(text))
    throw Error(msg("onlyHTTPAndHTTPSURLsAre"));
  return engines[engine] + encodeURIComponent(text);
}
function checked(raw) {
  const u = URL.parse(raw);
  if (
    !u ||
    !["https:", "http:"].includes(u.protocol) ||
    u.username ||
    u.password
  )
    throw Error(msg("invalidWebAddress"));
  return u.href;
}
function workspace(win, onSettings, call, home, preferences, vault, quote) {
  const { WebContentsView, session } = require("electron");
  const downloads = require("./downloads.cjs").downloads(call, home, win);
  const tabs = new Map();
  let active,
    serial = 0,
    disposed = false;
  const partitions = new Map();
  const tempName = "lyra-temp-" + crypto.randomUUID();
  const fs = require("node:fs/promises"),
    path = require("node:path");
  const statePath = path.join(home, "workspace-last.json");
  let previous = [],
    restoring = false;
  fs.readFile(statePath, "utf8")
    .then((raw) => {
      const data = JSON.parse(raw);
      if (!disposed && Array.isArray(data)) {
        previous = data.slice(0, 40);
        emit();
      }
    })
    .catch(() => {});
  function remember() {
    const entries = [];
    for (const t of tabs.values()) {
      if (t.kind === "terminal" || t.authorization || t.env === "temporary")
        continue;
      let url = "";
      if (t.kind === "browser" && t.url) {
        try {
          const u = new URL(checked(t.url));
          if (
            u.search ||
            u.hash ||
            ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
          )
            continue;
          url = u.href;
        } catch {
          continue;
        }
      }
      entries.push({
        documents: t.documents,
        kind: t.kind,
        root: t.root,
        url,
        env: t.env,
        active: t.id === active,
      });
    }
    if (!entries.length) return;
    const tmp = statePath + "." + crypto.randomUUID();
    void fs
      .writeFile(tmp, JSON.stringify(entries.slice(0, 40)), { mode: 0o600 })
      .then(() => fs.rename(tmp, statePath))
      .catch(() => fs.rm(tmp, { force: true }).catch(() => {}));
  }
  async function restore() {
    if (restoring) return;
    restoring = true;
    let selected;
    try {
      for (const entry of previous) {
        if (disposed) break;
        try {
          if (entry.kind === "files") {
            if (
              !path.isAbsolute(entry.root) ||
              !(await fs.stat(entry.root)).isDirectory() ||
              disposed
            )
              continue;
            const paths = Array.isArray(entry.documents)
              ? entry.documents
                  .filter(
                    (p) =>
                      typeof p === "string" &&
                      p.length < 4096 &&
                      !/[\\:\0]/.test(p) &&
                      p.split("/").every((s) => s && s !== "." && s !== ".."),
                  )
                  .slice(-40)
              : [];
            open("files", entry.root, undefined, undefined, paths);
          } else if (entry.kind === "browser") {
            const url = entry.url ? checked(entry.url) : "";
            const env = entry.env ?? "personal";
            if (
              !["work", "personal"].includes(env) &&
              !preferences.environments.has(env)
            )
              continue;
            const existing = [...tabs.values()].find(
              (t) =>
                t.kind === "browser" &&
                !t.authorization &&
                t.url === url &&
                t.env === env,
            );
            if (existing) activate(existing);
            else open("browser", url, undefined, env);
          } else if (entry.kind === "manager" || entry.kind === "settings") {
            const existing = [...tabs.values()].find(
              (t) => t.kind === entry.kind,
            );
            if (existing) activate(existing);
            else open(entry.kind);
          } else continue;
          if (entry.active) selected = active;
        } catch {
          continue;
        }
      }
      previous = [];
      if (!disposed && tabs.has(selected)) activate(tabs.get(selected));
      else if (!disposed) emit();
    } finally {
      restoring = false;
    }
  }
  const panes = new Map();
  const { discover, shellName } = require("./shell-profiles.cjs");
  let profiles = [];
  function replacePane(node, id, next) {
    if (typeof node === "string") return node === id ? next : node;
    const a = replacePane(node.a, id, next),
      b = replacePane(node.b, id, next);
    return !a ? b : !b ? a : { ...node, a, b };
  }
  let browserId,
    revision = 0;
  const library = require("./migration.cjs").library(home);
  const marks = new Set();
  const ready = library
    .read()
    .then((rows) => {
      for (const r of rows) if (r.kind === "bookmark") marks.add(r.url);
      emit();
      return true;
    })
    .catch(() => false);
  async function record(kind, url, title, remove = false) {
    const u = URL.parse(url);
    if (
      !u ||
      !["http:", "https:"].includes(u.protocol) ||
      u.username ||
      u.password ||
      url.length > 8192 ||
      !(await ready)
    )
      return;
    if (
      !remove &&
      [
        ...u.searchParams.keys(),
        ...new URLSearchParams(u.hash.slice(1)).keys(),
      ].some((k) =>
        /^(code|access_token|refresh_token|id_token|token)$/i.test(k),
      )
    )
      return;
    if (kind === "history" && !remove) {
      await library.visit({ kind, url, title: title || u.hostname });
      revision++;
      emit();
      return;
    }
    await library.update((rows) => {
      const next = rows.filter((r) => r.kind !== kind || r.url !== url);
      if (!remove) next.unshift({ kind, url, title: title || u.hostname });
      return next;
    });
  }
  const unsubscribeLibrary = library.subscribe((rows) => {
    marks.clear();
    for (const r of rows) if (r.kind === "bookmark") marks.add(r.url);
    revision++;
    emit();
  });

  let pendingClose;
  function snapshot() {
    return {
      canRestore: previous.length > 0,
      pendingClose,
      active,
      browserId,
      engine: preferences.engine,
      tabs: Array.from(tabs.values(), (t) => {
        const w = t.view?.webContents;
        return {
          id: t.id,
          revision,
          manual: !!t.manual,
          authorization: !!t.authorization,
          marked: marks.has(t.url),
          finding: t.finding || false,
          matches: t.matches,
          zoom: w ? Math.round(w.getZoomFactor() * 100) : 100,
          kind: t.kind,
          groups: t.groups?.map(({ id, title, layout, shellName }) => ({
            shellName,
            id,
            title,
            layout,
          })),
          selected: t.selected,
          title:
            t.kind === "manager"
              ? msg("files")
              : t.kind === "settings"
                ? msg("settings")
                : t.kind === "terminal"
                  ? msg("terminal")
                  : t.kind === "browser" && !t.url
                    ? msg("newTab")
                    : t.title,
          restored: t.restored, requestFile:t.requestFile,
          env: t.env,
          envName: preferences.environments?.get(t.env),
          profiles:
            t.kind === "browser" && active === t.id && !t.url
              ? [...(preferences.environments ?? [])]
              : undefined,
          icon: t.icon,
          url: t.url,
          error: t.error,
          loading: w?.isLoadingMainFrame() ?? false,
          back: w?.navigationHistory.canGoBack() ?? false,
          forward: w?.navigationHistory.canGoForward() ?? false,
        };
      }),
    };
  }
  function emit() {
    if (!disposed && !win.isDestroyed())
      win.webContents.send("workspace-state", snapshot());
  }
  function detach(t) {
    if(t?.view) require("./browser-surface.cjs").release(t.view.webContents);
    t?.exitFull?.();
    t?.manager?.pause();
    if (t?.view && win.contentView.children.includes(t.view))
      win.contentView.removeChildView(t.view);
  }
  function terminalEvent(event) {
    if (disposed || win.isDestroyed()) return;
    for (const tab of panes.values()) {
      if (!tab.sessionId || tab.sessionId !== event.sessionId) continue;
      if (["data", "error", "exit"].includes(event.kind))
        win.webContents.send(
          "terminal-event",
          tab.id,
          event.kind,
          event.data,
          event.exitCode,
        );
      break;
    }
  }
  function terminal(t, action, value) {
    if (action === "write") {
      if (!t.ready || typeof value !== "string" || value.length > 65536)
        throw Error(msg("invalidTerminalInput"));
      return t.ready.then(() =>
        panes.get(t.id) !== t || active !== t.owner || tabs.get(active)?.selected !== t.group
          ? "inactive"
          : call("terminal.sessions.write", {
          sessionId: t.sessionId,
          data: value,
        }),
      );
    }
    const { cols, rows } = value ?? {};
    if (![cols, rows].every((n) => Number.isInteger(n) && n > 0 && n <= 4096))
      throw Error(msg("invalidTerminalSize"));
    if (!t.ready) {
      t.sessionId = crypto.randomUUID();
      t.ready = call("terminal.sessions.create", {
        sessionId: t.sessionId,
        cwd: t.cwd,
        shell: t.profile?.shell,
        cols,
        rows,
        persist: false,
        source: t.sourceAgentSessionId ? "agent" : "user",
      }).then(async (result) => {
        if (!panes.has(t.id)) return;
        const group = tabs.get(t.owner)?.groups.find((g) => g.id === t.group);
        if (!group) return;
        const actual = shellName(result.shell);
        const wsl = t.profile?.id.startsWith("wsl:");
        if (t.profile && actual !== (wsl ? "WSL" : t.profile.label)) {
          await call("terminal.sessions.close", { sessionId: t.sessionId });
          throw Error(msg("shellFailedToStartSelectAnother"));
        }
        t.agentReadable = true;
        t.onStarted?.();
        if (!group.shellName) {
          group.shellName = wsl ? t.profile.label : actual;
          group.profile = t.profile ?? {
            id: "default",
            label: actual,
            shell: result.shell,
          };
          if (!group.renamed) group.title = group.shellName;
          emit();
        }
      });
      t.ready.catch(() => t.onRemoved?.());
      return t.ready;
    }
    return t.ready.then(() =>
      call("terminal.sessions.resize", { sessionId: t.sessionId, cols, rows }),
    );
  }
  function destroy(t) {
    if(t.manual)agent.abandon(t);
    t.exitFull?.();
    if (t.files) void t.files("dispose-language");
    t.manager?.pause();
    if (t.kind === "terminal") {
      for (const pane of panes.values()) if (pane.owner === t.id) destroy(pane);
    }
    t.onRemoved?.();
    t.agentClosed?.(t.sessionId);
    if (t.owner) panes.delete(t.id);
    if (t.ready)
      t.closing = t.ready
        .catch(() => {})
        .then(() => call("terminal.sessions.close", { sessionId: t.sessionId }))
        .catch(() => {});
    const view = t.view;
    t.view = null;
    if (view?.webContents && !view.webContents.isDestroyed())
      view.webContents.close({ waitForBeforeUnload: false });
  }
  function activate(t) {
    if (t.kind === "browser") browserId = t.id;
    if (active !== t.id) {
      if (tabs.has(active)) tabs.get(active).shot = null;
      detach(tabs.get(active));
      active = t.id;
      win.webContents.focus();
    }
    emit();
  }
  function addGroup(t, cwd, profile) {
    const id = t.groups.length ? "group-" + ++serial : t.id;
    t.groups.push({
      id,
      title: profile?.label ?? msg("starting"),
      layout: id,
      cwd,
      profile,
    });
    t.selected = id;
    panes.set(id, { id, owner: t.id, group: id, cwd, profile });
  }
  function removeGroup(t, id) {
    if (t.groups.length === 1) return close(t);
    const index = t.groups.findIndex((g) => g.id === id);
    t.groups.splice(index, 1);
    for (const pane of panes.values()) if (pane.group === id) destroy(pane);
    if (t.selected === id)
      t.selected = t.groups[Math.min(index, t.groups.length - 1)].id;
    emit();
  }
  function removePane(pane) {
    const tab=tabs.get(pane.owner);
    const parent=tab?.groups.find(g=>g.id===pane.group);
    if(!parent || panes.get(pane.id)!==pane)return;
    if(parent.layout===pane.id)return removeGroup(tab,parent.id);
    parent.layout=replacePane(parent.layout,pane.id,null);
    destroy(pane);
    emit();
  }
  async function openAgentTerminal({owner, onClosed, cwd, title, profile, splitFromSessionId, splitDirection}) {
    if(disposed || pendingClose)throw Error("Workspace unavailable");
    let tab=[...tabs.values()].find(t=>t.kind==="terminal"), pane;
    if(splitFromSessionId){
      const base=[...panes.values()].find(p=>p.sessionId===splitFromSessionId && p.agentReadable);
      if(!base || !tab)throw Error("Missing split target");
      tab.selected=base.group;
      activate(tab);
      pane=panes.get(command("split",base.id,splitDirection));
      if(profile)pane.profile=profile;
      if(cwd)pane.cwd=cwd;
    }else{
      if(!tab)tab=open("terminal",cwd,profile);
      else {addGroup(tab,cwd,profile);activate(tab)}
      pane=panes.get(tab.selected);
      if(title){
        const group=tab.groups.find(g=>g.id===tab.selected);
        group.title=title;
        group.renamed=true;
      }
    }
    pane.sourceAgentSessionId=owner;
    pane.agentClosed=onClosed;
    let timer;
    try{
      await new Promise((resolve,reject)=>{
        pane.onStarted=resolve;
        pane.onRemoved=()=>reject(Error("Terminal did not start"));
        timer=setTimeout(pane.onRemoved,15000);
        emit();
      });
      if(panes.get(pane.id)!==pane)throw Error("Terminal closed");
      return pane.sessionId;
    }catch(error){removePane(pane);throw error}
    finally{clearTimeout(timer);delete pane.onStarted;delete pane.onRemoved}
  }
  function open(kind, target, profile, env = "personal", restored = []) {
    if(kind==="agent-terminal")return openAgentTerminal(target);
    if (kind === "manager") {
      const id = "manager-" + ++serial;
      const t = { id, kind, title: msg("files") };
      t.manager = require("./file-manager.cjs")(
        call,
        home,
        () => !disposed && active === id && tabs.has(id),
        () => win.webContents.send("directory-change", id), target, quote,
      );
      tabs.set(id, t);
      return activate(t);
    }
    if (kind === "files") {
      const root = require("node:path").normalize(target);
      const existing = [...tabs.values()].find(
        (t) => t.kind === "files" && t.root === root,
      );
      if (existing) {
        if(profile){existing.register(profile);existing.requestFile={key:profile,seq:++serial}}
        return activate(existing);
      }
      if(profile)restored=[profile];
      const known=new Map();
      const t = {
        id: "files-" + ++serial,
        kind,
        root,
        title: require("node:path").basename(root) || root,
        restored,
        documents: restored,
        register:key=>known.set(key,"file"),files: require("./project-files.cjs")(call,root,restored,known,async(file,kind,{op,path:key,name})=>{
          if(active!==t.id || tabs.get(active)!==t)throw Error(msg("folderChangedRefreshIt"));
          const path=require("node:path"),fs=require("node:fs/promises"),{clipboard,shell}=require("electron");
          const folder=kind==="folder"?file:path.dirname(file);
          if(op==="quote")return quote({path:file,name:path.basename(file)||file,kind:kind==="folder"?"directory":"file"});
          if(op==="copy")return clipboard.writeText(file);
          if(op==="relative")return clipboard.writeText(key);
          if(op==="reveal")return shell.showItemInFolder(file);
          if(op==="manager"){open("manager",{folder});return}
          if(op==="terminal"){open("terminal",folder);return}
          if((op==="rename"||op==="trash")&&(!key||t.documents.some(x=>x===key||x.startsWith(key+"/"))))throw Error(msg("closeFileFirst"));
          if(op==="trash"){await call("files.move_to_trash",{storageRoot:path.join(home,"file-manager"),paths:[file]});return}
          if(typeof name!=="string"||!name.trim()||/[\/\\:\0]/.test(name)||[".",".."].includes(name)|| (process.platform==="win32"&&(/[<>?"|*]|[. ]$/.test(name)||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name))))throw Error(msg("invalidName"));
          if(op==="rename"){
            const dest=path.join(path.dirname(file),name);
            try{await fs.lstat(dest);throw Error(msg("invalidName"))}catch(e){if(e.code!=="ENOENT")throw e}
            await fs.rename(file,dest);
          }else if(kind==="folder"&&["newFile","newFolder"].includes(op)){
            await call(op==="newFile"?"files.create_file":"files.create_folder",{parentPath:file,name});
          }else throw Error(msg("unsupportedOperation"));
        }),
      };
      tabs.set(t.id, t);
      return activate(t);
    }
    if (kind === "terminal") {
      const existing = [...tabs.values()].find((t) => t.kind === "terminal");
      if (existing) {
        if (
          profile ||
          existing.groups.find((g) => g.id === existing.selected)?.cwd !==
            target
        ) {
          const same = existing.groups.find(
            (g) =>
              g.cwd === target && (!profile || g.profile?.id === profile.id),
          );
          if (same) existing.selected = same.id;
          else addGroup(existing, target, profile);
        }
        return activate(existing);
      }
    }
    if (kind === "settings" && tabs.has("settings"))
      return activate(tabs.get("settings"));
    const id =
      kind === "settings"
        ? "settings"
        : (kind === "terminal" ? "term-" : "web-") + ++serial;
    if (kind === "settings") onSettings(true);
    const t = {
      id,
      kind,
      env: kind === "browser" ? env : undefined,
      cwd: kind === "terminal" ? target : undefined,
      title:
        kind === "settings"
          ? msg("settings")
          : kind === "terminal"
            ? msg("terminal")
            : msg("newTab"),
      url: "",
      error: "",
    };
    if (kind === "terminal") {
      t.groups = [];

      addGroup(t, target, profile);
    }
    tabs.set(id, t);
    activate(t);
    if (kind === "browser" && target) navigate(t, target);
    return t;
  }
  win.on("close", (event) => {
    const dirty = [...tabs.values()].filter((t) => t.dirty);
    if (!dirty.length) {
      remember();
      return;
    }
    event.preventDefault();
    pendingClose = {
      id: dirty[0].id,
      all: true,
      names: dirty.map((t) => t.dirty).join(", "),
    };
    activate(dirty[0]);
    emit();
  });
  function close(t) {
    if (t.dirty) {
      pendingClose = { id: t.id, names: t.dirty };
      activate(t);
      emit();
      return;
    }
    detach(t);
    tabs.delete(t.id);
    destroy(t);
    if (t.kind === "settings") onSettings(false);
    if (!tabs.size) {
      win.close();
      return;
    }
    const remaining = [...tabs.values()];
    if (browserId === t.id)
      browserId = remaining.findLast((x) => x.kind === "browser")?.id;
    if (t.id === active)
      activate(
        (t.kind === "browser" && tabs.get(browserId)) || remaining.at(-1),
      );
    else emit();
  }
  function keys(e, input) {
    if (
      input.type !== "keyDown" ||
      !(process.platform === "darwin" ? input.meta : input.control) ||
      input.alt
    )
      return;
    const key = input.key.toLowerCase(),
      t = tabs.get(active);
    if (!t) return;
    if (
      t.kind === "browser" &&
      t.view &&
      ["f", "=", "+", "-", "0"].includes(key)
    ) {
      if (key === "f") {
        t.finding = true;
        win.webContents.focus();
        emit();
      } else command("zoom", t.id, key === "0" ? 0 : key === "-" ? -1 : 1);
    } else if (key === "t") open("browser", undefined, undefined, t.env);
    else if (key === "w") close(t);
    else if (key === "tab") {
      const list = [...tabs.values()];
      activate(
        list[
          (list.indexOf(t) + (input.shift ? -1 : 1) + list.length) % list.length
        ],
      );
    } else if (key === "l" && t.kind === "browser") {
      win.webContents.focus();
      win.webContents.send("focus-address");
    } else return;
    e.preventDefault();
  }
  function create(t) {
    let partition = partitions.get(t.env);
    if (!partition) {
      partition = session.fromPartition(
        t.env === "work"
          ? "persist:lyra-work"
          : t.env === "temporary"
            ? tempName
            : preferences.environments?.has(t.env)
              ? "persist:lyra-" + t.env
              : "persist:lyra-browsing",
      );
      partitions.set(t.env, partition);
      const canFullscreen = (w, p) =>
        p === "fullscreen" && !!w && tabs.get(active)?.view?.webContents === w;
      partition.setPermissionRequestHandler((w, p, cb) =>
        cb(canFullscreen(w, p)),
      );
      partition.setPermissionCheckHandler(canFullscreen);
      partition.on("will-download", downloads.capture);
    }
    const view = new WebContentsView({
      webPreferences: {
        session: partition,
        disableHtmlFullscreenWindowResize: true,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        allowRunningInsecureContent: false,
      },
    });
    t.view = view;
    const w = view.webContents;
    w.on("context-menu", (_, params) => browserMenu(t,params));
    const live = () => !disposed && t.view === view && !w.isDestroyed();
    // Fullscreen belongs to Chromium's document. The workspace always owns the viewport.
    const leave = () => {
      if (!t.full || !live()) return;
      t.full = false;
      void w
        .executeJavaScript(
          "document.fullscreenElement && document.exitFullscreen()",
        )
        .catch(() => {});
    };
    t.exitFull = leave;
    w.on("enter-html-full-screen", () => {
      t.full = true;
      if (active !== t.id) leave();
    });
    w.on("leave-html-full-screen", () => {
      t.full = false;
    });
    w.on("before-input-event", (_, input) => {
      if (t.full && input.type === "keyDown" && input.key === "Escape") leave();
    });
    w.on("did-navigate", () => {
      t.full = false;
      t.icon = undefined;
      t.iconURL = undefined;
    });
    w.on("page-favicon-updated", async (_, urls) => {
      const url = urls.find((x) => /^https?:/i.test(x) && x.length <= 4096);
      if (!url || !live() || t.iconURL === url) return;
      t.iconURL = url;
      try {
        const response = await partition.fetch(checked(url), {
          credentials: "omit",
          redirect: "error",
          signal: AbortSignal.timeout(4000),
        });
        if (!response.ok || !response.body) return;
        const chunks = [];
        let size = 0;
        for await (const chunk of response.body) {
          size += chunk.length;
          if (size > 262144) return;
          chunks.push(chunk);
        }
        if (!live() || t.iconURL !== url) return;
        const image = require("electron").nativeImage.createFromBuffer(
          Buffer.concat(chunks),
        );
        if (!image.isEmpty()) {
          t.icon = image.resize({ width: 32, height: 32 }).toDataURL();
          emit();
        }
      } catch {
        if (live() && t.iconURL === url) t.iconURL = undefined;
      }
    });
    w.setWindowOpenHandler(({ url }) => {
      try {
        const target = checked(url);
        if (live() && active === t.id) {
          open("browser", target, undefined, t.env);
        }
      } catch {}
      return { action: "deny" };
    });
    for (const event of ["will-navigate", "will-redirect"])
      w.on(event, (e, url) => {
        try {
          checked(e.url ?? url);
        } catch {
          e.preventDefault();
        }
      });
    w.on("before-input-event", keys);
    w.on("found-in-page", (_, r) => {
      if (live() && t.finding && r.requestId === t.searchId) {
        t.matches = r.activeMatchOrdinal + "/" + r.matches;
        emit();
      }
    });
    w.on("did-navigate", () => {
      t.finding = false;
      t.matches = "";
    });
    const visit = () => {
      if (!live()) return;
      const url = w.getURL();
      if (t.env === "temporary" || t.authorization || url === t.lastVisit)
        return;
      t.lastVisit = url;
      void record("history", url, w.getTitle()).catch(() => {
        t.lastVisit = "";
        console.warn(msg("libraryError"));
      });
    };
    w.on("did-finish-load", visit);
    w.on("did-navigate-in-page", (_, url, main) => {
      if (main) visit();
    });

    for (const event of [
      "did-navigate",
      "did-navigate-in-page",
      "did-stop-loading",
      "page-title-updated",
      "did-start-loading",
    ])
      w.on(event, () => {
        if (!live()) return;
        const current = w.getURL();
        if (/^https?:/i.test(current)) {
          t.url = current;
          t.title = w.getTitle().slice(0, 100) || new URL(current).hostname;
        }
        emit();
      });
    function fail(reason) {
      if (!live()) return;
      t.navigationError = reason;
      detach(t);
      destroy(t);
      t.error = msg("pageFailedToLoadCheckAddress");
      emit();
    }
    w.on("render-process-gone", (_, details)=>fail(details.reason));
    w.on("did-fail-load", (_e, code, _desc, _url, main) => {
      if (main && code !== -3) fail(_desc+" ("+code+")");
    });
    return w;
  }
  function navigate(t, url, agent = false) {
    if (
      t.busy ||
      (!["personal", "work", "temporary"].includes(t.env) &&
        !preferences.environments.has(t.env))
    )
      throw Error(msg("unsupportedOperation"));
    const w = t.view?.webContents ?? create(t);
    t.url = url;
    t.title = new URL(url).hostname;
    t.error = "";
    t.navigationError = "";
    t.navigation = agent
      ? require("./workspace-agent.cjs").loadDocument(w, url)
      : w.loadURL(url).then(() => true, () => false);
    emit();
  }
  async function capture(id) {
    const t = tabs.get(id);
    if (active !== id || !t?.view) return;
    const w = t.view.webContents;
    const current = () =>
      !w.isDestroyed() && active === id && t.view?.webContents === w;
    if (t.painting) return t.painting;
    const throttled = w.getBackgroundThrottling();
    t.painting = (async () => {
      for (const wait of [0, 40, 80, 160, 250, 400]) {
        if (!current()) return;
        if (wait) {
          if (throttled && wait === 40) w.setBackgroundThrottling(false);
          w.invalidate();
          await new Promise((resolve) => setTimeout(resolve, wait));
          if (!current()) return;
        }
        try {
          const img = await w.capturePage(undefined, {
            stayHidden: true,
            stayAwake: true,
          });
          if (current() && !img.isEmpty()) return img;
        } catch {
          /* A newly attached surface can need one more compositor frame. */
        }
      }
    })().finally(() => {
      if (!w.isDestroyed() && throttled && !w.getBackgroundThrottling())
        w.setBackgroundThrottling(true);
      t.painting = undefined;
    });
    return t.painting;
  }
  const agent=require("./workspace-agent.cjs").attach({manualControl,call,tabs,active:()=>active,win,activate,close,navigate,disposed:()=>disposed,pending:()=>pendingClose});
  win.once("closed",()=>agent.abandon());
  function manualControl(t,enabled){
    if(!t.view || t.id!==active || t.authorization)return;
    if(enabled)require("./browser-surface.cjs").release(t.view.webContents);
    t.manual=enabled;
    t.controlEpoch=(t.controlEpoch||0)+1;
    emit();
  }
  function browserMenu(t, params) {
    const {Menu,clipboard}=require("electron");
    const w=t.view?.webContents;
    const url=w?.getURL() || t.url;
    const title=w?.getTitle() || t.title;
    const items=[];
    const add=(key,fn,enabled=true)=>items.push({label:msg(key),enabled,click:()=>{
      if(tabs.get(t.id)!==t || (w && (w.isDestroyed() || w.getURL()!==url))) return;
      Promise.resolve().then(fn).catch(()=>{});
    }});
    const sep=()=>items.push({type:"separator"});
    const safe=s=>{try{return checked(s)}catch{return ""}};
    const copy=s=>clipboard.writeText(s);
    const openUrl=s=>open("browser",s,null,t.env);
    const selected=params?.inputFieldType==="password"?"":params?.selectionText?.trim();
    const link=safe(params?.linkURL), src=safe(params?.srcURL);
    const cite=(kind,text,extra={})=>quote({name:(text||title||url).slice(0,80),pageTitle:title,tabTitle:title,tabId:agent.citationId(t),pageUrl:url,excerptKind:kind,quotedText:text||title,...extra});
    if(safe(url)&&agent.citationId(t)){
      if(selected)add("quoteSelection",()=>cite("selection",selected,{frameUrl:safe(params.frameURL)}));
      if(link)add("quoteLink",()=>cite("link",params.linkText||link,{linkUrl:link}));
      if(src)add("quoteMedia",()=>cite("link",src,{srcUrl:src,mediaType:params.mediaType}));
      add("quotePage",()=>cite("page",title));
      sep();
    }
    if(params){
      if(params.isEditable){
        for(const [label,op,flag] of [["refUndo","undo","canUndo"],["refRedo","redo","canRedo"],["refCut","cut","canCut"],["copy","copy","canCopy"],["refPaste","paste","canPaste"]])
          add(label,()=>w[op](),!!params.editFlags[flag]);
      }else if(selected)add("copy",()=>w.copy());
      add("refSelectAll",()=>w.selectAll());
      if(selected&&!t.authorization)add("searchSelected",()=>openUrl(engines[preferences.engine] + encodeURIComponent(selected.slice(0,2000))));
      if(link){
        sep();add("newLinkTab",()=>openUrl(link));add("copyLinkUrl",()=>copy(link));add("saveLinkAs",()=>w.downloadURL(link));
      }
      if(params.hasImageContents)add("copyMedia",()=>w.copyImageAt(params.x,params.y));
      if(src){add("copyMediaUrl",()=>copy(src));add("saveMedia",()=>w.downloadURL(src))}
      sep();
      add("back",()=>w.navigationHistory.goBack(),w.navigationHistory.canGoBack());
      add("forward",()=>w.navigationHistory.goForward(),w.navigationHistory.canGoForward());
      add("refPrint",()=>w.print());
    }
    if(w)add("refresh",()=>w.reload());
    if(safe(url)&&!t.authorization){
      add("copyPageUrl",()=>copy(url));
      add(marks.has(url)?"unmarkPage":"markPage",()=>command("mark",t.id));
    }
    if(!params){
      if(!t.authorization)add("tabDuplicate",()=>openUrl(safe(url)||undefined));
      if(w)add(w.isAudioMuted()?"tabUnmute":"tabMute",()=>w.setAudioMuted(!w.isAudioMuted()));
      const pages=[...tabs.values()].filter(x=>x.kind==="browser");
      const others=pages.filter(x=>x!==t&&!x.authorization),right=pages.slice(pages.indexOf(t)+1).filter(x=>!x.authorization);
      sep();add("close",()=>close(t));
      add("tabOthers",()=>others.forEach(close),!!others.length);
      add("tabAfter",()=>right.forEach(close),!!right.length);
    }
    Menu.buildFromTemplate(items).popup({window:win});
  }
  function command(action, id, value) {
    if(action==="quote-page"){
      const page=tabs.get(id);
      if(page?.kind!=="browser"||!agent.citationId(page)||!page.url||page.url!==value)throw Error(msg("invalidWebAddress"));
      return quote({name:page.title||page.url,tabTitle:page.title,tabId:agent.citationId(page),pageUrl:checked(page.url),pageTitle:page.title,quotedText:page.title});
    }
    if(action==="browser-menu" && tabs.get(id)?.kind==="browser")return browserMenu(tabs.get(id));
    if(action==="quote-pane"){
      const pane=panes.get(id),group=tabs.get(active)?.groups?.find(g=>g.id===pane?.group);
      if(!group||!pane?.sessionId||typeof value!=="string")throw Error(msg("terminalSessionMissing"));
      return quote({name:group.title,tabTitle:group.title,pageTitle:group.title,tabId:pane.sessionId,pageUrl:"lyra://terminal/"+pane.sessionId,sourceKind:"terminal-tab",quotedText:value.slice(-4096)});
    }
    if (action === "download-settings") {
      if (
        tabs.get(active)?.kind !== "settings" ||
        !["settings", "directory", "limit"].includes(value?.op)
      )
        throw Error(msg("unsupportedOperation"));
      return downloads
        .command(value)
        .then(() => downloads.command({ op: "settings" }));
    }
    if (action === "browser-library" && tabs.get(active)?.kind === "browser") {
      return require("./migration.cjs")
        .library(home)
        .read()
        .then((rows) =>
          rows
            .filter(
              (r) =>
                r.kind === value.kind &&
                [r.title, r.url].some((v) =>
                  v.toLowerCase().includes(value.query.toLowerCase()),
                ),
            )
            .slice(0, value.limit),
        );
    }
    if (action === "engine") return preferences.change(value).then(emit);
    if (action === "builder-frame") {
      const builder = require("./builder.cjs"), t=tabs.get(id), origin=tabs.get(active);
      if(!builder.eligible(origin)||!builder.eligible(t)||origin.env!==t.env||win.isMinimized()||t.capturing)return;
      t.capturing=true;
      return builder.snapshot(t,win,()=>active===id).finally(()=>{t.capturing=false});
    }
    if (action === "backdrop" || action === "capture-page") {
      const t = tabs.get(id);
      if (t?.authorization && action === "capture-page")
        throw Error(msg("unsupportedOperation"));
      return capture(id).then((img) => {
        if (!img || active !== id || tabs.get(id) !== t) {
          if (action === "capture-page") throw Error(msg("fileInvalid"));
          return;
        }
        if (action === "backdrop")
          return "data:image/jpeg;base64," + img.toJPEG(85).toString("base64");
        t.shot = img;
        return img.toDataURL();
      });
    }
    if (action === "overlay") {
      const tab = tabs.get(id);
      if (tab?.kind === "browser" && tab.view && (active === id || value === 0))
        {tab.overlayHidden=value===1;tab.view.setVisible(!tab.overlayHidden);}
      return;
    }
    if (action === "manager") return open("manager");
    if (action === "terminal") {
      const cwd = require("node:os").homedir();
      const t = [...tabs.values()].find((t) => t.kind === "terminal");
      if (!t) return open("terminal", cwd);
      addGroup(t, cwd);
      return activate(t);
    }
    if (action === "state") return snapshot();
    if (action === "restore-workspace") return restore();
    if (action === "new")
      return open("browser", undefined, undefined, tabs.get(active)?.env);
    if (action === "settings") return open("settings");
    if (
      [
        "select-group",
        "close-group",
        "new-terminal",
        "shell-profiles",
        "rename-group",
      ].includes(action)
    ) {
      const tab = tabs.get(active);
      const group = tab?.groups?.find((g) => g.id === id);
      if (!group) throw Error(msg("terminalSessionMissing"));
      if (action === "close-group") return removeGroup(tab, id);
      if (action === "shell-profiles") {
        return discover().then((items) => {
          profiles = items;
          return items.map(({ id, label }) => ({ id, label }));
        });
      }
      if (action === "rename-group") {
        if (
          typeof value !== "string" ||
          value.length > 80 ||
          /[\x00-\x1f]/.test(value)
        )
          throw Error(msg("invalidNameLabel"));
        group.renamed = !!value.trim();
        group.title =
          value.trim() ||
          group.shellName ||
          group.profile?.label ||
          msg("starting");
      } else if (action === "new-terminal") {
        const profile = profiles.find((p) => p.id === value);
        if (!profile) throw Error(msg("selectAnInstalledShell"));
        addGroup(tab, group.cwd, profile);
      } else tab.selected = id;
      return emit();
    }
    if (["split", "close-pane", "write", "resize"].includes(action)) {
      const pane = panes.get(id);
      const tab = tabs.get(active);
      // Queued xterm events belong to the previous surface. Never retarget input.
      if (!pane || pane.owner !== active || tab?.selected !== pane.group) {
        if (action === "resize") return;
        if (action === "write") return "inactive";
        throw Error(msg("terminalIsInactive"));
      }
      const parent = tab.groups.find((g) => g.id === pane.group);
      if (action === "close-pane") {
        return removePane(pane);
      }
      if (action === "split") {
        if (value !== "horizontal" && value !== "vertical")
          throw Error(msg("invalidSplitDirection"));
        const next = "pane-" + ++serial;
        panes.set(next, {
          id: next,
          owner: active,
          group: pane.group,
          profile: parent.profile,
          cwd: pane.cwd,
        });
        parent.layout = replacePane(parent.layout, id, {
          orientation: value,
          a: id,
          b: next,
          key: next,
        });
        emit();
        return next;
      }
      return terminal(pane, action, value);
    }
    const t = tabs.get(id);
    if (!t) return;
    if (
      action === "file-dirty" &&
      (t.kind === "files" || t.kind === "manager")
    ) {
      t.dirty = typeof value === "string" ? value.slice(0, 2048) : "";
      return;
    }
    if (action === "resolve-close" && pendingClose?.id === id) {
      const request = pendingClose;
      pendingClose = undefined;
      if (value !== 1) return emit();
      if (request.all) {
        for (const item of tabs.values()) item.dirty = "";
        return win.close();
      }
      t.dirty = "";
      return close(t);
    }
    if (action === "select") return activate(t);
    if (action === "close") return close(t);
    if (t.manager && t.id === active && action === "manage")
      return t.manager.run(value);
    if (t.kind === "files" && action === "file-tabs" && Array.isArray(value)) {
      t.documents = value
        .filter((p) => typeof p === "string" && p.length < 4096)
        .slice(-40);
      return;
    }
    if (t.kind === "files" && action === "end-language")
      return t.files(action, value);
    if(t.kind==="files" && t.id===active && action==="quote-git"){
      if(!["show","diff"].includes(value?.op))throw Error(msg("unsupportedOperation"));
      return t.files("git-tools",value).then(diff=>{
        if(tabs.get(active)!==t)throw Error(msg("folderChangedRefreshIt"));
        const name="Git · "+(value.op==="show"?value.hash:value.scope+" "+value.path);
        quote({name,path:t.root,kind:"directory",preview:name+"\n"+String(diff).slice(0,2048)});
      });
    }
    if (t.kind === "files" && t.id === active) return t.files(action, value);
    if (t.id !== active || t.kind !== "browser") return;
    if (action === "library-open")
      return open(
        "browser",
        destination(value, preferences.engine),
        undefined,
        t.env,
      );
    if (action === "download-tools") return downloads.command(value);
    const w = t.view?.webContents;
    switch (action) {
      case "env-create":
      case "env-rename":
      case "env-delete": {
        if (w || t.url || t.busy) throw Error(msg("unsupportedOperation"));
        const old = t.env;
        if (
          action === "env-delete" &&
          [...tabs.values()].some((other) => other !== t && other.env === old)
        )
          throw Error(msg("envInUse"));
        t.busy = true;
        return preferences
          .editProfile(action, old, value, async (key) => {
            const s = session.fromPartition("persist:lyra-" + key);
            await s.clearData();
            await s.clearCache();
          })
          .then((key) => {
            if (!t.url && t.env === old) t.env = key;
            if (!disposed) emit();
          })
          .finally(() => {
            t.busy = false;
          });
      }
      case "site-values":
      case "site-fill": return (async()=>{
        const epoch=t.controlEpoch;
        const current=()=>w && t.manual && epoch===t.controlEpoch && t.id===active && !t.authorization &&
          t.view?.webContents===w && !w.isDestroyed() && w.getURL()===value?.url && /^https:\/\//.test(value.url);
        if(!current())throw Error(msg("siteChanged"));
        if(action==="site-values")return vault.manage({action:"list"});
        const origin=new URL(value.url).origin;
        const frame=w.mainFrame;
        let changed=false;
        const stale=()=>{changed=true};
        w.on("did-start-navigation",stale);
        try{
          await vault.fillSite(value.id,origin,()=>current()&&!changed&&frame===w.mainFrame,async text=>{
            const ok=await w.executeJavaScriptInIsolatedWorld(1008,[{code:`(()=>{
              if(location.origin!==${JSON.stringify(origin)}||window!==top)return false;
              const n=document.activeElement;
              if(!(n instanceof HTMLInputElement)||n.type!=="password"||n.disabled||n.readOnly||n.value||
                n.autocomplete==="new-password"||!n.checkVisibility({opacityProperty:true,visibilityProperty:true}))return false;
              const r=n.getBoundingClientRect();
              if(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)!==n)return false;
              n.value=${JSON.stringify(text)};
              n.dispatchEvent(new Event("input",{bubbles:true}));
              n.dispatchEvent(new Event("change",{bubbles:true}));
              return true;
            })()`}]).catch(()=>false);
            if(!ok)throw Error(msg("focusPassword"));
          });
        }finally{w.off("did-start-navigation",stale)}
      })();
      case "manual-start":
      case "manual-end":
      case "clear-site": return (async()=>{
        const target = typeof value === "object" && value ? value.url : value;
        const confirmed = typeof value === "object" && value ? value.confirmed === true : false;
        if (!w || t.authorization || !/^https?:/.test(w.getURL()) || w.getURL() !== target)
          throw Error(msg("siteChanged"));
        if(action !== "clear-site"){
          if(action==="manual-end")return agent.releaseManual(t);
          manualControl(t,true);
          return;
        }
        const origin = new URL(target).origin;
        if(!confirmed){
          const {response} = await require("electron").dialog.showMessageBox(win,{
            type:"warning", title:msg("clearSite"), message:origin, detail:msg("clearSiteDetail"),
            buttons:[msg("cancel"),msg("clearSite")],defaultId:0,cancelId:0,noLink:true
          });
          if(response!==1)return;
        }
        if(t.id!==active||w.isDestroyed()||t.view?.webContents!==w||w.getURL()!==target)
          throw Error(msg("siteChanged"));
        await w.session.clearStorageData({origin,storages:["cookies","localstorage","indexdb","cachestorage","serviceworkers"]});
        if(!w.isDestroyed() && w.getURL()===target) w.reload();
        return;
      })();
      case "environment":
        if (
          !t.busy &&
          !w &&
          !t.url &&
          (["personal", "work", "temporary"].includes(value) ||
            preferences.environments.has(value))
        ) {
          t.env = value;
          emit();
        }
        return;
      case "release-shot":
        t.shot = null;
        return;
      case "copy-shot":
        if (t.shot) require("electron").clipboard.writeImage(t.shot);
        return;
      case "save-shot":
        return (async () => {
          const shot = t.shot;
          if (!shot) return;
          const result = await require("electron").dialog.showSaveDialog(win, {
            defaultPath: "Lyra-" + Date.now() + ".png",
            filters: [{ name: "PNG", extensions: ["png"] }],
          });
          if (!result.canceled && result.filePath)
            await fs.writeFile(result.filePath, shot.toPNG());
          return;
        })();
      case "mark":
        if (w)
          return record(
            "bookmark",
            w.getURL(),
            w.getTitle(),
            marks.has(w.getURL()),
          );
        return;
      case "remove-history":
      case "remove-bookmark":
        return record(action.slice(7), value, "", true);
      case "zoom":
        if (w && [-1, 0, 1].includes(value)) {
          w.setZoomFactor(
            value
              ? Math.min(
                  3,
                  Math.max(
                    0.5,
                    Math.round((w.getZoomFactor() + value * 0.1) * 10) / 10,
                  ),
                )
              : 1,
          );
          emit();
        }
        return;
      case "find-open":
        t.finding = true;
        win.webContents.focus();
        emit();
        return;
      case "find-close":
        t.finding = false;
        t.matches = "";
        w?.stopFindInPage("clearSelection");
        emit();
        return;
      case "find":
      case "find-next":
      case "find-back":
        if (!w || !t.finding || typeof value !== "string") return;
        if (value)
          t.searchId = w.findInPage(value, {
            forward: action !== "find-back",
            findNext: action === "find",
          });
        else {
          w.stopFindInPage("clearSelection");
          t.matches = "";
          emit();
        }
        return;
      case "navigate":
        t.authorization = false;
        return navigate(t, destination(value, preferences.engine));
      case "home":
        t.shot = null;
        t.finding = false;
        t.lastVisit = "";
        detach(t);
        destroy(t);
        if(t.manual)agent.abandon(t);
        t.manual=false;
        t.url = "";
        t.title = msg("newTab");
        t.error = "";
        emit();
        break;
      case "back":
        if (w?.navigationHistory.canGoBack()) w.navigationHistory.goBack();
        break;
      case "forward":
        if (w?.navigationHistory.canGoForward())
          w.navigationHistory.goForward();
        break;
      case "reload":
        if (w) w.reload();
        else if (t.url) navigate(t, t.url);
        break;
      case "stop":
        w?.stop();
        break;
      case "layout": {
        if (!w) return;
        if (value === null) return detach(t);
        if (
          !value ||
          ![value.x, value.y, value.width, value.height].every(Number.isFinite)
        )
          return;
        const [width, height] = win.getContentSize(),
          x = Math.ceil(value.x),
          y = Math.ceil(value.y);
        const right = Math.min(width, Math.floor(value.x + value.width)),
          bottom = Math.min(height, Math.floor(value.y + value.height));
        if (x < 0 || y < 48 || right <= x || bottom <= y) return detach(t);
        t.view.setBounds({ x, y, width: right - x, height: bottom - y });
        if (!win.contentView.children.includes(t.view))
          win.contentView.addChildView(t.view);
        break;
      }
      default:
        throw Error(msg("unsupportedTabAction"));
    }
  }
  win.webContents.on("before-input-event", keys);
  win.once("closed", () => {
    disposed = true;
    for (const t of tabs.values()) destroy(t);
    tabs.clear();
    unsubscribeLibrary();
    for (const [env, s] of partitions) {
      s.off("will-download", downloads.capture);
      s.setPermissionRequestHandler(null);
      s.setPermissionCheckHandler(null);
      if (env === "temporary") void s.clearStorageData().catch(() => {});
    }
  });
  return {
    open,
    agent,
    openAuthorization(url) {
      const t = open("browser");
      t.authorization = true;
      navigate(t, checked(url));
      return () => {
        if (disposed || !tabs.has(t.id) || !t.authorization) return;
        if (active === t.id && tabs.has("settings"))
          activate(tabs.get("settings"));
        close(t);
      };
    },
    command,
    terminalEvent,
    async closeAgentTerminal(owner,id){
      const pane=[...panes.values()].find(p=>p.sessionId===id && p.sourceAgentSessionId===owner);
      if(!pane)throw Error("Unknown owned pane");
      removePane(pane);
      await pane.closing;
    },
    terminalPanes(owner) {
      return [...panes.values()].filter(p => p.sessionId && p.agentReadable).map(p => {
        const group = tabs.get(p.owner)?.groups.find(g => g.id === p.group);
        return { type: "ui", readOnly: !owner || p.sourceAgentSessionId!==owner, sessionId: p.sessionId, paneId: p.id,
          terminalTabId: p.owner, title: group?.title || group?.shellName || "Terminal" };
      });
    },
    refreshLabels: emit,
    patch: (e) => tabs.get(active)?.manager?.patch(e),
  };
}
module.exports = { workspace, destination, browserPreferences };
