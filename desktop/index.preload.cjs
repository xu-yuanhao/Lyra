const { contextBridge, ipcRenderer } = require("electron");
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
contextBridge.exposeInMainWorld("chat", api);

contextBridge.exposeInMainWorld("languageBridge", {
  initial: process.argv.includes("--lyra-en") ? "en" : "zh",
  subscribe(listener) {
    ipcRenderer.on("lyra-language", (_e, value) => listener(value));
  },
});
