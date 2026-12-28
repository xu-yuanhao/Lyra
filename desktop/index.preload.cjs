const { contextBridge, ipcRenderer } = require("electron");
let themeName=process.argv.find(s=>s.startsWith("--lyra-theme="))?.split("=")[1];
const applyTheme=()=>{
  const root=document.documentElement;
  if(!root)return;
  root.classList.toggle("lagoon",themeName==="lagoon"||themeName==="lagoonDark");
  root.dataset.backdrop=root.classList.contains("lagoon")?themeName:["neutralLight","neutralDark"].includes(themeName)?"none":"glass";
};
ipcRenderer.on("lyra-theme",(_,value)=>{themeName=value;applyTheme()});
document.addEventListener("DOMContentLoaded",applyTheme,{once:true});
const api = {};
for (const name of [
  "policy", "adminSession",
  "openLink","openFileTarget","browsers",
  "manager",
  "temporary",
  "projectSetup",
  "projectPlans",
  "releasePlan",
  "projectTasks",
  "projectShells",
  "projectTool",
  "files",
  "browser",
  "notifications",
  "updateNotification",
  "terminal",
  "settings",
  "model",
  "switchModel",
  "effort",
  "pasteImage",
  "pickFiles",
  "releaseFiles",
  "choose",
  "projects",
  "history",
  "updateChat",
  "open",
  "artifact",
  "gates",
  "agentDetail",
  "respond",
  "preview",
  "restore",
  "page",
  "dropReference",
  "quoteMessage",
  "send",
  "previewEdit",
  "edit",
  "previewRetry",
  "retry",
  "cancel",
])
  api[name] = (...args) => ipcRenderer.invoke(name, ...args);
api.dotProactive = request => ipcRenderer.invoke("dot-proactive",request);
api.dotPlans = request => ipcRenderer.invoke("dot-plans", request);
api.deleteSession = request => ipcRenderer.invoke("dot-session-delete", request);
api.subscribe = (listener) => {
  const handler = (_, data) => listener(data);
  ipcRenderer.on("update", handler);
  return () => ipcRenderer.removeListener("update", handler);
};
// Drafts belong to one composer. Temporary sessions never touch disk.
const memory = new Map();

function readDraft(key) {
  if (memory.has(key)) return memory.get(key);
  if (!key.startsWith("temporary:")) {
    try { return localStorage.getItem("lyra:draft:" + key) ?? ""; } catch {}
  }
  return "";
}

function saveDraft(key, value) {
  const name = "lyra:draft:" + key;
  if (!key.startsWith("temporary:")) {
    try {
      if (value) localStorage.setItem(name, value);
      else localStorage.removeItem(name);
      memory.delete(key);
      return;
    } catch { /* Storage unavailable or full. Keep the draft in this window. */ }
  }
  if (value || !key.startsWith("temporary:")) memory.set(key, value);
  else memory.delete(key);
}

api.dropFiles=async files=>{
  const paths=files.map(f=>require("electron").webUtils.getPathForFile(f));
  if(paths.every(path=>!path)&&files.every(f=>/^image\/(png|jpeg|webp|bmp)$/.test(f.type)))return null;
  return ipcRenderer.invoke("drop-files",paths);
};
api.seenCompletions=()=>{
  try{
    const ids=JSON.parse(localStorage.getItem("lyra:seen-completions")??"[]");
    if(Array.isArray(ids))return ids;
  }catch{}
  return [];
};
api.saveSeenCompletions=ids=>{
  try{localStorage.setItem("lyra:seen-completions",JSON.stringify(ids))}catch{}
};
api.readDraft = readDraft;
api.saveDraft = saveDraft;
contextBridge.exposeInMainWorld("chat", api);

contextBridge.exposeInMainWorld(
  "nativeGlass",
  process.argv.includes("--lyra-native-glass"),
);
contextBridge.exposeInMainWorld("languageBridge", {
  initial: process.argv.includes("--lyra-en") ? "en" : "zh",
  subscribe(listener) {
    ipcRenderer.on("lyra-language", (_e, value) => listener(value));
  },
});
