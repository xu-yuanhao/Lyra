"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs/promises"),os=require("node:os"),path=require("node:path");
const {randomUUID}=require("node:crypto"),{setTimeout:wait}=require("node:timers/promises"),{DatabaseSync}=require("node:sqlite");
const {connect}=require("./runtime.cjs"),{createDotProactiveHandler,reconcileDotProactiveRows}=require("./dot-proactive.cjs");
test("synthetic SQLite fixture; real lyrad list, gate, dismiss, restart and verified session routing", {timeout:110000}, async t=>{
  const home=await fs.mkdtemp(path.join(os.tmpdir(),"lyra-dot-proactive-"));let rt;
  t.after(async()=>{rt?.close();const base=await fs.realpath(os.tmpdir()),target=await fs.realpath(home);
    assert.equal(path.dirname(target).toLowerCase(),base.toLowerCase());assert.match(path.basename(target),/^lyra-dot-proactive-[a-zA-Z0-9]+$/);
    await fs.rm(target,{recursive:true,force:true,maxRetries:30,retryDelay:100});
  });
  let rows=[],hints=0,changes=0,coreCalls=[];
  const start=async()=>{rt=await connect(home,(event,name)=>{if(name==="agent.runtime"&&event.kind==="proactiveChanged")hints++;});};
  await start();
  const call=async (m,p)=>{coreCalls.push(m);return await rt.call(m,p);};
  const ctx={isCurrent:()=>true,canOpenLinked:async id=>{try{const r=await call("agent.session.readWindow",{sessionId:id,messageLimit:1});return r.id===id&&!r.ephemeral;}catch{return false;}},acceptSession:async id=>!!await ctx.canOpenLinked(id)};
  const h=createDotProactiveHandler({call,msg:s=>s,allowsSource:()=>true,replaceRows:async fresh=>{
    const next=reconcileDotProactiveRows(rows,fresh);if(JSON.stringify(rows)!==JSON.stringify(next)){rows=next;changes++;}
  }});
  const ids=Array.from({length:4},()=>"proactive-"+randomUUID());
  const sid=(await call("agent.session.create",{title:"isolated reminder chat"})).id;
  await configure({proactiveEnabled:true,proactiveDisabledTriggers:[]},s=>s.enabled&&!s.disabledTriggers.length);
  await h.refresh();assert.deepEqual(rows,[]);
  const db=new DatabaseSync(path.join(home,"runtime","memory.sqlite"));
  try {
    const add=db.prepare("INSERT INTO proactive_events (id,trigger_type,title,reason,source_json,mode,status,session_id,created_at) VALUES (?, 'memory_conflict', 'Synthetic event','Synthetic reason','{}','draft_message','pending',?,?)");
    for(const [i,id] of ids.entries())add.run(id,[null,sid,"missing-fixture-session",null][i],new Date(Date.now()-1000*i).toISOString());
  }finally{db.close();}
  await Promise.all([h.refresh(),h.refresh(),h.refresh()]);assert.equal(rows.length,4);assert.equal(changes,1);
  rows[0].read=true; rows[0].proactiveHidden=true;await h.refresh();assert.equal(changes,1);
  assert(!rows.some(r=>"source" in r||r.sessionId)); // only a guarded open response grants a canonical session handle
  await assert.rejects(h({action:"dismiss",id:"proactive-unknown"},ctx),/expired/);
  await assert.rejects(h({action:"open",id:ids[0],sessionId:sid},ctx),/expired/);
  await assert.rejects(h({action:"dismiss",id:ids[0]},{...ctx,isCurrent:()=>false}),/unavailable/);
  async function configure(p,matches){await call("agent.config.update",p); for(let i=0;i<100;i++){const s=await call("agent.proactive.list",{limit:1});if(matches(s))return;await wait(100);}throw Error("isolated state file did not flush");}
  await configure({proactiveEnabled:false},s=>!s.enabled); await h.refresh();assert.equal(rows.length,0);await assert.rejects(h({action:"dismiss",id:ids[3]},ctx),/expired/);
  await configure({proactiveEnabled:true,proactiveDisabledTriggers:["memory_conflict"]},s=>s.enabled&&s.disabledTriggers.includes("memory_conflict"));await h.refresh();assert.equal(rows.length,0);
  await configure({proactiveEnabled:true,proactiveDisabledTriggers:[]},s=>s.enabled&&!s.disabledTriggers.length);await h.refresh();assert.equal(rows.length,4);
  await Promise.allSettled([h({action:"dismiss",id:ids[3]},ctx),h({action:"dismiss",id:ids[3]},ctx)]).then(a=>assert.deepEqual(a.map(x=>x.status),["fulfilled","rejected"]));
  assert.equal(coreCalls.filter(m=>m==="agent.proactive.dismiss").length,1);
  assert.equal(rows.length,3);
  const version=(await call("agent.proactive.list",{})).openSessionVersion;
  if(version===2){
    const r=await h({action:"open",id:ids[1]},ctx);assert.equal(r.sessionId,sid);
    assert.equal(rows.length,2);await assert.rejects(h({action:"open",id:ids[2]},ctx),/missingSession/);
    const fresh=await h({action:"open",id:ids[0]},ctx);assert(fresh.sessionId&&fresh.sessionId!==sid);assert.equal(rows.length,1);
    assert(hints>=3,"real core change events after actions");
  }else{
    assert.notEqual(process.env.LYRA_REQUIRE_PROACTIVE_V2,"1","isolated acceptance needs the newly built core");
    await assert.rejects(h({action:"open",id:ids[1]},ctx),/upgrade/);
    assert(!coreCalls.includes("agent.proactive.openSession"));
    t.diagnostic("Pre-v2 native build: unsafe open capability correctly disabled; canonical linked-session and change-event tests require a newly built v2 core.");
  }
  rt.close();rt=undefined;await start();await h.refresh();assert(!rows.some(r=>r.proactiveId===ids[3]));
  assert((await call("agent.proactive.list",{status:"dismissed"})).events.some(e=>e.id===ids[3]));
});