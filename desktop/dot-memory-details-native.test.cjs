"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs/promises"),os=require("node:os"),path=require("node:path"),http=require("node:http");
const {setTimeout:wait}=require("node:timers/promises");
const {createDotMemoryDetailsHandler}=require("./dot-memory-details.cjs");
test("real turn selection and recorded evidence remain bound to a session and its own project", {timeout:90000},async t=>{
 const home=await fs.mkdtemp(path.join(os.tmpdir(),"lyra-memory-turns-"));
 // A local deterministic provider supplies text only. Memory is written, ranked and read by real lyrad.
 const server=http.createServer(async(req,res)=>{
   let body="";for await(const chunk of req)body+=chunk;
   if(req.url.endsWith("/models")){res.setHeader("Content-Type","application/json");return res.end(JSON.stringify({data:[{id:"isolated-test"}]}));}
   const prompt=JSON.parse(body);
   if(!prompt.stream){res.setHeader("Content-Type","application/json");return res.end(JSON.stringify({choices:[{message:{role:"assistant",content:"OK"},finish_reason:"stop"}]}));}
   res.setHeader("Content-Type","text/event-stream");
   for(const [delta,finish_reason] of [[{role:"assistant",content:"OK"},null],[{},"stop"]])
    res.write("data: "+JSON.stringify({id:"local",object:"chat.completion.chunk",model:"isolated-test",choices:[{index:0,delta,finish_reason}]})+"\n\n");
   res.end("data: [DONE]\n\n");
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 t.after(()=>{server.closeAllConnections();server.close();});
 const {providers}=require("./providers.cjs"),{connect}=require("./runtime.cjs");
 const conf=providers(home),rt=await connect(home,()=>{},conf.host);
 t.after(()=>rt.close());
 await conf.save(rt.call,{id:"local_openai_compatible",create:true,url:"http://127.0.0.1:"+server.address().port+"/v1",model:"isolated-test",secret:""},new AbortController().signal);
 const c=(m,p)=>rt.call("agent."+m,p);
 const h=createDotMemoryDetailsHandler({call:rt.call,msg:k=>k});
 const list=s=>h({action:"turns",sessionId:s.sessionId},s);
 const explain=(s,turnId)=>h({action:"explain",sessionId:s.sessionId,turnId},s);
 const contexts=[];
 for(const n of ["A","B"]){
   const workingDir=path.join(home,n,"same");await fs.mkdir(workingDir,{recursive:true});
   const {project}=await c("projects.register",{workingDir}),session=await c("session.create",{workingDir});
   const ctx={owner:{},isCurrent:()=>true,sessionId:session.id,projectId:project.id,workingDir:(await c("memory.snapshot",{sessionId:session.id})).session.workingDir};
   contexts.push(ctx);
   await c("memory.frozen.create",{scope:"project",projectId:ctx.projectId,fact:"tulip reference ONLY_"+n,sourceType:"user_declaration"});
 }
 await c("memory.shared.update",{scope:"global",fact:"tulip reference EVERYWHERE",sourceType:"user_declaration"});
 async function send(s){
   const before=(await list(s)).turns;
   await c("turn.send",{sessionId:s.sessionId,text:"tulip reference"});
   for(let i=0;i<260;i++){
     const snap=await c("memory.snapshot",{sessionId:s.sessionId});
     const turn=snap.runtimeTurns.find(x=>!before.includes(x.runtimeTurnId)&&x.state==="completed");
     if(turn)return turn.runtimeTurnId;
     await wait(100);
   }
   throw Error("no completed isolated turn");
 }
 const [a,b]=contexts;
 const first=await send(a), second=await send(a),other=await send(b);
 assert.notEqual(first,second);assert.deepEqual((await list(a)).turns,[first,second]);
 for(const [ctx,id,local,foreign] of [[a,first,"A","B"],[a,second,"A","B"],[b,other,"B","A"]]){
   const report=await explain(ctx,id);
   assert.equal(report.turnId,id);assert(!report.notRecorded);
   assert(report.selected.some(x=>x.fact==="tulip reference ONLY_"+local && x.scope==="project" && x.factors.some(v=>v.key==="finalScore")));
   assert(report.selected.some(x=>x.fact==="tulip reference EVERYWHERE" && x.scope==="global"));
   assert(!report.selected.some(x=>x.fact==="tulip reference ONLY_"+foreign));
 }
 await assert.rejects(explain(a,other));await assert.rejects(explain(b,first));
});
