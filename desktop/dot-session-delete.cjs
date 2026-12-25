"use strict";
const { randomUUID } = require("node:crypto");
const fail = (reason) => ({ kind: "error", reason });
const idPattern = /^session-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
// The guarded IPC injects one stable chat-service context per trusted window.
// No renderer-controlled paths, roles, cache keys, or confirmation flags.
function createDotSessionDeleteHandler({ call }) {
  const pending = new WeakMap();
  async function snapshot(sessionId, ctx) {
    if (!ctx.known(sessionId)) return fail("unknown");
    if (ctx.blocked(sessionId)) return fail("busy");
    const s = await call("agent.session.readWindow", {
      sessionId, messageLimit: 1, toolOutputPreviewChars: 256,
    });
    if (!s || s.id !== sessionId || s.ephemeral || !ctx.known(sessionId) ||
        typeof s.workingDir !== "string" || !s.workingDir ||
        typeof s.updatedAt !== "string" || !s.updatedAt) return fail("unknown");
    if (ctx.blocked(sessionId) || s.activeTurnId || s.turnStatus === "running" ||
        s.follow?.running === true) return fail("busy");
    return { workingDir: s.workingDir, updatedAt: s.updatedAt };
  }
  return async (request, ctx) => {
    if (!ctx || !request || typeof request !== "object" ||
        Array.isArray(request)) return fail("invalid");
    const { action, sessionId, token } = request;
    if (!idPattern.test(typeof sessionId === "string" ? sessionId : "") ||
        !["prepare","cancel","commit"].includes(action) ||
        Object.keys(request).some((k) => !["action","sessionId",...(action === "prepare" ? [] : ["token"])].includes(k)))
      return fail("invalid");
    try {
      if (action === "prepare") {
        const p = { sessionId, token: randomUUID(), expires: Date.now() + 300000 };
        pending.set(ctx, p);
        const before = await snapshot(sessionId, ctx);
        if (pending.get(ctx) !== p) return fail("stale");
        if (before.kind === "error") { pending.delete(ctx); return before; }
        p.before = before;
        return { kind: "ready", sessionId, token: p.token };
      }
      const p = pending.get(ctx);
      if (!p || p.sessionId !== sessionId || p.token !== token || !p.before) return fail("stale");
      pending.delete(ctx);
      if (action === "cancel") return { kind: "cancelled" };
      if (p.expires <= Date.now()) return fail("stale");
      const now = await snapshot(sessionId, ctx);
      if (now.kind === "error") return now;
      if (now.workingDir !== p.before.workingDir || now.updatedAt !== p.before.updatedAt)
        return fail("stale");
      if (!ctx.acquire(sessionId)) return fail("busy");
      try {
        const result = await call("agent.session.delete", {
          sessionId, expectedWorkingDir: now.workingDir, expectedUpdatedAt: now.updatedAt,
        });
        if (result?.deleted !== true || result.sessionId !== sessionId) return fail("failed");
        ctx.forget(sessionId);
        return { kind: "deleted", sessionId, cleanupPending: result.cleanupPending === true || result.metadataPending === true };
      } finally { ctx.release(sessionId); }
    } catch { return fail("failed"); }
  };
}
module.exports = { createDotSessionDeleteHandler };