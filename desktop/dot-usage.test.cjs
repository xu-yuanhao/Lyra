"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { DatabaseSync } = require("node:sqlite");
const { connect } = require("./runtime.cjs");
const { createDotUsageHandler } = require("./dot-usage.cjs");

test("real isolated lyrad: local days, reported zero vs missing, multiple sessions, cache and concurrent chat read", {timeout:120000}, async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(),"lyra-dot-usage-"));
  const days = ms => new Date(ms).toISOString().slice(0,10);
  const sampleDay = Date.now() - 5*86400000;
  const first = days(sampleDay), second = days(sampleDay+86400000), third = days(sampleDay+2*86400000);
  const a = first+"T14:59:00Z", b = first+"T15:01:00Z", c = second+"T15:01:00Z";
  const zone = "Asia/Tokyo";
  let rt;
  const start = () => connect(home, () => {}, () => {throw Error("test forbids external host operations");});
  t.after(async() => {rt?.close(); if(path.dirname(home) !== os.tmpdir() || !path.basename(home).startsWith("lyra-dot-usage-")) throw Error("unsafe temp path");
    await fs.rm(home,{recursive:true,force:true,maxRetries:12,retryDelay:100});});
  rt = await start();
  const init = createDotUsageHandler({call:rt.call,getTimeZone:()=>zone});
  const empty = await init({action:"read",days:28});
  assert.equal(empty.all.sessions,0); assert.equal(empty.all.input,null);
  const ids = [], sessionCount = 16, msgsPerSession=800;
  for (let i=0;i<sessionCount;i++) {
    const {id}=await rt.call("agent.session.create",{workingDir:home});
    assert.match(id,/^[a-zA-Z0-9_-]+$/);ids.push(id);
  }
  rt.close(); rt=undefined;
  const perTurn=(iso, usage) => ({startedAtIso:iso,completedAtIso:iso,state:"completed",
    providerMetadata:{providerAttempts:[{outcome:"visible_final",model:"local"}], ...(usage ? {providerUsage:usage} : {})}});
  for(const [i,id] of ids.entries()){
    const file=path.join(home,"runtime","sessions",id,"session.sqlite");
    await fs.access(file);
    const db=new DatabaseSync(file);
    try { db.exec("BEGIN IMMEDIATE");
      const turns = i === 0 ? [perTurn(a,{inputTotal:100,output:20,cacheRead:40,cacheWrite:5,telemetryIncomplete:true}),perTurn(b,{inputTotal:0,output:0}),perTurn(c)]
        : i === 1 ? [perTurn(a,{inputTotal:7,output:3})] : [];
      db.prepare("UPDATE session_bundle SET runtime_turns_json = ? WHERE id=1").run(JSON.stringify(turns));
      const insert=db.prepare("INSERT INTO session_dialog (msg_id,ordinal,role,content_raw,created_at_ms,created_at_iso,updated_at_ms,updated_at_iso) VALUES (?,?,?,?,?,?,?,?)");
      for(let j=0;j<msgsPerSession;j++){
        const at=[a,b,c][j%3], msgId="m-"+i+"-"+j;
        insert.run(msgId,j,"user",JSON.stringify({id:msgId,role:"user",content:"fixture",createdAt:at}),Date.parse(at),at,Date.parse(at),at);
      }
      db.exec("COMMIT");
    } finally {db.close();}
  }
  rt=await start();
  // Load the service's startup index without preloading archived transcripts.
  await rt.call("agent.session.list",{});
  let calls=0; const h=createDotUsageHandler({getTimeZone:()=>zone,call:(...args)=>{calls++;return rt.call(...args);}});
  for (const bad of [{action:"read",days:7},{action:"read",days:28,workingDir:"foreign"},{action:"delete",days:28}])
    await assert.rejects(h(bad),/invalidRequest/);
  assert.equal(calls,0);
  const startMs=performance.now();
  const cold = h({action:"read",days:28}).then(result=>({result,ms:performance.now()-startMs}));
  const ranges = [365,90,28,365].map(days=>h({action:"read",days}));
  await new Promise(resolve=>setImmediate(resolve));
  const chatStart=performance.now(); const chat=rt.call("agent.session.list",{}).then(()=>performance.now()-chatStart);
  const [{result,ms:coldMs},multi,chatMs]=await Promise.all([cold,Promise.all(ranges),chat]);
  assert.deepEqual(multi.map(r=>r.buckets.length),[365,90,28,365]); assert.equal(calls,1);
  assert.equal(result.all.sessions,sessionCount); assert.equal(result.all.reported,3); assert.equal(result.all.eligible,4);
  assert.equal(result.all.incomplete,1); assert.equal(result.all.input,107); assert.equal(result.all.output,23);
  assert.equal(result.all.cacheRead,40); assert.equal(result.all.cacheWrite,5); assert.equal(result.activeDays,3);
  const series=Object.fromEntries(result.buckets.map(x=>[x.date,x]));
  assert.equal(series[first].tokens,130);assert.equal(series[second].tokens,0);assert.deepEqual(series[third],{date:third,tokens:null,active:true});
  const baseline=performance.now();await rt.call("agent.session.list",{});const baseMs=performance.now()-baseline;
  const cachedStart=performance.now();await h({action:"read",days:90});const cachedMs=performance.now()-cachedStart;
  assert.equal(calls,1);h.invalidate();await h({action:"read",days:90});assert.equal(calls,2);
  t.diagnostic(JSON.stringify({platform:process.platform,node:process.version,sessions:sessionCount,messages:sessionCount*msgsPerSession,
    coldUsageMs:+coldMs.toFixed(1),overlappingSessionListMs:+chatMs.toFixed(1),warmSessionListBaselineMs:+baseMs.toFixed(1),cachedRangeMs:+cachedMs.toFixed(1)}));
});

test("failed real-call path leaks neither core errors nor extra projection data, and can retry",async()=>{
  let calls=0;
  const h=createDotUsageHandler({call:async()=>{calls++;throw Error("private-path");}});
  await assert.rejects(h({action:"read",days:28}),/^Error: dotUsage.readFailed$/);
  await assert.rejects(h({action:"read",days:28}),/^Error: dotUsage.readFailed$/);
  assert.equal(calls,2);
});
