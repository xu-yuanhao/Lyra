"use strict";
const MAX = 100;
const eventId = (id) => typeof id === "string" && /^proactive-[a-zA-Z0-9-]{1,100}$/.test(id);
const session = (id) => typeof id === "string" && id.length > 0 && id.length <= 256 && !/[\\/\x00-\x1f]/.test(id);
const text = (s, n) => typeof s === "string" ? s.slice(0,n) : "";
const rowId = (id) => "dot-proactive:"+id;
function eventTime(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const n = Number(value), d = Number.isFinite(n) && String(value).trim() ? (Math.abs(n)<1e11?n*1000:n) : Date.parse(value);
  return Number.isSafeInteger(d) && Number.isFinite(new Date(d).valueOf()) ? d : null;
}
// Keeps read/clear history in the existing notification store. Never promotes an event
// into the legacy trusted-session allowlist and never sends a second OS notification.
function reconcileDotProactiveRows(rows, pending) {
  const old = new Map(rows.filter(r=>r.proactiveId).map(r=>[r.proactiveId,r]));
  const next = rows.filter(r=>!r.proactiveId);
  for (const e of pending) {
    const prior = old.get(e.proactiveId);
    next.push({...e, read:prior?.read===true, ...(prior?.proactiveHidden ? {proactiveHidden:true} : {})});
  }
  return next.sort((a,b)=>b.time-a.time);
}
function createDotProactiveHandler({call, replaceRows, msg, allowsSource=()=>false}) {
  const error = key=>Error(msg("dotProactive."+key));
  let sequence=Promise.resolve(), syncing, dirty=false;
  function serial(fn) { const run=sequence.then(fn); sequence=run.catch(()=>{}); return run; }
  async function load(){
    const result=await call("agent.proactive.list",{status:"pending",limit:500});
    if (!result || typeof result.enabled!=="boolean" || !Array.isArray(result.events) || !Array.isArray(result.disabledTriggers)) throw error("unavailable");
    const output=[], sources=new Map(), disabled=new Set(result.disabledTriggers);
    const openReady=result.openSessionVersion===2;
    if (result.enabled) for (const e of result.events) {
      if (!e || !eventId(e.id) || sources.has(e.id) || e.status!=="pending" || disabled.has(e.triggerType)) continue;
      const linked=e.sessionId==null?null:e.sessionId;
      if (linked!==null && (!session(linked) || !allowsSource(linked))) continue;
      const time=eventTime(e.createdAt);
      if (time===null || !text(e.title,240)) continue;
      sources.set(e.id,linked);
      output.push({id:rowId(e.id),proactiveId:e.id,sessionId:"",title:text(e.title,240),label:text(e.reason,600),time,openReady});
      if (output.length===MAX) break;
    }
    return {output,sources,openReady};
  }
  async function reload(){const result=await load(); await replaceRows(result.output); return result;}
  function refresh(){
    dirty=true;
    if (!syncing) syncing=serial(async()=>{do {dirty=false; await reload();}while(dirty);}).finally(()=>{syncing=undefined;});
    return syncing;
  }
  async function dispatch(q,c) {
    if (!q || typeof q!=="object" || !c || !c.isCurrent?.() || Array.isArray(q)) throw error("unavailable");
    if (q.action==="list" && Object.keys(q).length===1) {await refresh();return {ok:true};}
    if (!["dismiss","open"].includes(q.action) || Object.keys(q).length!==2 || !eventId(q.id)) throw error("expired");
    return serial(async()=>{
      const {sources,openReady}=await reload(); const id=q.id;
      if (!c.isCurrent() || !sources.has(id)) throw error("expired");
      if (q.action==="dismiss"){
        const r=await call("agent.proactive.dismiss",{id});
        if (r?.eventId!==id || r?.status!=="dismissed") throw error("unavailable");
        await reload();return {ok:true};
      }
      if (!openReady) throw error("upgrade");
      const linked=sources.get(id);
      if (linked!==null && !await c.canOpenLinked(linked)) throw error("missingSession");
      if (!c.isCurrent()) throw error("expired");
      const r=await call("agent.proactive.openSession",{id});
      const sid=r?.sessionId;
      if(!session(sid) || r?.event?.id!==id || r.event.status!=="opened" || r.event.openedSessionId!==sid || (linked!==null && sid!==linked)) throw error("unavailable");
      if (!c.isCurrent() || !await c.acceptSession(sid,id,linked===null)) throw error("missingSession");
      await reload();return {ok:true,sessionId:sid};
    });
  }
  dispatch.refresh=refresh;
  dispatch.drain=()=>sequence;
  return dispatch;
}
module.exports={createDotProactiveHandler,reconcileDotProactiveRows};