"use strict";

// A deliberately one-way settings surface. No mode, rule, credential,
// pathname, or confirmation boolean is accepted from the renderer.
const presets = new Set(["approval", "full_auto", "autonomous"]);
function decode(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.exists !== "boolean" ||
      typeof raw.valid !== "boolean" || typeof raw.canRestrict !== "boolean" ||
      !(presets.has(raw.mode) || raw.mode === "custom") ||
      !presets.has(raw.effectiveMode) ||
      (raw.mode !== "custom" && raw.mode !== raw.effectiveMode) ||
      (!raw.valid && (raw.mode !== "custom" || raw.effectiveMode !== "approval")) ||
      (!raw.exists && (!raw.valid || raw.mode !== "approval")) ||
      (raw.canRestrict && !(raw.exists && raw.valid &&
        (raw.mode === "full_auto" || raw.mode === "autonomous"))))
    throw Error("dotPolicy.invalidResponse");
  return { mode: raw.mode, effectiveMode: raw.effectiveMode, valid: raw.valid,
    exists: raw.exists, canRestrict: raw.canRestrict };
}
function same(a, b) {
  return a.mode === b.mode && a.effectiveMode === b.effectiveMode &&
    a.valid === b.valid && a.exists === b.exists && a.canRestrict === b.canRestrict;
}
function createDotPolicyHandler({call, confirmRestrict}) {
  if (typeof call !== "function" || typeof confirmRestrict !== "function")
    throw TypeError("dotPolicy.missingHost");
  let changing = false;
  const errors = new Set(["dotPolicy.invalidResponse", "dotPolicy.unavailable",
    "dotPolicy.forbidden", "dotPolicy.changed", "dotPolicy.writeFailed"]);
  const check = ctx => { if (!ctx || typeof ctx.isCurrent !== "function" ||
    !ctx.owner || ctx.isCurrent() !== true) throw Error("dotPolicy.forbidden"); };
  const read = async ctx => {
    check(ctx);
    // Legacy .read can migrate an ask-all file as a side effect. Never fall back.
    let raw;
    try { raw = await call("agent.permissionPolicy.inspect", {}); }
    catch { throw Error("dotPolicy.unavailable"); }
    check(ctx); return decode(raw);
  };
  return async function dispatch(req, ctx) {
    if (!req || typeof req !== "object" || !Object.hasOwn(req, "action") ||
        Object.keys(req).length !== 1 || !["read", "restrict"].includes(req.action))
      throw Error("dotPolicy.forbidden");
    check(ctx);
    if (req.action === "read") return {state:await read(ctx), outcome:"read"};
    if (changing) throw Error("dotPolicy.busy");
    changing = true;
    try {
      const before = await read(ctx);
      if (!before.canRestrict) throw Error("dotPolicy.forbidden");
      // Owner-bound native modal; no renderer-produced token stands for a human.
      const agreed = await confirmRestrict(ctx.owner, before.mode);
      check(ctx);
      if (agreed !== true) return {state:await read(ctx), outcome:"cancelled"};
      const current = await read(ctx);
      if (!same(before, current)) throw Error("dotPolicy.changed");
      check(ctx);
      let result;
      try { result = decode(await call("agent.permissionPolicy.restrictToApproval",
        {expectedMode: current.mode})); }
      catch { throw Error("dotPolicy.writeFailed"); }
      check(ctx);
      const actual = await read(ctx);
      if (result.mode !== "approval" || actual.mode !== "approval" ||
          !actual.valid || !actual.exists || !same(result, actual))
        throw Error("dotPolicy.writeFailed");
      return {state:actual, outcome:"restricted"};
    } catch (e) {
      throw Error(errors.has(e?.message) ? e.message : "dotPolicy.writeFailed");
    } finally { changing = false; }
  };
}
module.exports = {createDotPolicyHandler};
