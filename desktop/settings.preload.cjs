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
const observers=new Map();
ipcRenderer.on("observe-files", async ({ports},[id,options])=>{
  const port=ports[0];
  const read=observers.get(id);
  try{
    const result=await read?.(options);
    port.postMessage(read && observers.get(id)===read ? result : null);
  }catch{port.postMessage(null)}
  finally{port.close()}
});
contextBridge.exposeInMainWorld("settings", {
  observeFiles(id,read){
    observers.set(id,read);
    return ()=>{if(observers.get(id)===read)observers.delete(id)};
  },
  protectedValues:req=>ipcRenderer.invoke("protectedValues",req),
  extras:req=>ipcRenderer.invoke("extras",req),
 projectSetup:(...args)=>ipcRenderer.invoke("configureProject",...args),
  onTransfer(fn){const listener=()=>fn();ipcRenderer.on("download-change",listener);return ()=>ipcRenderer.off("download-change",listener)},
  office:(ticket,change)=>ipcRenderer.invoke("office",ticket,change),
  startReference:(token,action,id,value)=>ipcRenderer.invoke("workspace","start-reference",token,{action,id,value}),
  command: (action, id, value) =>
    ipcRenderer.invoke("workspace", action, id, value),
  terminal: (id, listener) => {
    const receive = (_event, tab, kind, data, code) => {
      if (tab === id) listener(kind, data, code);
    };
    ipcRenderer.on("terminal-event", receive);
    return () => ipcRenderer.off("terminal-event", receive);
  },
  directory: (id, listener) => {
    const receive = (_e, tab) => {
      if (tab === id) listener();
    };
    ipcRenderer.on("directory-change", receive);
    return () => ipcRenderer.off("directory-change", receive);
  },
  subscribe: (listener) => {
    const receive = (_e, data) => listener(data),
      address = () => listener(null);
    ipcRenderer.on("workspace-state", receive);
    ipcRenderer.on("focus-address", address);
    return () => {
      ipcRenderer.off("workspace-state", receive);
      ipcRenderer.off("focus-address", address);
    };
  },
  languagePreference: () => ipcRenderer.invoke("languagePreference"),
  setLanguage: (value) => ipcRenderer.invoke("language", value),
  mcp: (action, data) => ipcRenderer.invoke("mcp", action, data),
  skills: (action,data)=>ipcRenderer.invoke("skills",action,data),
  memoryDetails: request => ipcRenderer.invoke("dot-memory-details", request),
  dotImports: request => ipcRenderer.invoke("dot-imports",request),
  dotUsage: (request) => ipcRenderer.invoke("dot-usage", request),
  preferences: (section, request) =>
    ipcRenderer.invoke("preferences", section, request),
  theme: () => ipcRenderer.invoke("theme"),
  setTheme: (value) => ipcRenderer.invoke("setTheme", value),
  onModelChanged: (listener) => {
    const receive = () => listener();
    ipcRenderer.on("model-changed", receive);
    return () => ipcRenderer.off("model-changed", receive);
  },
  testProvider: (input) => ipcRenderer.invoke("testProvider", input),
  previewModels: (input) => ipcRenderer.invoke("previewModels", input),
  removeProvider: (id) => ipcRenderer.invoke("removeProvider", id),
  selectModels: (id, updates) =>
    ipcRenderer.invoke("selectModels", id, updates),
  refreshModels: (id) => ipcRenderer.invoke("refreshModels", id),
  read: () => ipcRenderer.invoke("read"),
  save: (input) => ipcRenderer.invoke("save", input),
});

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
