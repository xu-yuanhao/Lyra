const { msg, locale, publicMessages } = require("./locale.cjs");
const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  nativeTheme,
  Notification,
  safeStorage,
  session,
} = require("electron");
const path = require("node:path"),
  fs = require("node:fs/promises"),
  { pathToFileURL } = require("node:url");
const { connect } = require("./runtime.cjs"),
  { providers } = require("./providers.cjs"),
  { chatService } = require("./chat.cjs");
const testing = !app.isPackaged && process.argv.includes("--self-test");
const home = testing
  ? path.join(__dirname, "probe-" + crypto.randomUUID())
  : path.join(app.getPath("appData"), "LyraNext");
app.setPath("userData", home);
if (process.platform === "win32")
  app.setAppUserModelId(app.isPackaged ? "com.lyra.desktop" : process.execPath);
if (!app.requestSingleInstanceLock()) app.quit();
else
  app
    .whenReady()
    .then(start)
    .catch((error) => {
      if (testing) console.error(error);
      if (!testing)
        dialog.showErrorBox("Lyra", msg("startupFailedCheckLyradAndThe"));
      app.exit(1);
    });
let chat, settings, controller, connection;
function focus(w) {
  if (w.isMinimized()) w.restore();
  if (!w.isVisible() && !testing) w.show();
  w.focus();
}
app.on("second-instance", () => {
  if (chat) focus(chat);
});
app.on("window-all-closed", () => app.quit());
let flushing, inbox, systemNotices, dotProactive;
app.on("before-quit", (event) => {
  if (!connection) return;
  event.preventDefault();
  controller?.abort();
  flushing ??= connection
    .call("agent.session.flush")
    .catch(() => {
      if (!testing)
        dialog.showErrorBox("Lyra", msg("couldNotConfirmThatRecentChats"));
    })
    .then(() => dotProactive?.drain())
    .then(() => inbox?.drain())
    .finally(() => {
      systemNotices?.dispose();
      connection.close();
      connection = null;
      app.quit();
    });
});
function url(name) {
  return pathToFileURL(path.join(__dirname, "dist", name + ".html")).href;
}
const themePath = path.join(home, "theme.json");
const defaultTheme = "light";
let selectedTheme = defaultTheme;
const themeSource = value => ({lagoon:"light",lagoonDark:"dark",neutralLight:"light",neutralDark:"dark"})[value] ?? value;
const validTheme = (value) => ["lagoon","lagoonDark","dark","light","neutralLight","neutralDark","system"].includes(value);
function overlay() {
  return {
    height: 48,
    color: "#00000000",
    symbolColor: nativeTheme.shouldUseDarkColors ? "#ffffff" : "#000000",
  };
}
function syncChrome() {
  if (!["win32", "linux"].includes(process.platform)) return;
  for (const w of [chat, settings])
    if (w && !w.isDestroyed()) w.setTitleBarOverlay(overlay());
}
async function loadTheme() {
  let value = defaultTheme;
  try {
    const saved = JSON.parse(await fs.readFile(themePath, "utf8"));
    if (validTheme(saved)) value = saved;
  } catch (e) {
    if (e.code !== "ENOENT" && !(e instanceof SyntaxError)) throw e;
  }
  selectedTheme=value;
  nativeTheme.themeSource = themeSource(value);
  nativeTheme.on("updated", syncChrome);
}
let writing = false;
async function saveTheme(value) {
  if (!validTheme(value) || writing)
    throw Error(msg("invalidThemeOrSaveInProgress"));
  writing = true;
  try {
    await fs.writeFile(themePath + ".tmp", JSON.stringify(value));
    await fs.rename(themePath + ".tmp", themePath);
    selectedTheme=value;
    nativeTheme.themeSource = themeSource(value);
    for(const w of [chat,settings]) if(w&&!w.isDestroyed())w.webContents.send("lyra-theme",value);
    syncChrome();
    return value;
  } finally {
    writing = false;
  }
}
const nativeGlass = require("./native-glass.cjs").nativeGlassOptions();
function make(name) {
  const isChat = name === "index";
  const w = new BrowserWindow({
    ...(["win32", "linux"].includes(process.platform)
      ? {
          titleBarStyle: "hidden",
          titleBarOverlay: overlay(),
        }
      : {}),
    ...(nativeGlass ?? {}),
    width: isChat ? 1120 : 1040,
    height: isChat ? 780 : 740,
    minWidth: 420,
    minHeight: 480,
    show: !testing,
    autoHideMenuBar: true,
    title: "Lyra",
    webPreferences: {
      additionalArguments: [
        ...(locale.language === "en" ? ["--lyra-en"] : []),
        ...(nativeGlass ? ["--lyra-native-glass"] : []),
        "--lyra-theme="+selectedTheme,
      ],
      backgroundThrottling: !testing,
      preload: path.join(__dirname, name + ".preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  w.removeMenu();
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("will-navigate", (e) => e.preventDefault());
  w.loadURL(url(name));
  return w;
}
let quoteToChat;
let workspace, browserPreferences, protectedValues;
function showWorkspace(kind, target, profile) {
  openWorkspace(kind,target,profile);
}
function openWorkspace(kind, target, profile, environment) {
  if (!settings) {
    settings = make("settings");
    workspace = require("./workspace.cjs").workspace(
      settings,
      (enabled) => {
        controller?.abort();
        controller = enabled ? new AbortController() : null;
      },
      connection.call,
      home,
      browserPreferences, protectedValues, (ref) => quoteToChat(ref),
    );
    settings.once("closed", () => {
      controller?.abort();
      controller = null;
      workspace = null;
      settings = null;
    });
  } else focus(settings);
  return workspace.open(kind, target, profile, environment);
}
function handle(name, fn, config = false) {
  ipcMain.handle(name, async (e, ...args) => {
    const w = config ? settings : chat;
    if (
      !w ||
      e.sender !== w.webContents ||
      !e.senderFrame ||
      e.senderFrame !== w.webContents.mainFrame ||
      e.senderFrame.url !== url(config ? "settings" : "index")
    )
      throw Error(msg("accessDenied"));
    if (config === true && name !== "workspace" && !controller)
      throw Error(msg("settingsTabClosed"));
    try {
      return await fn(...args);
    } catch (err) {
      const detail = err.message;
      throw Error(
        /^[一-龥]/.test(detail) ||
          publicMessages.has(detail) ||
          /^Request failed with HTTP [0-9]{3}\./.test(detail)
          ? detail
          : msg("operationFailedCheckRuntimeAndConfiguration"),
      );
    }
  });
}
async function start() {
  await fs.mkdir(home, { recursive: true });
  await loadTheme();
  browserPreferences =
    await require("./workspace.cjs").browserPreferences(home);
  const languagePath = path.join(home, "language.json");
  const saved = await fs.readFile(languagePath,"utf8").catch(()=>"");
  let preference = saved === '"en"' ? "en" : saved === '"zh"' ? "zh" : "system";
  const resolveLanguage = value => value === "system"
    ? (/^zh(?:-|$)/i.test(app.getPreferredSystemLanguages()[0] || app.getLocale()) ? "zh" : "en")
    : value;
  await locale.changeLanguage(testing ? "zh" : resolveLanguage(preference));
  handle("languagePreference", () => preference, true);
  let savingLanguage = false;
  handle(
    "language",
    async (value) => {
      if (!["system","en", "zh"].includes(value) || savingLanguage)
        throw Error(msg("saveLanguage"));
      savingLanguage = true;
      try {
        await fs.writeFile(languagePath + ".tmp", JSON.stringify(value));
        await fs.rename(languagePath + ".tmp", languagePath);
        preference = value;
        await locale.changeLanguage(resolveLanguage(value));
        for (const w of [chat, settings])
          if (w && !w.isDestroyed()) w.webContents.send("lyra-language", locale.language);
        workspace?.refreshLabels();
      } catch {
        throw Error(msg("saveLanguage"));
      } finally {
        savingLanguage = false;
      }
    },
    true,
  );
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, cb) =>
    cb(false),
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
  protectedValues=require("./protected-values.cjs").create(home,safeStorage,async(label,appName,title)=>{
    const choice=await dialog.showMessageBox({type:"question",message:msg("confirmFill"),detail:[label,appName,title].join("\n"),buttons:[msg("cancel"),msg("fillOnce")],cancelId:0,defaultId:0,noLink:true});
    return choice.response===1;
  });
  // Document tickets belong to the workspace, independent of the preferences tab.
  handle("office", require("./office/service.cjs").request, "workspace");
  handle("protectedValues",protectedValues.manage,true);
  const config = providers(home, safeStorage);
  let service, dotUsage;
  const agentTerminals = require("./agent-terminals.cjs").create(
    (...args) => call(...args), owner => workspace?.terminalPanes(owner) ?? [],
    options => openWorkspace("agent-terminal",{...options,onClosed:agentTerminals.forget}),
    (owner,id) => workspace.closeAgentTerminal(owner,id),
    owner => service?.terminalsChanged(owner),
  );
  const mcp = require("./mcp.cjs");
  let authorizingServer;
  const vault = mcp.vault(safeStorage, async (url, id) => {
    if (testing || !controller || !settings || !id || id !== authorizingServer) throw Error();
    await require("electron").shell.openExternal(url);
  });
  connection = await connect(
    home,
    (e, name) => {
      if(name==="agent.runtime")workspace?.agent.lifecycle(e);
      if (name === "agent.runtime" && e.kind === "proactiveChanged") { void dotProactive?.refresh().catch(() => console.warn(msg("dotProactive.unavailable"))); return; }
      if (name === "files.directoryPatch") return workspace?.patch(e);
      if (name === "terminal.runtime") { agentTerminals.event(e); return workspace?.terminalEvent(e); }
      if (name === "agent.runtime" && !service?.isTemporary(e.sessionId))
        inbox
          ?.event(e)
          ?.catch(() => console.warn(msg("failedToSaveNotifications")));
      if (name === "agent.runtime" && (e.kind === "turnFinished" || (e.kind === "turnStateChanged" && e.state === "cancelled"))) {
        dotUsage?.invalidate();
        if (e.state === "cancelled" || e.status === "cancelled") agentTerminals.cancel(e.sessionId,e.turnId);
        require("./browser-surface.cjs").finish(e);
      }
      service?.event(e);
    },
    require("./workspace-agent.cjs").bridge(()=>workspace,openWorkspace,(request) =>
      agentTerminals.accepts(request.method) ? agentTerminals.run(request) :
      request.method === "mcp.oauth.openAuthorizationUrl" ||
      request.payload?.mcpServerId
        ? vault.host(request)
        : config.host(request),protectedValues),
    testing
      ? {}
      : {
          skills: process.env.LYRA_SKILLS_HOME,
          mcp: process.env.LYRA_MCP_HOME,
        },
  );
  const { call } = connection;
  dotUsage = require("./dot-usage.cjs").createDotUsageHandler({ call, msg });
  handle("dot-usage", dotUsage, true);
  const imports=require("./migration.cjs").migration(call,home,()=>settings)
  handle("dot-imports",req=>imports(req,controller.signal),true)
  let switching=false
  handle("adminSession",async(action,password,confirmed)=>{
    const native=process.platform==="win32";
    const status=async()=>({native,active:(await call("agent.elevation.status",{})).available===true});
    if(action==="status")return status();
    if(switching||!["clear","enable"].includes(action))throw Error(msg("adminError"));
    const owner=chat;
    switching=true;
    try{
      if(action==="clear")await call("agent.elevation.clear",{});
      else {
        const allowed=async()=>{
          const p=await call("agent.permissionPolicy.inspect",{});
          return p.valid&&["full_auto","autonomous"].includes(p.mode)&&chat===owner&&!owner.isDestroyed();
        };
        if(!await allowed())throw Error();
        if(native){
          if(confirmed!==true){
            const prompt=await dialog.showMessageBox(owner,{type:"warning",message:msg("adminConfirm"),detail:msg("adminScope"),
              buttons:[msg("cancel"),msg("adminAccess")],defaultId:0,cancelId:0,noLink:true});
            if(prompt.response!==1)return await status();
          }
          if(!await allowed())throw Error();
        }else if(typeof password!=="string"||!password||password.length>1024||/[\r\n\0]/.test(password))throw Error();
        const check=await call("agent.elevation.validate",{password:native?"UAC":password});
        if(!check.valid||!await allowed())throw Error();
        if(!native)await call("agent.elevation.setSecret",{secret:password});
      }
      return await status();
    }catch{
      await call("agent.elevation.clear",{}).catch(()=>{});
      throw Error(msg("adminError"));
    }finally{switching=false}
  })
  handle("policy",async(mode,confirmed)=>{
    const owner=chat
    const read=async()=>{const s=await call("agent.permissionPolicy.inspect",{});return s.valid?s.mode:"custom"}
    const current=await read()
    if(mode===undefined||mode===current)return current
    if(switching||current==="custom"||!["approval","full_auto","autonomous"].includes(mode))throw Error(msg("dotPolicy.writeError"))
    switching=true
    try{
      if(mode!=="approval"&&confirmed!==true){
        const answer=await dialog.showMessageBox(owner,{type:"warning",title:msg("dotPolicy.title"),message:msg("dotPolicy."+mode),detail:msg("dotPolicy.detail."+mode)+"\n"+msg("dotPolicy.scope"),buttons:[msg("cancel"),msg("applyMode")],defaultId:0,cancelId:0,noLink:true})
        if(answer.response!==1)return read()
      }
      if(chat!==owner||owner.isDestroyed()||await read()!==current)throw Error(msg("dotPolicy.writeError"))
      if(mode==="approval")await call("agent.elevation.clear",{})
      if(mode==="approval")await call("agent.permissionPolicy.restrictToApproval",{expectedMode:current})
      else await call("agent.permissionPolicy.setMode",{mode})
      const actual=await read()
      if(actual!==mode)throw Error(msg("dotPolicy.writeError"))
      return actual
    }finally{switching=false}
  })
  const emit = (data) => chat?.webContents.send("update", data);
  systemNotices = require("./system-notices.cjs").systemNotices(
    Notification,
    async (id) => {
      const row = inbox.snapshot().rows.find((r) => r.id === id);
      if (!row || !chat || chat.isDestroyed()) return;
      focus(chat);
      emit({ openSession: row.sessionId });
      await inbox.change("read", id).catch(() => {});
    },
  );
  inbox = await require("./notifications.cjs").notifications(
    home,
    call,
    (data, fresh) => {
      emit({ inbox: data });
      if (!testing) systemNotices.sync(data, fresh);
    },
  );
  service = chatService(call, config, emit, inbox.owns, ids => {
    dotUsage.invalidate();
    void dotProactive?.refresh().catch(() => console.warn(msg("dotProactive.unavailable")));
    void inbox.removeSessions(ids).catch(() => console.warn(msg("failedToSaveNotifications")));
  }, owner => agentTerminals.snapshot(owner));
  handle("dot-session-delete", async (request) => {
    const result = await service.deleteSession(request);
    if (result?.kind === "deleted") await agentTerminals.release(result.sessionId);
    return result;
  });
  dotProactive = require("./dot-proactive.cjs").createDotProactiveHandler({
    call,msg,replaceRows:inbox.replaceProactive,allowsSource:id => !service.isTemporary(id),
  });
  void dotProactive.refresh().catch(() => console.warn(msg("dotProactive.unavailable")));
  handle("dot-proactive", request => {
    const owner = chat;
    return dotProactive(request,{isCurrent:() => !!owner && chat === owner && !owner.isDestroyed(),
      canOpenLinked: id => service.checkProactiveSession(id),
      acceptSession: (id,eventId,created) => service.acceptProactiveSession(id,eventId,created)});
  });
  handle("notifications", inbox.snapshot);
  handle("updateNotification", inbox.change);
  const destinations = require("./destinations.cjs");
  handle("browsers",async()=> (await destinations.browsers()).map(x=>x.name));
  handle("openFileTarget",async(raw,target,project,session,hints)=>{
    const root=await service.terminalDirectory(project,session);
    const {file,folder,root:base,key}=await destinations.locate(raw,root,hints);
    if(target==="manager")return showWorkspace("manager",{folder,name:key?.split("/").at(-1)});
    if(target==="files")return showWorkspace("files",base,key);
    if(target!=="external"||!(await destinations.external(file,key,require("electron").shell)))
      throw Error(msg("linkNotAllowed"));
  });
  handle("openLink", async (raw,target="internal") => {
    if (typeof raw !== "string" || raw.length > 8192 || !URL.canParse(raw))
      throw Error(msg("invalidLink"));
    const u = new URL(raw);
    if (!["https:", "http:"].includes(u.protocol) || u.username || u.password)
      throw Error(msg("linkNotAllowed"));
    if(target==="default")return require("electron").shell.openExternal(u.href);
    if(target!=="internal")return destinations.browse(u.href,target);
    showWorkspace("browser", u.href);
  });
  handle("manager", () => showWorkspace("manager"));
  handle("settings", () => showWorkspace("settings"));
  handle("temporary", service.temporary);
  const projectSetup=async (id, kind, itemId, enabled) => {
    await service.projectDirectory(id);
    if (
      kind !== undefined &&
      (!["mcp", "skill"].includes(kind) ||
        typeof itemId !== "string" ||
        ![true, false, null].includes(enabled))
    )
      throw Error(msg("unsupportedOperation"));
    const data = await call(
      kind === undefined
        ? "agent.projects.settings"
        : "agent.projects.setOverride",
      { projectId: id, kind, itemId, enabled },
    );
    const clean = ({
      id,
      name,
      description,
      globalEnabled,
      override,
      enabled,
    }) => ({ id, name, description, globalEnabled, override, enabled });
    return { skills: data.skills.map(clean), mcp: data.mcp.map(clean) };
  };
 handle("projectSetup",projectSetup)
 handle("configureProject",projectSetup,true)
 const extras=require("./extras.cjs").extras(call,config,emit,url=>workspace.openAuthorization(url))
 handle("extras",async req=>{
 const signal=controller.signal
 if(req.action==="add-project"){
 const choice=await dialog.showOpenDialog(settings,{title:msg("chooseProjectFolder"),properties:["openDirectory"]})
 if(!choice.canceled&&!signal.aborted){await call("agent.projects.register",{workingDir:choice.filePaths[0]});await service.listProjects();emit({projectsChanged:true})}
 }
 if(req.action==="projects")await service.listProjects()
 return extras(req,signal)
 },true)
  const plans = new Map();
  let chosenPlan = null;
  const dispatchPlans = require("./dot-plans.cjs").createDotPlansHandler({call});
  handle("dot-plans", req => dispatchPlans(req, {
    owner: chat.webContents,
    knownPlan: (id, planId) => chosenPlan?.id === id && chosenPlan?.planId === planId && plans.get(id)?.has(planId) === true,
    projectDirectory: id => service.projectDirectory(id),
    openReview: async sessionId => { service.authorizeReviewSession(sessionId); emit({openSession:sessionId}); },
  }));
  handle("releasePlan", id => { if (chosenPlan?.id === id) chosenPlan = null; });
  handle("projectPlans", async (id) => {
    chosenPlan = null;
    const workingDir = await service.projectDirectory(id);
    const { plans: entries } = await call("agent.plan.list", { workingDir });
    plans.set(id, new Set(entries.map((x) => x.planId)));
    return entries.map(({ planId, title }) => ({ planId, title }));
  });
  handle("projectTasks", async (id, planId) => {
    if (!plans.get(id)?.has(planId)) throw Error(msg("unsupportedOperation"));
    const workingDir = await service.projectDirectory(id);
    const selection = {id, planId};
    chosenPlan = selection;
    const { todo } = await call("agent.todo.read-project", {
      workingDir,
      planId,
    });
    if (chosenPlan !== selection) throw Error(msg("dotPlans.changed"));
    return require("./activity.cjs").progress({ todos: todo?.todos ?? [] })
      .todos;
  });
  let shells = [];
  handle("projectShells", async () => {
    shells = await require("./shell-profiles.cjs").discover();
    return shells.map(({ id, label }) => ({ id, label }));
  });
  handle("projectTool", async (kind, id, shell) => {
    if (kind !== "files" && kind !== "terminal")
      throw Error(msg("unsupportedOperation"));
    const profile = shells.find((p) => p.id === shell);
    if (shell !== undefined && (!profile || kind !== "terminal"))
      throw Error(msg("selectAnInstalledShell"));
    showWorkspace(kind, await service.projectDirectory(id), profile);
  });
  handle("files", async (project, session) =>
    showWorkspace(
      "files",
      await service.terminalDirectory(project, session || ""),
    ),
  );
  handle("terminal", async (project) =>
    showWorkspace("terminal", await service.terminalDirectory(project)),
  );
  handle("browser", () => showWorkspace("browser"));
  handle(
    "workspace",
    (action, id, value) => action==="start-reference"
      ? registerReference(id,value)
      : workspace.command(action, id, value),
    true,
  );
  const pickSkill = async (action) => {
    const window = settings;
    const { canceled, filePaths } = await dialog.showOpenDialog(window, {
      title: msg("skillAdd"),
      ...(action==="file"?{properties:["openFile"],filters:[{name:"SKILL.md / ZIP",extensions:["md","zip"]}]}:{properties:["openDirectory"]}),
    });
    if (!canceled && window === settings && controller) return filePaths[0];
  };
  const memoryDetails = require("./dot-memory-details.cjs").createDotMemoryDetailsHandler({
    call, msg, exportDir: path.join(home, "runtime", "exports"),
    showItemInFolder: item => require("electron").shell.showItemInFolder(item),
  });
  let memoryContext, memoryRows = new Set(), memoryEpoch = 0, memoryScope, memoryListGuard;
  function clearMemory(keepRows = false) {
    memoryEpoch++;
    if (memoryContext) memoryDetails.clear(memoryContext.owner);
    memoryContext = undefined;
    if (!keepRows) { memoryRows = new Set(); memoryScope = memoryListGuard = undefined; }
  }
  function bindMemory(fields, epoch) {
    if (!controller || !settings || epoch !== memoryEpoch) throw Error(msg("dotMemoryDetails.denied"));
    const guard = controller, owner = settings.webContents;
    const c = {...fields, owner, isCurrent: () => c === memoryContext && epoch === memoryEpoch && guard === controller && !guard.signal.aborted && !owner.isDestroyed()};
    memoryContext = c;
    return c;
  }
  const preferences = require("./preferences.cjs")(call, kind => memoryDetails.beginExport(kind, memoryContext));
  const locationKey = value => {
    if (typeof value !== "string" || !path.isAbsolute(value)) return null;
    const v = path.normalize(value);
    return process.platform === "win32" ? path.toNamespacedPath(v).toLowerCase() : v;
  };
  async function scopedPreferences(section, req) {
    if (section !== "memories" || !req || !controller) throw Error(msg("accessDenied"));
    if (req.action === "releaseContext") { clearMemory(); return {}; }
    if (req.action === "list") {
      clearMemory();
      const epoch = memoryEpoch, guard = controller;
      const result = await preferences(section, req);
      if (epoch !== memoryEpoch || guard !== controller || guard.signal.aborted) throw Error(msg("dotMemoryDetails.denied"));
      if (req.page === "sessions") {
        memoryRows = new Set(result.rows.map(r => r.id));
        memoryScope = req.scope; memoryListGuard = guard;
      } else if (req.page === "maintenance") bindMemory({allowGlobalExport:true}, epoch);
      return result;
    }
    if (req.action === "session") {
      if (memoryListGuard !== controller || !memoryRows.has(req.id)) throw Error(msg("dotMemoryDetails.denied"));
      clearMemory(true);
      const epoch = memoryEpoch, guard = controller;
      const [snap, catalog] = await Promise.all([call("agent.session.read", {sessionId:req.id}), call("agent.projects.list")]);
      if (epoch !== memoryEpoch || guard !== controller || guard.signal.aborted || snap?.id !== req.id) throw Error(msg("dotMemoryDetails.denied"));
      const dir = snap.workingDir ?? null, normalized = locationKey(dir);
      const matches = !snap.workingDirIsHome && normalized ? catalog.projects.filter(p => [p.path,...(Array.isArray(p.aliases)?p.aliases:[])].some(s => locationKey(s) === normalized)) : [];
      if (matches.length > 1) throw Error(msg("dotMemoryDetails.denied"));
      const projectId = matches[0]?.id ?? null;
      if (typeof memoryScope === "string" && memoryScope.startsWith("project-") && projectId !== memoryScope) throw Error(msg("dotMemoryDetails.denied"));
      bindMemory({sessionId:req.id,projectId,workingDir:dir}, epoch);
    }
    if (req.action === "recover" && (req.id !== memoryContext?.sessionId || !memoryContext?.isCurrent())) throw Error(msg("dotMemoryDetails.denied"));
    return preferences(section, req);
  }
  handle("dot-memory-details", req => memoryDetails(req, memoryContext), true);
  handle("skills", require("./skills.cjs")(call,pickSkill), true);
  handle("preferences", scopedPreferences, true);
  const manageMcp = mcp.manager(call, vault.seal);
  handle("mcp", async (action, data) => {
    if (action !== "test") return manageMcp(action, data);
    if (authorizingServer) throw Error(msg("mcpCheck"));
    authorizingServer = data?.id;
    try {
      return await manageMcp(action, data);
    } finally {
      authorizingServer = undefined;
    }
  }, true);
  handle("theme", () => selectedTheme, true);
  handle("setTheme", saveTheme, true);
  handle("read", () => config.read(call, true), true);
  handle(
    "testProvider",
    (input) => config.testProvider(call, input, controller.signal),
    true,
  );
  handle(
    "previewModels",
    (input) => config.preview(call, input, controller.signal, true),
    true,
  );
  handle(
    "removeProvider",
    async (id) => {
      const result = await config.remove(call, id);
      emit({ model: result.current?.model || null });
      return result;
    },
    true,
  );
  handle(
    "selectModels",
    async (id, updates) => {
      const result = await config.selectModels(call, id, updates);
      emit({ model: result.current?.model || null });
      return result;
    },
    true,
  );
  handle(
    "refreshModels",
    async (id) => {
      const result = await config.refresh(call, id);
      emit({ model: result.current?.model || null });
      return result;
    },
    true,
  );
  handle(
    "save",
    async (input) => {
      const result = await config.save(call, input, controller.signal);
      emit({ model: result.current?.model || null });
      return result;
    },
    true,
  );
  function contextLimit(rows, current) {
    const row = rows?.find(
      (m) => m.provider === current?.id && m.model === current?.model,
    );
    return [row?.capabilities?.contextWindowOverride, row?.contextWindow].find(
      (v) => Number.isSafeInteger(v) && v > 0,
    );
  }
  async function availableModels() {
    const { list, current } = await config.read(call);
    const { reasoningEffort, models } = current
      ? await call("agent.models.list")
      : {};
    const effort = reasoningEffort?.supported ? reasoningEffort : undefined;
    const options = list
      .filter((p) => p.saved)
      .flatMap((p) => {
        const items = (models ?? []).filter(
          (m) => m.provider === p.id && m.enabled && m.agentUsable,
        );
        return items.map(({ model }) => ({
          provider: p.id,
          id: items.length === 1 ? p.id : JSON.stringify([p.id, model]),
          label: p.label,
          model,
        }));
      });
    return {
      effort,
      limit: contextLimit(models, current),
      options,
      current:
        options.find(
          (o) => o.provider === current?.id && o.model === current.model,
        )?.id ?? "",
    };
  }
  handle("model", availableModels);
  handle("switchModel", async (id) => {
    const choice = (await availableModels()).options.find(
      (item) => item.id === id,
    );
    if (!choice) throw Error(msg("noModelConfigured"));
    await call("agent.models.switch", {
      provider: choice.provider,
      model: choice.model,
    });
    if (controller && settings && !settings.isDestroyed())
      settings.webContents.send("model-changed");
    return availableModels();
  });
  handle("effort", async (value) => {
    const { effort } = await availableModels();
    if (!effort?.options.includes(value))
      throw Error(msg("unsupportedReasoningEffort"));
    await call("agent.provider.options.update", { reasoningEffort: value });
    return availableModels();
  });
  // Only opaque handles from the native dialog can become runtime file citations.
  const drags=new Map();
  function registerReference(token,{action,id,value}){
    if(!workspace||typeof token!=="string"||!/^[a-f0-9-]{36}$/.test(token)||
       !["quote-pane","quote-page","quote-git","manage","tree-action"].includes(action)
       ||(action==="manage"&&value?.action!=="quote")||(action==="tree-action"&&value?.op!=="quote"))throw Error(msg("unsupportedOperation"));
    for(const [key,item] of drags)if(item.workspace!==workspace||Date.now()>item.until)drags.delete(key);
    while(drags.size>=64)drags.delete(drags.keys().next().value);
    drags.set(token,{action,id,value,workspace,until:Date.now()+90000});
  }
  handle("dropReference",async token=>{
    const d=drags.get(token);
    drags.delete(token);
    if(!d||d.workspace!==workspace||Date.now()>d.until)throw Error(msg("fileReferenceExpired"));
    await workspace.command(d.action,d.id,d.value);
  });
  handle("drop-files",async paths=>{
    if(!Array.isArray(paths)||paths.length>64)throw Error(msg("fileInvalid"));
    const files=await Promise.all(paths.map(async file=>{
      if(!path.isAbsolute(file))throw Error(msg("fileInvalid"));
      const stat=await require("node:fs/promises").lstat(file);
      if(!stat.isFile()&&!stat.isDirectory())throw Error(msg("fileInvalid"));
      return {path:file,id:crypto.randomUUID(),name:path.basename(file),kind:stat.isDirectory()?"directory":"file"};
    }));
    for(const f of files)picked.set(f.id,f);
    return files.map(({id,name})=>({id,name}));
  });
  const picked = new Map();
  quoteToChat = (ref) => {
    if (!chat || chat.isDestroyed()) return;
    const id = "ref-" + require("node:crypto").randomUUID();
    picked.set(id, {...ref, id});
    emit({reference:{id,name:ref.name,kind:ref.pageUrl?"page-cite":ref.messageId?"cite":"file"}});
    focus(chat);
  };
  handle("quoteMessage", (messageId,role,text,selection) => {
    if(typeof messageId!=="string" || !["assistant","user"].includes(role) || typeof text!=="string" || !text.trim()) throw Error(msg("fileInvalid"));
    const quote=()=>quoteToChat({messageId,role,name:text.trim().slice(0,64),quotedText:text.slice(0,4096),excerptKind:selection?"selection":"message"});
    if(!selection)return quote();
    require("electron").Menu.buildFromTemplate([{label:msg("quoteSelection"),click:quote},{label:msg("copy"),click:()=>require("electron").clipboard.writeText(text)}]).popup({window:chat});
  });
  const pendingImages=new Set();
  function discardImage(id){
    const item=picked.get(id);
    if(item && pendingImages.delete(id))void require("node:fs/promises").unlink(item.path).catch(()=>{});
  }
  handle("pasteImage",async bytes=>{
    const entry=await require("./paste-image.cjs")(home,bytes);
    pendingImages.add(entry.id);
    picked.set(entry.id,entry);
    return [{id:entry.id,name:entry.name}];
  });
  handle("pickFiles", async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(chat, {
      title: msg("addPhotosAndFiles"),
      properties: ["openFile", "multiSelections"],
    });
    if (canceled) return [];
    return filePaths.map((file) => {
      const id = crypto.randomUUID(),
        name = path.basename(file);
      picked.set(id, { id, name, path: file, kind: "file" });
      return { id, name };
    });
  });
  handle("releaseFiles", (ids) => {
    if (Array.isArray(ids)) for (const id of ids) {discardImage(id);picked.delete(id)}
  });
  handle("choose", async () => {
    const result = await dialog.showOpenDialog(chat, {
      title: msg("chooseProjectFolder"),
      properties: ["openDirectory"],
    });
    if (result.canceled) return null;
    const { project } = await call("agent.projects.register", {
      workingDir: result.filePaths[0],
    });
    await service.listProjects();
    return { id: project.id, name: project.name };
  });
  handle("projects", service.listProjects);
  handle("history", service.history);
  handle("updateChat", service.updateChat);
  handle("open", service.open);
  handle("artifact", service.artifact);
  handle("gates", service.gates);
 handle("agentDetail",service.agentDetail);
  handle("respond", service.respond);
  handle("preview", service.preview);
  handle("restore", service.restore);
  handle("page", service.page);
  handle("send", async (id, project, text, ids = []) => {
    if (!Array.isArray(ids) || ids.some((ref) => !picked.has(ref)))
      throw Error(msg("fileReferenceExpired"));
    const result = await service.send(
      id,
      project,
      text,
      ids.map((ref) => picked.get(ref)),
    );
    for (const ref of ids) {pendingImages.delete(ref);picked.delete(ref)}
    return result;
  });
  handle("previewEdit", service.previewEdit);
  handle("edit", async (id, token, text, ids, recovery) => {
    if (!recovery) throw Error(msg("confirmRewindScope"));
    const result = await service.edit(id, token, text, ids, picked, recovery);
    for (const ref of ids) {pendingImages.delete(ref);picked.delete(ref)}
    return result;
  });
  handle("previewRetry", service.previewRetry);
  handle("retry", service.retry);
  handle("cancel", service.cancel);
  chat = make("index");
  chat.once("closed", () => {
    for(const id of pendingImages)discardImage(id);
    picked.clear();
    chat = null;
  });
  if (testing)
    await require("./window-test.cjs")({
      chat,
      getSettings: () => settings,
      call,
      home,
      app,
    });
}
