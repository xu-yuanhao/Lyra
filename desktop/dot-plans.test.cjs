"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { DatabaseSync } = require("node:sqlite");
const { setTimeout: delay } = require("node:timers/promises");
const { connect } = require("./runtime.cjs");
const { createDotPlansHandler } = require("./dot-plans.cjs");

// Bootstrap ONLY disconnected synthetic session blobs; plan versions, revisions, lists
// and subsequent reads/deletes all go through the real daemon and SQLite repository.
test("project plan reader/editor with two isolated project stores and a real daemon", {timeout:100000}, async t=>{
  const home=await fs.mkdtemp(path.join(os.tmpdir(),"lyra-dot-plans-"));
  let rt, dirs={}, ids={}, versions={};
  const start=async()=>{rt=await connect(home,()=>{},()=>{throw Error("external host calls disallowed");});};
  const stop=async()=>{rt?.close();rt=undefined;await delay(400);};
  const api=(m,p)=>rt.call("agent."+m,p);
  t.after(async()=>{await stop();if(path.dirname(home)!==os.tmpdir()||!path.basename(home).startsWith("lyra-dot-plans-"))throw Error("unsafe temp path");
    await fs.rm(home,{recursive:true,force:true,maxRetries:10,retryDelay:120});});
  const annotations=[{id:"fixture-note",content:"Keep this annotated span.",range:[0,8]}];
  await start();
  for(const key of ["a","b"]){
    dirs[key]=path.join(home,key,"same"); await fs.mkdir(dirs[key],{recursive:true});
    await api("projects.register",{workingDir:dirs[key]});
    const s=await api("session.create",{workingDir:dirs[key]});
    assert.match(s.id,/^[a-zA-Z0-9_-]+$/);ids[key]=s.id;
    dirs[key]=s.workingDir;
  }
  await stop();
  for(const key of ["a","b"]){
    const file=path.join(home,"runtime","sessions",ids[key],"session.sqlite");await fs.access(file);
    const db=new DatabaseSync(file);
    try{
      const s=JSON.parse(db.prepare("select snapshot_json from session_bundle where id=1").get().snapshot_json);
      s.projectBound=true;s.workingDirIsHome=false;
      s.plan={activePlanId:"plan-"+key,activeVersionId:"seed-"+key,title:"Project "+key,phase:"reviewing",
        markdown:"seed",annotations,review:{status:"pending"}};
      db.prepare("update session_bundle set snapshot_json=? where id=1").run(JSON.stringify(s));
    }finally{db.close();}
  }
  await start();
  for(const key of ["a","b"]){
    const s=await api("plan.revise",{sessionId:ids[key],planId:"plan-"+key,baseVersionId:"seed-"+key,
      markdown:"Body "+key,annotations});
    versions[key]=s.plan.activeVersionId;
  }
  let injectSyncPending=false, reviseRequests=0;
  const h=createDotPlansHandler({call:async (method,payload)=>{
    if(method==="agent.plan.revise") reviseRequests++;
    const value=await rt.call(method,payload);
    // Inject the post-commit metadata signal only; all plan content, versions,
    // persistence and decisions are returned by the real daemon.
    return method==="agent.plan.revise" && injectSyncPending ? {...value,metadataPending:true}:value;
  }});
  const ctx={owner:{},knownPlan:(key,id)=>id==="plan-"+key,projectDirectory:async key=>dirs[key]};
  const run=(action,extra={},key="a",context=ctx)=>h({action,projectId:key,planId:"plan-"+key,...extra},context);
  await t.test("reads exact current versions, not unrelated histories, annotations or local paths",async()=>{
    for(const key of ["a","b"]){
      const v=await run("read",{},key);assert.equal(v.kind,"plan");assert.equal(v.markdown,"Body "+key);
      assert.equal(v.version,versions[key]);assert.equal(v.annotationCount,1);
      for(const prop of ["versions","sessionId","workingDir","annotations","projectTodo"])assert.ok(!(prop in v));
    }
    assert.equal((await run("read",{planId:"plan-b"})).error,"scope");
    assert.equal((await run("read",{workingDir:dirs.b})).error,"invalid");
    assert.equal((await run("save",{baseVersionId:"outdated",markdown:"stale"})).error,"changed");
    const c=await api("plan.read",{workingDir:dirs.a,planId:"plan-a"});
    assert.equal(c.currentVersion.markdown,"Body a");assert.deepEqual(c.currentVersion.annotations,annotations);
    assert.equal((await run("delete",{baseVersionId:versions.a,token:"never-issued"})).error,"changed");
  });
  await t.test("checked mutations, cancel, replay, stale save and permanent deletion across restart",async()=>{
    const cap=await api("plan.read",{workingDir:dirs.a,planId:"plan-a"});
    if(cap.supportsCheckedMutation!==true){
      assert.equal((await run("save",{baseVersionId:versions.a,markdown:"forbidden"})).error,"unsupported");
      assert.equal((await run("prepareDelete",{baseVersionId:versions.a})).error,"unsupported");
    }
    assert.equal(cap.supportsCheckedMutation,true,"integration requires an updated checked-mutation daemon; older binaries remain read-only");
    const v=await run("read");assert.equal(v.canEdit,true);assert.equal(v.canDelete,false);
    assert.equal((await run("prepareDelete",{baseVersionId:v.version})).error,"changed");
    injectSyncPending=true;
    const saved=await run("save",{baseVersionId:v.version,markdown:"Edited A"});
    injectSyncPending=false;
    assert.equal(saved.kind,"saved");assert.equal(saved.metadataPending,true);
    assert.equal(saved.markdown,"Edited A");assert.equal(reviseRequests,1);
    const revised=await run("read");assert.notEqual(revised.version,v.version);assert.equal(revised.markdown,"Edited A");
    assert.equal(saved.version,revised.version);
    assert.equal((await run("save",{baseVersionId:v.version,markdown:"lost update"})).error,"changed");
    const c=await api("plan.read",{workingDir:dirs.a,planId:"plan-a"});
    assert.equal(c.currentVersion.parentVersionId,v.version);assert.deepEqual(c.currentVersion.annotations,annotations);
    await stop();await start();
    const reopened=await run("read");assert.equal(reopened.markdown,"Edited A");
    assert.equal(reopened.version,revised.version);assert.equal(reopened.canEdit,true);
    // Mint a historical-plan fixture while the daemon is closed. The real store still holds both revisions.
    await stop();
    const file=path.join(home,"runtime","sessions",ids.a,"session.sqlite");
    const db=new DatabaseSync(file);try{
      const s=JSON.parse(db.prepare("select snapshot_json from session_bundle where id=1").get().snapshot_json);
      s.plan=null;s.projectTodo=null;db.prepare("update session_bundle set snapshot_json=? where id=1").run(JSON.stringify(s));
    }finally{db.close();}
    await start();
    const hist=await run("read");assert.equal(hist.canDelete,true);assert.equal(hist.canEdit,false);
    const staged=await run("prepareDelete",{baseVersionId:hist.version});assert.equal(staged.kind,"confirm");
    assert.equal((await run("delete",{baseVersionId:hist.version,token:staged.token},"a",{...ctx,owner:{}})).error,"changed");
    assert.equal((await run("cancelDelete",{baseVersionId:hist.version,token:staged.token})).kind,"cancelled");
    assert.equal((await run("delete",{baseVersionId:hist.version,token:staged.token})).error,"changed");
    const d=await run("prepareDelete",{baseVersionId:revised.version});assert.equal(d.kind,"confirm");
    assert.equal((await run("delete",{baseVersionId:revised.version,token:d.token})).kind,"deleted");
    assert.equal((await api("plan.list",{workingDir:dirs.a})).plans.length,0);
    await stop();await start();assert.equal((await api("plan.list",{workingDir:dirs.a})).plans.length,0);
    assert.equal((await run("read",{},"b")).markdown,"Body b");
  });
});
