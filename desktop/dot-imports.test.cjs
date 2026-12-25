"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),path=require("node:path"),os=require("node:os"),fs=require("node:fs/promises");
const {setTimeout:delay}=require("node:timers/promises");
const {connect}=require("./runtime.cjs"),{createDotImportsHandler}=require("./dot-imports.cjs");
test("source review rejects path injection and untrusted IPC before any service call",async()=>{
 let count=0;const h=createDotImportsHandler({call(){count++;throw Error()}}),c={owner:{},isCurrent:()=>true};
 for(const x of [{action:"sync"},{action:"preview",projectId:"../../elsewhere",sourceId:"cursor"},{action:"status",workingDir:"C:\\"},{action:"commit",ticket:"no",itemIds:[]}])assert.deepEqual(await h(x,c),{kind:"error"});
 assert.deepEqual(await h({action:"status"},{...c,isCurrent:()=>false}),{kind:"error"});assert.equal(count,0);
});
test("isolated real daemon: selected references, cancel, conflict, stale batch, project isolation and restart",{timeout:90000},async t=>{
 const home=await fs.mkdtemp(path.join(os.tmpdir(),"lyra-dot-imports-"));let rt;
 const keys=["HOME","USERPROFILE","APPDATA","LOCALAPPDATA","XDG_CONFIG_HOME","XDG_DATA_HOME","CODEX_HOME","OPENCODE_CONFIG_DIR","ZED_CONFIG_DIR"];
 const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));for(const k of keys)process.env[k]=home;
 async function start(){rt=await connect(home,()=>{},()=>{throw Error("No external host requests allowed");});}
 async function stop(){rt?.close();rt=null;await delay(450)}
 t.after(async()=>{await stop();for(const k of keys){if(saved[k]===undefined)delete process.env[k];else process.env[k]=saved[k]}
  if(path.dirname(home)!==os.tmpdir()||!path.basename(home).startsWith("lyra-dot-imports-"))throw Error("unsafe cleanup");
  await fs.rm(home,{recursive:true,force:true,maxRetries:6,retryDelay:200});});
 await start();
 const allowed=new Set(["agent.import.scopedReviewStatus","agent.projects.list","agent.import.previewScoped","agent.import.commitSelected"]);
 const calls=[];
 const h=createDotImportsHandler({call:async(m,p)=>{assert.ok(allowed.has(m));calls.push(m);return rt.call(m,p);}});
 const dirs=new Map(),c={owner:{},isCurrent:()=>true,projectDirectory:async p=>{assert.ok(dirs.has(p));return dirs.get(p)}};
 for(const label of ["a","b"]){
  const root=path.join(home,label,"same"),skill=path.join(root,".cursor","skills","brief");
  await fs.mkdir(skill,{recursive:true});await fs.writeFile(path.join(skill,"SKILL.md"),"TEST SECRET MUST NEVER APPEAR");
  await fs.writeFile(path.join(root,".cursor","mcp.json"),"{ invalid test data: DO NOT PARSE }");
  const {project}=await rt.call("agent.projects.register",{workingDir:root});dirs.set(project.id,root);
 }
 const [a,b]=[...dirs.keys()],status=await h({action:"status"},c);
 if(status.kind==="unavailable"){
   assert.deepEqual(calls,["agent.import.scopedReviewStatus"]);
   const old=await h({action:"preview",projectId:a,sourceId:"cursor"},c);assert.equal(old.kind,"unavailable");
   assert.ok(calls.every(x=>x==="agent.import.scopedReviewStatus"));
   assert.fail("Old daemon correctly refused before scanning or writing; corrected native daemon is required for acceptance.");
 }
 assert.equal(status.kind,"status");assert.equal(status.projects.filter(x=>dirs.has(x.id)).length,2);
 const preview=async(p=a)=>{const v=await h({action:"preview",projectId:p,sourceId:"cursor"},c);assert.equal(v.kind,"preview");assert.equal(v.items.length,2);assert.doesNotMatch(JSON.stringify(v),/TEST SECRET|DO NOT PARSE/);return v};
 const commit=(v,rows,ctx=c)=>h({action:"commit",ticket:v.ticket,itemIds:rows.map(x=>x.id)},ctx);
 let v=await preview();assert.deepEqual(await h({action:"cancel",ticket:v.ticket},c),{kind:"cancelled"});
 assert.equal((await commit(v,v.items)).kind,"error");
 v=await preview();assert.equal((await commit(v,v.items,{...c,owner:{}})).kind,"error");
 const cfg=v.items.find(x=>x.kind==="mcpFile"),doc=v.items.find(x=>x.kind==="skill");
 assert.ok(cfg&&doc);assert.deepEqual(await commit(v,[cfg]),{kind:"saved",count:1});
 assert.equal((await commit(v,[doc])).kind,"error");assert.ok((await preview(b)).items.every(x=>x.status==="ready"));
 await stop();await start();v=await preview();assert.equal(v.items.find(x=>x.kind==="mcpFile").status,"saved");assert.equal(v.items.find(x=>x.kind==="skill").status,"ready");
 await fs.writeFile(path.join(dirs.get(a),".cursor","skills","brief","SKILL.md"),"changed stamp and length");
 assert.equal((await commit(v,[v.items.find(x=>x.kind==="skill")])).kind,"error");
 const m=path.join(dirs.get(a),".cursor","mcp.json");await fs.writeFile(m,"changed fixture metadata");
 v=await preview();assert.equal(v.items.find(x=>x.kind==="mcpFile").status,"conflict");
 const bad=await commit(v,v.items);assert.equal(bad.kind,"error");assert.ok((await preview()).items.some(x=>x.kind==="skill"&&x.status==="ready"));
});
