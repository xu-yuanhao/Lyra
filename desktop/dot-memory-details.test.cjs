"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs/promises"),os=require("node:os"),path=require("node:path");
const {createDotMemoryDetailsHandler}=require("./dot-memory-details.cjs");
const make=(call,extra={})=>createDotMemoryDetailsHandler({call,msg:k=>k,...extra});
const owner={},ctx={owner,isCurrent:()=>true,sessionId:"s",projectId:"A",workingDir:"dir"};
test("strictly project only recorded fields; zero, missing, legacy, foreign, private and stale responses",async()=>{
 let active=true;
 const s={...ctx,isCurrent:()=>active};
 const rows=[
   {scope:"global",projectId:null,id:"g",fact:"global",score:0,scoreBreakdown:{matchedBy:["vector"],vectorScore:0},token:"private"},
   {scope:"project",projectId:"A",id:"a",fact:"local"},
   {scope:"project",id:"legacy",fact:"legacy"},{scope:"project",projectId:"B",id:"b",fact:"foreign"},
 ];
 const snap={session:{sessionId:"s",workingDir:"dir"},runtimeTurns:["t1","t2"].map(runtimeTurnId=>({sessionId:"s",runtimeTurnId}))};
 const h=make(async(method,req)=>{
   if(method==="agent.memory.snapshot")return snap;
   assert.equal(method,"agent.memory.explainInjection");
   if(req.turnId==="t2")return {...req,selected:[],reason:"no_memory_injection_recorded"};
   return {...req,selected:rows,query:"private"};
 });
 assert.deepEqual(await h({action:"turns",sessionId:"s"},s),{turns:["t1","t2"]});
 const a=await h({action:"explain",sessionId:"s",turnId:"t1"},s);
 assert.deepEqual(a.selected.map(x=>x.fact),["global","local"]);assert.equal(a.selected[0].score,0);
 assert.deepEqual(a.selected[0].factors,[{key:"vectorScore",value:0}]);assert.deepEqual(a.selected[0].matchedBy,["vector"]);
 assert(!JSON.stringify(a).includes("private"));
 assert.equal((await h({action:"explain",sessionId:"s",turnId:"t2"},s)).notRecorded,true);
 for(const req of [{action:"turns",sessionId:"foreign"},{action:"explain",sessionId:"s",turnId:"foreign"},{action:"export"},{action:"explain",sessionId:"s",turnId:"t1",projectId:"B"}])await assert.rejects(h(req,s));
 const p=h({action:"explain",sessionId:"s",turnId:"t1"},s);active=false;await assert.rejects(p);
});
test("isolated native service returns actual saved per-turn selection, empty turns, and only same-batch verified export files",async t=>{
 const home=await fs.mkdtemp(path.join(os.tmpdir(),"lyra-memory-details-"));
 const {providers}=require("./providers.cjs"),{connect}=require("./runtime.cjs");
 const conf=providers(home),rt=await connect(home,()=>{},conf.host);t.after(()=>rt.close());
 const call=(method,payload={})=>rt.call("agent."+method,payload);
 const sessions=[];
 for(const name of ["A","B"]){
  const workingDir=path.join(home,name);await fs.mkdir(workingDir);
  const {project}=await call("projects.register",{workingDir});
  const session=await call("session.create",{workingDir});
  const snapshot=await call("memory.snapshot",{sessionId:session.id});
  sessions.push({owner:{},isCurrent:()=>true,sessionId:session.id,projectId:project.id,workingDir:snapshot.session.workingDir});
 }
 const [a,b]=sessions;
 const exportDir=path.join(home,"runtime","exports"),seen=[];
 const h=make(rt.call,{exportDir,showItemInFolder:p=>seen.push(p)});
 assert.deepEqual(await h({action:"turns",sessionId:a.sessionId},a),{turns:[]});
 await assert.rejects(h({action:"turns",sessionId:b.sessionId},a));
 const global={owner:a.owner,isCurrent:()=>true,allowGlobalExport:true};
 const confirm=h.beginExport("export",global);
 const exported=await call("memory.exportAudit");
 const {files}=await confirm(exported);
 assert(files.length>=4);assert(files.every(x=>x.ticket && path.basename(x.name)===x.name));
 const file=files.find(f=>f.name===path.basename(exported.jsonlPath));assert(file);
 const reveal={action:"reveal",ticket:file.ticket};
 await h(reveal,global);assert.equal(seen.length,1);assert.equal(path.normalize(seen[0]),path.normalize(exported.jsonlPath));
 await assert.rejects(h({...reveal,path:exported.jsonlPath},global));await assert.rejects(h({action:"reveal",ticket:exported.jsonlPath},global));
 await assert.rejects(h(reveal,{...global,owner:b.owner}));await assert.rejects(h(reveal,a));
 const moved=exported.jsonlPath+".moved";await fs.rename(exported.jsonlPath,moved);
 await assert.rejects(h(reveal,global));await fs.writeFile(exported.jsonlPath,"replacement");await assert.rejects(h(reveal,global));
 const clean=h.beginExport("projectFiles",global);await assert.rejects(h({action:"reveal",ticket:files.at(-1).ticket},global));
 const layers=await clean(await call("memory.exportLayerProjections"));assert.equal(layers.files.length,3);
 h.clear(global.owner);await assert.rejects(h({action:"reveal",ticket:layers.files[0].ticket},global));
 assert.equal(seen.length,1);
});
