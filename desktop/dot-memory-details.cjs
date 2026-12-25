"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const id = v => typeof v === "string" && v.length > 0 && v.length <= 512 && !/[\x00-\x1f]/.test(v);
const plain = v => v != null && typeof v === "object" && !Array.isArray(v);
const keys = (v, list) => plain(v) && Object.keys(v).length === list.length && list.every(k => Object.hasOwn(v, k));
const numeric = ["ftsScore","vectorScore","metadataRelevance","confidenceBoost","accessFrequencyBoost","graphBoost","recencyBoost","decayPenalty","contradictionPenalty","finalScore","halfLifeDays","ageDays","retention"];
function createDotMemoryDetailsHandler({call, msg, exportDir, showItemInFolder}) {
  const batches = new WeakMap();
  const fail = (k = "dotMemoryDetails.denied") => { throw new Error(msg(k)); };
  const check = (v, k) => { if (!v) fail(k); };
  const live = c => check(plain(c?.owner) && c.isCurrent?.() === true);
  const maintenance = c => { live(c); check(c.allowGlobalExport === true && c.sessionId == null && c.projectId == null); };
  async function snapshot(c) {
    live(c);
    check(id(c.sessionId) && Object.hasOwn(c, "projectId") && (c.projectId === null || id(c.projectId)) && Object.hasOwn(c,"workingDir"));
    const snap = await call("agent.memory.snapshot", {sessionId:c.sessionId});
    live(c);
    check(snap?.session?.sessionId === c.sessionId && (snap.session.workingDir ?? null) === c.workingDir && Array.isArray(snap.runtimeTurns));
    return snap.runtimeTurns.filter(v => v.sessionId === c.sessionId && id(v.runtimeTurnId)).map(v => v.runtimeTurnId);
  }
  function project(record, projectId) {
    if (!plain(record) || !id(record.id) || typeof record.fact !== "string") return null;
    if (!(record.scope === "global" && record.projectId == null) &&
        !(record.scope === "project" && projectId !== null && record.projectId === projectId)) return null;
    const b = record.scoreBreakdown;
    const factors = numeric.filter(k => Number.isFinite(b?.[k])).map(k => ({key:k,value:b[k]}));
    const matchedBy = Array.isArray(b?.matchedBy) ? b.matchedBy.filter(x => typeof x === "string") : [];
    return {id:record.id, fact:record.fact, scope:record.scope, factors, matchedBy,
      ...(Number.isFinite(record.score) ? {score:record.score} : {})};
  }
  async function fileInfo(p) {
    // A core result must name a real direct child of the configured exports directory.
    check(typeof p === "string" && path.isAbsolute(p) && path.dirname(path.resolve(p)) === path.resolve(exportDir),"dotMemoryDetails.unavailable");
    const [base, actual, link] = await Promise.all([fs.realpath(exportDir),fs.realpath(p),fs.lstat(p,{bigint:true})]);
    check(link.isFile() && !link.isSymbolicLink() && path.dirname(actual) === base,"dotMemoryDetails.unavailable");
    return {actual, stamp:[link.dev,link.ino,link.size,link.mtimeNs,link.birthtimeNs].join(":")};
  }
  async function handler(req,c) {
    live(c);
    if (keys(req,["action","ticket"]) && req.action === "reveal" && id(req.ticket)) {
      maintenance(c);
      const batch = batches.get(c.owner);
      const file = batch?.get(req.ticket);
      check(file,"dotMemoryDetails.unavailable");
      try {
        const now = await fileInfo(file.actual);
        maintenance(c);
        check(batches.get(c.owner) === batch && file.actual === now.actual && file.stamp === now.stamp,"dotMemoryDetails.unavailable");
        await showItemInFolder(file.actual);
      } catch { fail("dotMemoryDetails.unavailable"); }
      return {revealed:true};
    }
    if (keys(req,["action","sessionId"]) && req.action === "turns" && req.sessionId === c.sessionId) {
      return {turns:await snapshot(c)};
    }
    check(keys(req,["action","sessionId","turnId"]) && req.action === "explain" && req.sessionId === c.sessionId && id(req.turnId));
    const turns = await snapshot(c);
    check(turns.includes(req.turnId));
    const res = await call("agent.memory.explainInjection",{sessionId:c.sessionId,turnId:req.turnId});
    live(c);
    check(res?.sessionId === c.sessionId && res.turnId === req.turnId && Array.isArray(res.selected));
    const selected = res.selected.map(v => project(v,c.projectId)).filter(Boolean);
    return {turnId:req.turnId,selected,notRecorded:res.reason === "no_memory_injection_recorded"};
  }
  // Deliberately NOT an IPC operation. Called exclusively by the confirmed existing export action.
  // Start a batch BEFORE calling the core; starting again invalidates all old tickets.
  handler.beginExport = function beginExport(kind,c) {
    maintenance(c);
    check(kind === "export" || kind === "projectFiles");
    const batch = new Map();
    batches.set(c.owner,batch);
    return async result => {
      maintenance(c); check(batches.get(c.owner) === batch);
      const {layerProjections:l,promptCache:pc} = result;
      const paths = [l?.sharedMarkdownPath,l?.frozenMarkdownPath,pc?.markdownPath];
      if (kind === "export") paths.unshift(result.jsonlPath,result.markdownPath);
      const files=[];
      for (const p of new Set(paths.filter(x => x != null))) {
        try {
          const f = await fileInfo(p);
          const ticket = randomUUID();
          batch.set(ticket,f); files.push({ticket,name:path.basename(f.actual)});
        } catch { fail("dotMemoryDetails.unavailable"); }
      }
      maintenance(c); check(batches.get(c.owner) === batch && files.length > 0,"dotMemoryDetails.unavailable");
      return {files};
    };
  };
  handler.clear = owner => batches.delete(owner);
  return handler;
}
module.exports = {createDotMemoryDetailsHandler};
