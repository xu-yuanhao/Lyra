"use strict";
const test=require("node:test"), assert=require("node:assert/strict");
const fs=require("node:fs/promises"), path=require("node:path"), os=require("node:os");
const {connect}=require("./runtime.cjs");
const {createDotPolicyHandler}=require("./dot-policy.cjs");
const approved={mode:"approval",effectiveMode:"approval",valid:true,exists:true,canRestrict:false};
const managed={mode:"full_auto",effectiveMode:"full_auto",valid:true,exists:true,canRestrict:true};
const context=()=>({owner:{},isCurrent:()=>true});

test("untrusted scope and renderer-supplied authority are refused before call",async()=>{
  const h=createDotPolicyHandler({call:()=>assert.fail(),confirmRestrict:()=>assert.fail()});
  for(const req of [{action:"setMode",mode:"autonomous"},{action:"restrict",confirmed:true},
    {action:"restrict",owner:{}},{action:"read",credential:"x"},Object.create({action:"read"})])
    await assert.rejects(h(req,context()),/dotPolicy.forbidden/);
  await assert.rejects(h({action:"read"},{owner:{},isCurrent:()=>false}),/dotPolicy.forbidden/);
});
test("adapter projects diagnostics; expansion unsupported; native cancel, close, concurrent change, and failure never claim success",async()=>{
  const ctx=context(); let reads=0,writes=0,state={...managed,configPath:"private",elevationCredentialRef:"private"};
  let confirm=async()=>false, write=()=>assert.fail();
  const h=createDotPolicyHandler({call:async(name,payload)=>{
    if(name==="agent.permissionPolicy.inspect"){reads++;return state;}
    assert.equal(name,"agent.permissionPolicy.restrictToApproval");
    assert.deepEqual(payload,{expectedMode:"full_auto"});writes++;return write();
  },confirmRestrict:(owner,mode)=>{assert.equal(owner,ctx.owner);assert.equal(mode,"full_auto");return confirm();}});
  assert.deepEqual((await h({action:"read"},ctx)).state,managed);
  assert.equal((await h({action:"restrict"},ctx)).outcome,"cancelled");assert.equal(writes,0);
  confirm=async()=>{state=approved;return true;};
  await assert.rejects(h({action:"restrict"},ctx),/dotPolicy.changed/);assert.equal(writes,0);
  state=managed;confirm=async()=>{ctx.isCurrent=()=>false;return true;};
  await assert.rejects(h({action:"restrict"},ctx),/dotPolicy.forbidden/);assert.equal(writes,0);
  ctx.isCurrent=()=>true;confirm=async()=>true;
  write=()=>{throw Error("sensitive failure");};
  await assert.rejects(h({action:"restrict"},ctx),/^Error: dotPolicy.writeFailed$/);
  write=()=>approved;await assert.rejects(h({action:"restrict"},ctx),/dotPolicy.writeFailed/);
  state={...managed,mode:"custom",canRestrict:true};
  await assert.rejects(h({action:"read"},ctx),/invalidResponse/);assert.ok(reads>0);
});

test("isolated real daemon: pure inspect, malformed policy, cancel, restrict and restart; fail closed on pre-capability core",{timeout:90000},async t=>{
  const home=await fs.mkdtemp(path.join(os.tmpdir(),"lyra-dot-policy-"));
  const folder=path.join(home,".lyra","agent"), file=path.join(folder,"permission-policy.json");
  const keys=["HOME","USERPROFILE","APPDATA","LOCALAPPDATA","XDG_CONFIG_HOME","XDG_DATA_HOME"];
  const orig=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  for(const k of keys) process.env[k]=home;
  let rt;
  try{
    const start=()=>connect(home,()=>{},()=>{throw Error("no external operations in policy tests");});
    await fs.mkdir(folder,{recursive:true});
    rt=await start();
    let agree=false;
    const h=createDotPolicyHandler({call:(...args)=>rt.call(...args),confirmRestrict:async()=>agree});
    const ctx=context();
    const safeRead=()=>h({action:"read"},ctx), restrict=()=>h({action:"restrict"},ctx);
    let supported=true;
    try{await safeRead();}catch(e){
      assert.match(e.message,/^dotPolicy.unavailable$/); supported=false;
    }
    // External state fixtures only; no tool actions are run and no real policy is opened.
    const synthetic=JSON.stringify({version:1,mode:"full_auto",rules:[{decision:"allow"}],
      elevationCredentialRef:{id:"synthetic-reference"}});
    if(!supported){
      // Prove legacy validation using only fixture HOME, avoiding legacy ask-all read side effects.
      const original=await rt.call("agent.permissionPolicy.read",{});
      assert.equal(path.normalize(original.configPath),file);assert.equal(original.exists,false);assert.equal(original.mode,"approval");
      await fs.writeFile(file,synthetic);
      await assert.rejects(restrict(),/dotPolicy.unavailable/);
      assert.equal(await fs.readFile(file,"utf8"),synthetic);
      let a=await rt.call("agent.permissionPolicy.setMode",{mode:"approval"});
      assert.equal(a.mode,"approval");assert.equal(a.valid,true);
      rt.close();rt=await start();
      a=await rt.call("agent.permissionPolicy.read",{});
      assert.equal(a.mode,"approval");assert.deepEqual(a.elevationCredentialRef,{id:"synthetic-reference"});
      await fs.writeFile(file,"{");const bad=await rt.call("agent.permissionPolicy.read",{});
      assert.equal(bad.valid,false);assert.equal(bad.effectiveMode,"approval");
      // A directory at the synthetic policy destination forces a genuine OS write failure
      // even when running as an administrator; no ACL modifications or real file paths.
      await fs.rename(file,file+".invalid-fixture");await fs.mkdir(file);
      await assert.rejects(rt.call("agent.permissionPolicy.setMode",{mode:"approval"}));
      assert.ok((await fs.stat(file)).isDirectory());

      if(process.env.LYRA_TEST_REQUIRE_CHECKED_POLICY==="1")
        assert.fail("rebuilt daemon is required: agent.permissionPolicy.inspect unavailable");
      t.diagnostic("Pre-capability core: real legacy restriction/restart verified; desktop safely refused reads/writes. New guarded RPC not verified on this build.");
      return;
    }
    assert.equal((await safeRead()).state.exists,false);
    const legacy=JSON.stringify({version:1,mode:"approval",rules:[{decision:"ask"}]});
    await fs.writeFile(file,legacy);const custom=(await safeRead()).state;
    assert.equal(custom.canRestrict,false);assert.equal(await fs.readFile(file,"utf8"),legacy);
    await fs.writeFile(file,"{");assert.equal((await safeRead()).state.valid,false);
    await assert.rejects(restrict(),/forbidden/);assert.equal(await fs.readFile(file,"utf8"),"{");
    await fs.writeFile(file,synthetic);
    assert.deepEqual((await safeRead()).state,managed);
    assert.equal((await restrict()).outcome,"cancelled");assert.equal(await fs.readFile(file,"utf8"),synthetic);
    agree=true;assert.deepEqual(await restrict(),{state:approved,outcome:"restricted"});
    assert.deepEqual(JSON.parse(await fs.readFile(file,"utf8")).elevationCredentialRef,{id:"synthetic-reference"});
    rt.close();rt=await start();assert.deepEqual((await safeRead()).state,approved);
  } finally {
    rt?.close();
    for(const k of keys){if(orig[k]===undefined)delete process.env[k];else process.env[k]=orig[k];}
    if(path.dirname(home)!==os.tmpdir() || !path.basename(home).startsWith("lyra-dot-policy-"))
      throw Error("invalid isolated test directory");
    await fs.rm(home,{recursive:true,force:true,maxRetries:12,retryDelay:120});
  }
});
