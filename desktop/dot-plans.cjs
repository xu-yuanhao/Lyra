"use strict";
const { randomUUID } = require("node:crypto");

const reason = (error) => ({ kind: "error", error });
const validId = (v) => typeof v === "string" && /^[a-zA-Z0-9_.:-]{1,180}$/.test(v);
const actions = {
  read: [], save: ["baseVersionId","markdown"], prepareDelete: ["baseVersionId"],
  delete: ["baseVersionId","token"], cancelDelete: ["baseVersionId","token"],
  review: ["baseVersionId"],
};
function createDotPlansHandler({ call }) {
  const tickets = new WeakMap();
  return async function dispatch(req, ctx) {
    if (!req || typeof req !== "object" || Array.isArray(req) || !ctx ||
        !Object.hasOwn(actions, req.action) || !validId(req.projectId) || !validId(req.planId)) return reason("invalid");
    const { action, projectId, planId, baseVersionId, token } = req;
    const allowed = new Set(["action","projectId","planId",...actions[action]]);
    if (Object.keys(req).some((k) => !allowed.has(k)) ||
        (action !== "read" && !validId(baseVersionId)) ||
        (actions[action].includes("token") && !validId(token)) ||
        (action === "save" && (typeof req.markdown !== "string" || !req.markdown.trim() ||
          Buffer.byteLength(req.markdown, "utf8") > 512 * 1024))) return reason("invalid");
    try {
      if (!ctx.owner || !ctx.knownPlan(projectId,planId)) return reason("scope");
      let ticket;
      if (action === "delete" || action === "cancelDelete") {
        ticket = tickets.get(ctx.owner);
        if (!ticket || ticket.token !== token || ticket.projectId !== projectId ||
            ticket.planId !== planId || ticket.version !== baseVersionId || ticket.until <= Date.now()) return reason("changed");
        tickets.delete(ctx.owner);
        if (action === "cancelDelete") return {kind:"cancelled"};
      }
      const workingDir = await ctx.projectDirectory(projectId);
      if (!workingDir || typeof workingDir !== "string") return reason("scope");
      const data = await call("agent.plan.read", {workingDir, planId});
      const p = data?.plan, v = data?.currentVersion;
      if (data?.workingDir !== workingDir || !p || p.planId !== planId || !p.projectKey ||
          p.projectKey !== data.projectKey || !v || !validId(v.versionId) ||
          p.currentVersionId !== v.versionId || typeof v.markdown !== "string") return reason("scope");
      if (ticket && (ticket.workingDir !== workingDir || ticket.sessionId !== p.sessionId)) return reason("changed");
      if (action !== "read" && baseVersionId !== v.versionId) return reason("changed");
      let active = false, referenced = false, safe = false;
      if (validId(p.sessionId)) {
        const s = await call("agent.session.readWindow", {sessionId:p.sessionId,messageLimit:1,toolOutputPreviewChars:1})
          .catch(() => null);
        if (s && (s.id !== p.sessionId || s.workingDir !== workingDir || s.ephemeral ||
                  s.projectBound === false || s.workingDirIsHome === true)) return reason("scope");
        referenced = s?.plan?.activePlanId === planId || s?.projectTodo?.planId === planId;
        active = !!s && s.plan?.activePlanId === planId && s.plan?.activeVersionId === v.versionId;
        safe = !!s && !s.activeTurnId && s.turnStatus !== "running" && s.follow?.running !== true &&
          !["executing","executing_todo","todo_required","planning"].includes(p.status);
      }
      const checked = data.supportsCheckedMutation === true;
      // Snapshot's opaque annotations stay inside the trusted process; never let a renderer replace them.
      const canEdit = checked && active && safe && Array.isArray(v.annotations);
      const canDelete = checked && safe && !referenced && validId(p.sessionId);
      const canReview = active && p.status === "reviewing" && typeof ctx.openReview === "function";
      if (action === "read") return {kind:"plan",planId,version:v.versionId,markdown:v.markdown,
        title:typeof p.title === "string" ? p.title : "",annotationCount:Array.isArray(v.annotations)?v.annotations.length:0,
        canEdit,canDelete,canReview};
      if (!ctx.knownPlan(projectId,planId) || await ctx.projectDirectory(projectId) !== workingDir) return reason("scope");
      if (action === "review") {
        if (!canReview) return reason("changed");
        const { gates } = await call("agent.userGate.list",{sessionId:p.sessionId});
        if (!Array.isArray(gates) || !gates.some(g => g.kind === "plan_review" && g.sessionId === p.sessionId &&
              g.payload?.activeVersionId === baseVersionId && !g.autoResolveInFlight)) return reason("changed");
        await ctx.openReview(p.sessionId);
        return {kind:"opened"};
      }
      if (!checked) return reason("unsupported");
      if (action === "save") {
        if (!canEdit) return reason("changed");
        const s = await call("agent.plan.revise", {sessionId:p.sessionId,planId,baseVersionId,expectedWorkingDir:workingDir,
          markdown:req.markdown,source:"user_edit"});
        if (s?.id !== p.sessionId || s.plan?.activePlanId !== planId || !validId(s.plan.activeVersionId) ||
            s.plan.activeVersionId === baseVersionId || s.plan.markdown !== req.markdown) return reason("failed");
        return {kind:"saved", version:s.plan.activeVersionId, markdown:s.plan.markdown, metadataPending:s.metadataPending === true};
      }
      if (!canDelete) return reason("changed");
      if (action === "prepareDelete") {
        const record = {token:randomUUID(),projectId,planId,sessionId:p.sessionId,workingDir,version:v.versionId,until:Date.now()+300000};
        tickets.set(ctx.owner,record);
        return {kind:"confirm",token:record.token};
      }
      const out = await call("agent.plan.delete",{workingDir,planId,baseVersionId,expectedSessionId:p.sessionId});
      if (out?.deleted !== true || out.planId !== planId) return reason("changed");
      return {kind:"deleted"};
    } catch (e) {
      return reason(/version mismatch|no longer current|stale|precondition|changed/i.test(String(e?.message)) ? "changed" : "failed");
    }
  };
}
module.exports = {createDotPlansHandler};
