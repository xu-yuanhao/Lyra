const { msg } = require("./locale.cjs");
const { createHash } = require("node:crypto");
const text = (v) => (typeof v === "string" ? v : "");
function step(t) {
  const out = t.output;
  const detail =
    (t.status === "failed" &&
      [out?.error?.stack, out?.raw?.stderr, out?.stderr, out?.content].find(
        (v) =>
          typeof v === "string" && /\n\s*at .+:\d+:\d+/.test(v.slice(0, 8192)),
      )) ||
    (out?.raw?.rendererHint === "plan" && text(out.raw.markdown)) ||
    text(out?.content) ||
    text(out?.error?.message) ||
    text(out?.stderr) ||
    text(out?.raw?.stderr);
  const input = t.input ?? {};
  const answer = t.name === "clarification" ? text(out?.answer) : "";
  // Only project displayable fields. Never serialize the full argument object.
  const preview = [t.reviewDecision === "approved" && msg("planApproved"),input.command,input.question,input.path,input.filePath,input.query,
    input.pattern,input.url,input.description,input.title,input.target,input.name,
    input.symbol,input.selector,input.optionLabel,input.relativePath,input.directory,input.glob,
    input.targetRef,input.tabId,
    t.changes?.[0]?.path,detail,input.action].map(text).find(v=>v.trim());
  return {
    id: t.id,
    kind: t.name === "clarification" ? "clarification" : [t.name,input.action,t.label].map(text).join("/"),
    preview: (preview || "").slice(0,240).replace(/\s+/g," ").trim(),
    ...(answer ? {answer} : {}),
    agentId: text(out?.raw?.subagentId) || undefined,
    lazy: !!t.output?.truncated,
    title: (
      (t.name === "file" && t.input?.action === "grep" ? "Searched code text" : text(t.label)) ||
      text(t.manifestTitle) ||
      text(t.name) ||
      msg("tool")
    ).slice(0, 240),
    paths: Array.isArray(t.changes)
      ? [
          ...new Set(
            t.changes
              .filter((c) => c?.kind === "file")
              .map((c) => text(c.path))
              .filter(Boolean),
          ),
        ]
      : [],
    status: t.name === "shell" && out?.raw?.stillRunning === true && out.raw.commandStatus !== "shared" && t.status === "completed"
      ? "parked" : t.status === "completed" && ["diagnostics","shared"].includes(out?.raw?.commandStatus) ? out.raw.commandStatus : t.status,
    shell: text(t.input?.shell),
    command: text(t.input?.command).slice(0, 2048),
    detail: detail.length > 8192 ? detail.slice(0, 8192) + "…" : detail,
  };
}
function progress(s) {
  const out = {};
  if (Array.isArray(s.todos))
    out.todos = s.todos.map((t) => ({
      title: text(t.content) || text(t.title),
      status: t.status,
    }));
  if (s.plan !== undefined)
    out.plan = s.plan
      ? { title: text(s.plan.title), body: text(s.plan.markdown) }
      : null;
  if (Array.isArray(s.subagents))
    out.agents = s.subagents.map((t) => ({
      id: t.id,
      title: text(t.description) || text(t.type),
      status: t.status === "idle" ? "completed" : t.status === "continuing" ? "running" : t.status,
    }));
  return out;
}
function gate(g) {
  const p = g.payload;
  const handoff=g.kind==="clarification" && p.i18nKey==="browserHandoff";
  return {
    id: g.id,
    kind: g.kind,
    version: text(p.activeVersionId),
    token: createHash("sha256")
      .update(JSON.stringify([g.sessionId, g.turnId, g.id, g.kind, p]))
      .digest("hex"),
    title:
      handoff ? msg("browserHandoff") : text(p.question) || text(p.title) || text(p.summary) || text(p.action),
    body: [
      ...new Set(
        [p.risk, p.action, p.summary, p.detail, p.why, p.markdown]
          .map(text)
          .filter(Boolean),
      ),
    ].join("\n"),
    options: Array.isArray(p.options)
      ? p.options
          .map((o) => ({
            label: handoff ? msg(o.value==="continue_agent"?"resumeBrowser":"cancelTaskBrowser") : text(o.label) || text(o.value) || text(o),
            ...(handoff?{original:o.label}:{}),
            value: text(o.value) || text(o.label) || text(o),
          }))
          .filter((o) => o.label)
      : [],
    custom: !!p.allowCustomAnswer,
    busy: !!g.autoResolveInFlight,
  };
}
function gates(call, current) {
  async function list(sessionId) {
    if (!sessionId || current() !== sessionId) throw Error(msg("chatChanged"));
    const result = await call("agent.userGate.list", { sessionId });
    if (current() !== sessionId) throw Error(msg("chatChanged"));
    return result.gates.filter((g) => g.sessionId === sessionId).map(gate);
  }
  async function respond(sessionId, token, choice) {
    const g = (await list(sessionId)).find((x) => x.token === token);
    const fail = () => {
      throw Error(msg("requestChangedOrInvalidAnswer"));
    };
    if (current() !== sessionId || !g || g.busy) fail();
    const request = { sessionId, kind: g.kind, gateId: g.id };
    if (
      g.kind === "permission" &&
      typeof choice === "boolean" &&
      (!choice || g.title || g.body)
    )
      request.allowed = choice;
    else if (g.kind === "clarification") {
      const option = Number.isSafeInteger(choice) && g.options[choice];
      if (option)
        Object.assign(request, {
          answer: option.original??option.label,
          selectedOption: option.original??option.label,
          selectedOptionValue: option.value,
        });
      else if (
        g.custom &&
        typeof choice === "string" &&
        choice.trim() &&
        choice.length <= 16000
      )
        request.answer = choice.trim();
      else fail();
    } else if (
      g.kind === "plan_review" &&
      (choice === "set_aside" || (choice === "approve" && g.body))
    ) {
      if (!g.version) fail();
      request.expectedReviewVersion = g.version;
      request.action = choice;
    } else fail();
    await call("agent.userGate.resolve", request);
  }
  return { gates: list, respond };
}
module.exports = { step, progress, gates };
