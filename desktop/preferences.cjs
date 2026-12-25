const { msg } = require("./locale.cjs");
const check = (ok) => {
  if (!ok) throw Error(msg("memConflict"));
};
const reviewStates = [
  "pending",
  "needs_user_confirmation",
  "stability_pending",
];
module.exports = function preferences(call, beginExport) {
  let writing = false;
  const invoke = (op, data = {}) => call("agent.memory." + op, data);
  const get = async (id) => {
    check(typeof id === "string" && id.length > 0);
    return (await invoke("browse", { id })).records[0];
  };
  const reviews = async (states) =>
    (
      await Promise.all(
        states.map((status) =>
          invoke("candidates.review", { status, limit: 500 }),
        ),
      )
    ).flatMap((x) => x.candidates);
  const norm = (r) => ({ ...r, name: r.fact });
  async function read(d) {
    const page = d.page || "frozen",
      offset = d.offset ?? 0,
      query = (d.query || "").trim();
    check(Number.isSafeInteger(offset) && offset >= 0 && query.length <= 256);
    if (page === "sessions") {
      const { sessions, nextOffset } = await call("agent.session.list", {
        limit: 50,
        offset,
        query,
      });
      return {
        rows: sessions.map((r) => ({
          id: r.id,
          name: r.title || msg("newChat"),
          updatedAt: r.updatedAt,
        })),
        more: nextOffset != null,
      };
    }
    if (page === "cleanup" || page === "review" || page === "history") {
      const data =
        page === "cleanup"
          ? (
              await invoke("longterm.cleanupCandidates", { limit: 500 })
            ).candidates.map((c) => ({ ...c.record, reasons: c.reasons }))
          : await reviews(
              page === "review"
                ? reviewStates
                : ["approved", "rejected", "auto_applied", "expired"],
            );
      const matches = data.filter((r) =>
        r.fact.toLowerCase().includes(query.toLowerCase()),
      );
      return {
        rows: matches.slice(offset, offset + 50).map(norm),
        more: matches.length > offset + 50,
        limited: data.length >= 500,
      };
    }
    if (page === "maintenance")
      return { rows: [], layers: (await invoke("layers.describe")).layers };
    check(
      [
        "frozen",
        "shared",
        "archived",
        "superseded",
        "forgotten",
        "targets",
      ].includes(page),
    );
    const result = await invoke("browse", {
      offset,
      query,
      layer: ["frozen", "shared"].includes(page) ? page : undefined,
      status: ["archived", "superseded", "forgotten"].includes(page)
        ? page
        : "active",
      scope: ["project", "global"].includes(d.scope) ? d.scope : undefined,
      unassigned: d.scope === "unassigned",
      projectId: d.scope?.startsWith("project-") ? d.scope : undefined,
    });
    return { rows: result.records.map(norm), more: result.more };
  }
  async function run(d) {
    const { action, id, value } = d;
    if (action === "projects")
      return {
        projects: (await call("agent.projects.list")).projects.map(
          ({ id, name, path }) => ({ id, name, path }),
        ),
      };
    if (action === "list") return read(d);
    if (action === "detail") {
      const item = await get(id);
      check(item);
      for (const rel of item.relatedTo || []) {
        const target = await get(rel.targetId);
        rel.name =
          target?.status === "forgotten" ? msg("memForgotten") : target?.fact;
      }
      return item;
    }
    if (action === "reviewInfo") {
      const item = (await reviews(reviewStates)).find((r) => r.id === id);
      check(item);
      const target = item.targetId || item.conflictWith;
      return {
        ...item,
        previous: target ? (await get(target))?.fact : undefined,
      };
    }
    if (action === "session") {
      check(typeof id === "string" && id.length > 0);
      const params = { sessionId: id };
      const snap = await invoke("snapshot", params);
      const audit = await invoke("audit", params);
      const layers = await invoke("layers.describe", params);
      const last = snap.runtimeTurns?.at(-1);
      return {
        health: audit.health,
        layers: layers.layers,
        events: snap.timelineProjection?.length,
        turns: snap.runtimeTurns?.length,
        low: audit.lowConfidenceRecords?.length,
        stale: audit.staleRecords?.length,
        conflicts: audit.conflictingRecords?.length,
        canRecover:
          last?.failureKind !== "recover_after_reload" &&
          [
            "interrupted",
            "recovering_after_reload",
            "recovering_after_crash",
          ].includes(last?.state),
      };
    }
    if (action === "recall") {
      check(
        typeof d.query === "string" && d.query.trim() && d.query.length <= 256,
      );
      const r = await invoke("longterm.search", {
        query: d.query.trim(),
        projectId: d.scope?.startsWith("project-") ? d.scope : undefined,
        limit: 24,
        explain: true,
      });
      return {
        matches: r.records.map(({ fact, score }) => ({ fact, score })),
        sessions: r.sessionRecall?.records || [],
      };
    }
    if (action === "recover") {
      check((await run({ action: "session", id })).canRecover);
      await invoke("recover.run", { sessionId: id, interruptedOnly: true });
      return;
    }
    if (action === "rebuild") return invoke("longterm.rebuildIndex");
    if (action === "export" || action === "projectFiles") {
      const finish = beginExport?.(action);
      const result = await invoke(
        action === "export" ? "exportAudit" : "exportLayerProjections",
      );
      if (finish) return finish(result);
      const paths = [];
      function collect(obj) {
        for (const [k, v] of Object.entries(obj)) {
          if (v && typeof v === "object") collect(v);
          else if (k.endsWith("Path") && typeof v === "string") paths.push(v);
        }
      }
      collect(result);
      return { paths: [...new Set(paths)] };
    }
    if (action === "apply" || action === "reject") {
      const item = await run({ action: "reviewInfo", id });
      check(
        item.fact === d.previous &&
          item.proposedAction === d.proposedAction &&
          item.previous === d.target,
      );
      await invoke("candidates." + action, { id });
      return;
    }
    const current = action === "create" ? null : await get(id);
    if (action !== "create")
      check(
        current &&
          current.fact === d.previous &&
          current.revision === d.revision,
      );
    if (action === "assign") {
      check(current.scope === "project" && !current.projectId && d.projectId);
      await invoke("longterm.update", {
        id,
        scope: "project",
        projectId: d.projectId,
        expectedRevision: current.revision,
      });
      return;
    }
    if (action === "link") {
      const other = await get(d.other);
      check(
        other &&
          other.id !== id &&
          other.status === "active" &&
          current.status === "active",
      );
      await invoke("longterm.link", {
        sourceId: id,
        targetId: other.id,
        relation: "related_to",
      });
      return;
    }
    if (["archive", "hard_delete", "tombstone"].includes(action)) {
      check(
        action === "hard_delete" ||
          current.status === "active" ||
          (action === "tombstone" && current.status === "archived"),
      );
      await invoke("longterm.forget", { id, mode: action });
      return;
    }
    if (action === "restore") {
      check(current.status === "archived");
      await invoke("longterm.update", {
        id,
        status: "active",
        expectedRevision: current.revision,
      });
      return;
    }
    check(
      action === "create" || (action === "edit" && current.status === "active"),
    );
    check(
      typeof value === "string" &&
        value.trim() &&
        value.length <= Math.max(2000, current?.fact.length || 0),
    );
    const layer = current?.layer || d.layer || "frozen",
      scope = current?.scope || d.scope || "global";
    check(
      ["shared", "frozen"].includes(layer) &&
        ["global", "project"].includes(scope),
    );
    const fact = value.trim(),
      params = {
        fact,
        abstractText: fact,
        sourceType: "user_declaration",
        layer,
        scope,
        projectId:
          scope === "project" ? current?.projectId || d.projectId : undefined,
      };
    if (d.tags != null) {
      check(typeof d.tags === "string" && d.tags.length <= 512);
      params.tags = [
        ...new Set(
          d.tags
            .split(/[,，]/)
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      ];
    }
    if (current)
      await invoke(layer === "frozen" ? "frozen.update" : "longterm.update", {
        ...params,
        id,
        expectedRevision: current.revision,
      });
    else
      await invoke(
        layer === "frozen" ? "frozen.create" : "shared.update",
        params,
      );
  }
  return async (section, d = {}) => {
    check(section === "memories");
    if (
      [
        "projects",
        "list",
        "detail",
        "session",
        "reviewInfo",
        "recall",
      ].includes(d.action)
    )
      return run(d);
    check(!writing);
    writing = true;
    try {
      const result = d.action ? await run(d) : undefined;
      return d.managed ? result : (await read({ scope: "global" })).rows;
    } finally {
      writing = false;
    }
  };
};
