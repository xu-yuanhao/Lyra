const fs = require("node:fs");
const path = require("node:path");
const desktop = path.resolve(__dirname, "..");
const stage = path.join(__dirname, "stage");
fs.mkdirSync(stage, {recursive:true});
function copy(name, source=desktop) {
  fs.cpSync(path.join(source,name),path.join(stage,name),{recursive:true});
}
for(const name of fs.readdirSync(desktop)){
  if(name.endsWith(".cjs") && !/^(?:live-|test\.|audit\.|notepad-agent|window-test|ui-composition)|(?:\.test|-window)\.cjs$/.test(name))copy(name);
}
for(const name of ["dist","en.json","zh.json","provider-aliases.json","office/service.cjs","office/worker.cjs","office/dist","LeiBox-LICENSE.md"])copy(name);
for(const name of ["package.json","package-lock.json"])copy(name,__dirname);
copy("LICENSE",path.resolve(desktop,".."));
for(const name of ["lyrad","lyra-agent-host","lyra-files-host","lyra-terminal-host","lyra-scheduler-host","xlsx-sidecar"]){
  const bin=path.join(__dirname,"native",name+(process.platform==="win32"?".exe":""));
  if(!fs.statSync(bin).size)throw Error(name);
  if(process.platform!=="win32")fs.chmodSync(bin,0o755);
}
