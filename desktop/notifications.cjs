const { msg, zh } = require("./locale.cjs");
const fs = require("node:fs/promises");
const path = require("node:path");
const kinds = new Map([
  ["permission", zh.authorizationRequired],
  ["clarification", zh.moreInformationRequired],
  ["plan_review", zh.planAwaitingApproval],
]);
const results = new Map([
  ["finished", zh.taskCompleted],
  ["completed", zh.taskCompleted],
  ["failed", zh.taskFailed],
  ["interrupted", zh.taskInterrupted],
]);
const {reconcileDotProactiveRows} = require("./dot-proactive.cjs");
async function notifications(home, call, emit) {
  let proactiveReady = false;
  const file = path.join(home, "notifications.json");
  let rows = [],
    revision = 0,
    queue = Promise.resolve();
  try {
    const stored = JSON.parse(await fs.readFile(file, "utf8"));
    // Live approvals are scoped to the runtime which issued them.
    rows = stored
      .filter(
        (r) =>
          !r.gate &&
          typeof r.sessionId === "string" &&
          typeof r.id === "string",
      )
      .slice(0, 200);
  } catch (e) {
    if (e.code !== "ENOENT") console.warn(msg("cannotLoadNotifications"));
  }
  function snapshot() {
    const visible = rows.filter(r => !r.proactiveId || (proactiveReady && !r.proactiveHidden));
    return {revision,rows:visible,unread:visible.filter(r => !r.read).length};
  }
  function schedule(fn) {
    const task = queue.then(fn);
    queue = task.catch(() => {});
    return task;
  }
  async function commit(next, fresh = false) {
    const ordinary = next.filter(r => !r.gate && !r.proactiveId).slice(0,100);
    const proactive = next.filter(r => !!r.proactiveId).slice(0,100);
    const history = next.filter(r => ordinary.includes(r) || proactive.includes(r));
    const temp = file + ".tmp";
    await fs.writeFile(temp, JSON.stringify(history), { mode: 0o600 });
    await fs.rename(temp, file);
    rows = next.filter((r) => r.gate || history.includes(r));
    revision++;
    emit(snapshot(), fresh ? rows[0] : undefined);
  }
  function event(e) {
    if (
      !e?.sessionId ||
      !["turnFinished", "userGateRequested", "userGateResolved"].includes(
        e.kind,
      )
    )
      return;
    return schedule(async () => {
      const { sessionId } = e;
      const gate = e.kind === "userGateRequested" ? e.gate : undefined;
      const turnId = gate?.turnId ?? e.turnId;
      const pending = e.kind === "userGateResolved";
      const next = rows.filter(
        (r) =>
          !(
            r.sessionId === sessionId &&
            r.gate &&
            (pending
              ? r.gate === e.gateId
              : e.kind === "turnFinished" && r.turnId === turnId)
          ),
      );
      const title = gate
        ? (kinds.get(gate.kind) ?? msg("awaitingReply"))
        : e.kind === "turnFinished"
          ? results.get(e.status)
          : undefined;
      if (!title || !turnId || (gate && !gate.id)) {
        if (next.length !== rows.length) await commit(next);
        return;
      }
      const id = JSON.stringify([sessionId, turnId, gate?.id ?? null]);
      if (next.some((r) => r.id === id)) return;
      const s = await call("agent.session.readWindow", {
        sessionId,
        messageLimit: 1,
        toolOutputPreviewChars: 1,
      }).catch(() => null);
      if (!s || s.id !== sessionId) return;
      const label = typeof s?.title === "string" ? s.title.slice(0, 160) : "";
      await commit(
        [
          {
            id,
            sessionId,
            turnId,
            gate: gate?.id,
            outcome:gate?undefined:e.status,
            title,
            label: label || msg("chat"),
            time: Date.now(),
            read: false,
          },
          ...next,
        ],
        true,
      );
    });
  }
  function change(action, id) {
    return schedule(async () => {
      if (action === "read-all")
        await commit(rows.map((r) => ({ ...r, read: true })));
      else if (action === "clear-read")
        await commit(rows.flatMap(r => !r.read || r.gate ? [r] : r.proactiveId ? [{...r,proactiveHidden:true}] : []));
      else if (action === "read" && rows.some((r) => r.id === id && !r.proactiveId))
        await commit(rows.map((r) => (r.id === id ? { ...r, read: true } : r)));
      else throw Error(msg("notificationExpired"));
    });
  }
  return {
    event,
    change,
    snapshot,
    replaceProactive: incoming => schedule(async () => {
      const next = reconcileDotProactiveRows(rows,incoming), initial = !proactiveReady;
      proactiveReady = true;
      try {
        if (JSON.stringify(next) !== JSON.stringify(rows)) await commit(next);
        else if (initial) { revision++; emit(snapshot()); }
      } catch (err) { if (initial) proactiveReady=false; throw err; }
    }),
    removeSessions: ids => schedule(async () => {
      const next = rows.filter(r => !ids.has(r.sessionId));
      if (next.length !== rows.length) await commit(next);
    }),
    drain: () => queue,
    owns: id => typeof id === "string" && !!id && rows.some(r => !r.proactiveId && r.sessionId === id),
  };
}
module.exports = { notifications };
