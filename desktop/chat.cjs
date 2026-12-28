const { msg } = require("./locale.cjs");
const { step, progress, gates } = require("./activity.cjs");
function webTool(tool) {
  return [tool.toolPath, tool.name, tool.output?.toolPath].some(
    (v) =>
      typeof v === "string" &&
      /^(?:web_|\/tools\/web\/)(search|research)$/.test(v),
  );
}
function collect(map, output) {
  const results = output?.raw?.results;
  if (!Array.isArray(results)) return;
  for (const r of results.slice(0, 20)) {
    if (
      typeof r?.url !== "string" ||
      r.url.length > 4096 ||
      !URL.canParse(r.url) ||
      typeof r.title !== "string" ||
      !r.title.trim() ||
      typeof r.snippet !== "string" ||
      !r.snippet.trim()
    )
      continue;
    const u = new URL(r.url);
    if (
      !["http:", "https:"].includes(u.protocol) ||
      u.username ||
      u.password ||
      map.size >= 40
    )
      continue;
    map.set(u.href, {
      url: u.href,
      title: r.title.trim().slice(0, 240),
      description: r.snippet.trim().slice(0, 800),
    });
  }
}
function enrich(message, map) {
  if (message?.role === "assistant" && map.size)
    message.sources = [...map.values()];
  return message;
}
async function historyMessages(s, call) {
  const tools = new Map((s.tools ?? []).map((t) => [t.id, t]));
  const rows = [],
    sources = new Map();
  let turn;
  for (const m of s.messages) {
    const id = m.turnId ?? m.metadata?.turnId;
    if (m.role === "user" || (id && turn && id !== turn)) sources.clear();
    if (id) turn = id;
    const steps = [];
    for (const block of m.blocks ?? []) {
      const t = block.type === "tool" && tools.get(block.toolId);
      if (!t) continue;
      steps.push(step(t));
      if (!webTool(t)) continue;
      let output = t.output;
      if (output?.truncated)
        try {
          output = (
            await call("agent.session.readToolArtifact", {
              sessionId: s.id,
              toolId: t.id,
            })
          ).output;
        } catch {
          continue;
        }
      collect(sources, output);
    }
    const row = visible(m);
    if (row?.role === "assistant" && steps.length) {
      row.steps = steps;
      const firstText=m.blocks.findIndex(b=>b.type==="text"&&b.text?.trim());
      const before=firstText<0?(row.text.trim()?0:steps.length):m.blocks.slice(0,firstText).filter(b=>b.type==="tool"&&tools.has(b.toolId)).length;
      if(before)row.leadingSteps=before;
    }
    if (row) rows.push(enrich(row, sources));
  }
  return rows;
}
function visible(m) {
  if (
    !m ||
    !["user", "assistant"].includes(m.role) ||
    m.uiHidden || m.metadata?.uiHidden === true ||
    typeof m.text !== "string"
  )
    return;
  const refs = [...(m.metadata?.fileAttachments ?? m.fileAttachments ?? []),
    ...(m.metadata?.pageCitations ?? []), ...(m.metadata?.transcriptCitations ?? [])];
  const files = refs.length ? refs.map(f => ({id:f.id,...(f.pageUrl?{kind:"page-cite"}:f.messageId?{kind:"cite"}:{}),name:f.name || f.preview || f.pageTitle || f.quotedText})) : undefined;
  return {
    id: m.id,
    ...(m.turnId || m.metadata?.turnId ? {turnId:m.turnId || m.metadata.turnId} : {}),
    role: m.role,
    ...(m.role === "user" && m.rollback?.available === true
      ? { checkpoint: true }
      : {}),
    text: m.text,
    files,
    ...(m.role === "assistant" && typeof m.reasoningContent === "string"
      ? { reasoning: m.reasoningContent }
      : {}),
  };
}
function chatService(call, providers, notify, notified = () => false, onRemoved = () => {}, ptys = () => []) {
  let confirmation;
  async function preview(sessionId, messageId) {
    if (
      !sessionId ||
      sessionId !== selected ||
      typeof messageId !== "string" ||
      !messageId ||
      busy.has(sessionId)
    )
      throw Error(msg("cannotRewindThisChat"));
    const rev = revision;
    const r = await call("agent.rollback.preview", { sessionId, messageId });
    if (
      rev !== revision ||
      !r.available ||
      !r.checkpointId ||
      !r.revision ||
      !Number.isSafeInteger(r.removedMessageCount) ||
      r.removedMessageCount < 1
    )
      throw Error(msg("checkpointExpired"));
    const token = require("node:crypto").randomUUID();
    const files = (r.changedFiles ?? []).map(({ path, restoreAction }) => ({
      path,
      action: restoreAction,
    }));
    const allowFiles =
      !!r.fileVersion &&
      !r.filesBlocked &&
      files.length > 0 &&
      files.every(
        (f) =>
          typeof f.path === "string" &&
          f.path &&
          [
            "writePreviousContent",
            "removeCreatedFile",
            "recreateFile",
          ].includes(f.action),
      );
    confirmation = {
      fileVersion: r.fileVersion,
      allowFiles,
      sessionId,
      messageId,
      rev,
      token,
      checkpointId: r.checkpointId,
      revision: r.revision,
    };
    return {
      token,
      count: r.removedMessageCount,
      files,
      allowFiles,
      warnings: Array.isArray(r.warnings)
        ? r.warnings.filter((v) => typeof v === "string")
        : [],
    };
  }
  async function restore(sessionId, token, scope = "conversation") {
    if (scope !== "conversation" && scope !== "workspace")
      throw Error(msg("invalidRestoreScope"));
    const c = confirmation;
    if (
      !c ||
      (scope === "workspace" && !c.allowFiles) ||
      c.token !== token ||
      selected !== sessionId ||
      sessionId !== c.sessionId ||
      revision !== c.rev ||
      busy.has(sessionId)
    )
      throw Error(msg("confirmTheCheckpointAgain"));
    confirmation = undefined;
    busy.add(sessionId);
    try {
      await call(
        scope === "workspace"
          ? "agent.rollback.restore"
          : "agent.rollback.restoreConversation",
        {
          ...(scope === "workspace" ? { fileVersion: c.fileVersion } : {}),
          sessionId,
          messageId: c.messageId,
          revision: c.revision,
          checkpointId: c.checkpointId,
        },
      ).catch(() => {
        throw Error(msg("restoreIncompleteReviewTheCheckpointFiles"));
      });
      if (c.rev === revision) {
        flush();
        sources.clear();
        artifacts.clear();
        sourceMessage = undefined;
      }
    } finally {
      busy.delete(sessionId);
    }
  }
  const artifacts = new Map();
  const sessions = new Set(),
    projects = new Map(),
    busy = new Set();
  let selected = null,
    tail,
    timer,
    revision = 0;
  function flush() {
    clearTimeout(timer);
    if (tail) notify(tail);
    tail = null;
  }
  const sources = new Map();
  let sourceMessage;
  // Only live events establish liveness. A historical "parked" record can
  // belong to an earlier process and must not resurrect it after restart.
  const shells = new Map();
  function terminals(id) {
    return [...(shells.get(id)?.values() ?? []), ...ptys(id)];
  }
  function terminalsChanged(id) {
    if (selected && selected === id) notify({ sessionId: id, terminals: terminals(id) });
  }
  function event(e) {
    if (e.sessionId && e.tool?.name === "shell" && e.tool.id &&
        ["toolStarted", "toolUpdated", "toolFinished"].includes(e.kind)) {
      const row = step(e.tool);
      const group = shells.get(e.sessionId) ?? new Map();
      if (e.kind === "toolStarted" || row.status === "running" || row.status === "parked") {
        group.set(row.id, {...row, lazy:false, turn:e.turnId});
        shells.set(e.sessionId, group);
      } else group.delete(row.id);
      if (!group.size) shells.delete(e.sessionId);
      terminalsChanged(e.sessionId);
    }
    if (e.kind === "turnFinished" || (e.kind === "turnStateChanged" && e.state === "cancelled")) {
      const group = shells.get(e.sessionId);
      if (group) {
        for (const row of group.values()) if (row.turn === e.turnId &&
            (row.status !== "parked" || e.status === "cancelled" || e.state === "cancelled")) group.delete(row.id);
        if (!group.size) shells.delete(e.sessionId);
        terminalsChanged(e.sessionId);
      }
    }
    if(e.sessionId && ["turnStarted","turnFinished","turnInterrupted","turnCompleted"].includes(e.kind)){
      notify({sessionId:e.sessionId,rowState:e.kind==="turnStarted"?"running":e.kind==="turnInterrupted"?"interrupted":e.status||"completed"});
    }
    if (e.sessionId !== selected || !selected) return;
    if (e.kind === "turnStarted") {
      sources.clear();
      sourceMessage = undefined;
    }
    if (e.kind === "toolFinished" && e.tool && webTool(e.tool)) {
      sourceMessage = undefined;
      collect(sources, e.tool.output);
    }
    if (
      ["toolStarted", "toolFinished", "toolUpdated"].includes(e.kind) &&
      e.tool?.id
    ) {
      flush();
      notify({
        sessionId: selected,
        messageId: e.messageId,
        step: step(e.tool),
      });
    }
    if (
      [
        "planUpdated",
        "todoUpdated",
        "subagentStarted",
        "subagentFinished",
      ].includes(e.kind)
    )
      notify({
        sessionId: selected,
        progress: progress(
          e.subagent
            ? { subagents: [e.subagent] }
            : e.subagentId
              ? { subagents: [{ id: e.subagentId, status: e.status }] }
              : e,
        ),
      });
    if (["userGateRequested", "userGateResolved"].includes(e.kind))
      notify({ sessionId: selected, gatesChanged: true });
    if (e.kind === "messageDelta" || e.kind === "messageReasoningDelta") {
      if (tail?.messageId !== e.messageId) {
        flush();
        tail = {
          sessionId: selected,
          messageId: e.messageId,
          delta: "",
          sources:
            sourceMessage === e.messageId ? undefined : [...sources.values()],
        };
        sourceMessage = e.messageId;
        timer = setTimeout(flush, 24);
      }
      if (e.kind === "messageReasoningDelta")
        tail.reasoningDelta = (tail.reasoningDelta ?? "") + e.delta;
      else tail.delta += e.delta;
      if (tail.delta.length + (tail.reasoningDelta?.length ?? 0) > 16384)
        flush();
      return;
    }
    const message = e.kind === "messageCommitted" && visible(e.message);
    if (message) {
      flush();
      notify({ sessionId: selected, message: enrich(message, sources) });
    }
    if (
      e.kind === "turnStarted" ||
      e.kind === "turnFinished" ||
      (e.kind === "turnStateChanged" && e.state === "cancelled")
    ) {
      flush();
      notify({
        sessionId: selected,
        running: e.kind === "turnStarted",
        status: e.status || e.state,
        turnId: e.turnId,
      });
    }
  }
  // Match paths in the trusted process; equally named folders need distinct groups.
  function directoryKey(dir) {
    if (!dir) return;
    const path = require("node:path");
    let normalized = path.resolve(dir);
    if (process.platform === "win32")
      normalized = normalized.replace(/^\\\\\?\\(?=[a-z]:)/i, "").toLowerCase();
    return require("node:crypto")
      .createHash("sha256")
      .update(normalized)
      .digest("hex");
  }
  const temporary = new Map();
  const changing = new Set();
  let historyEpoch = 0;
  const checkedDelete = require("./dot-session-delete.cjs").createDotSessionDeleteHandler({
    async call(method, payload) {
      if (method === "agent.session.delete") {
        const check = await call("agent.session.read", { sessionId: payload.sessionId });
        if (check?.id !== payload.sessionId || check.supportsCheckedDelete !== true) throw Error(msg("dotSessionDelete.failed"));
      }
      return call(method, payload);
    },
  });
  const deletionContext = {
    known: id => sessions.has(id) && !temporary.has(id),
    blocked: id => busy.has(id) || changing.has(id),
    acquire(id) {
      if (!this.known(id) || this.blocked(id)) return false;
      changing.add(id); return true;
    },
    release: id => changing.delete(id),
    forget(id) {
      const removed = new Set([id]);
      for (let n = -1; n !== removed.size;) {
        n = removed.size;
        for (const [child, v] of temporary) if (removed.has(v.parent)) removed.add(child);
      }
      historyEpoch++;
      if (removed.has(selected)) select(null);
      if (removed.has(confirmation?.sessionId)) confirmation = undefined;
      for (const key of removed) { sessions.delete(key); temporary.delete(key); }
      onRemoved(removed);
    },
  };
  async function updateChat(id, action, title) {
    if (!sessions.has(id)) throw Error(msg("unknownChat"));
    if (temporary.has(id)) throw Error(msg("unknownChat"));
    if (changing.has(id)) throw Error(msg("chatChangeFailed"));
    const payload = { sessionId: id };
    let method;
    switch (action) {
      case "bind": {
        if (busy.has(id) || !projects.has(title))
          throw Error(msg("chatChangeFailed"));
        const directory = projects.get(title);
        if (
          !(await listProjects()).some((p) => p.id === title) ||
          projects.get(title) !== directory
        )
          throw Error(msg("projectFolderUnavailable"));
        const snapshot = await call("agent.session.readWindow", {
          sessionId: id,
          messageLimit: 1,
        });
        if (
          !snapshot.workingDirIsHome ||
          snapshot.activeTurnId ||
          snapshot.archived ||
          changing.has(id) ||
          busy.has(id)
        )
          throw Error(msg("chatChangeFailed"));
        method = "agent.session.bindProject";
        payload.workingDir = directory;
        break;
      }
      case "rename":
        if (
          typeof title !== "string" ||
          !title.trim() ||
          title.trim().length > 200 ||
          /[\r\n]/.test(title)
        )
          throw Error(msg("chatTitleInvalid"));
        payload.title = title.trim();
        method = "agent.session.rename";
        break;
      case "save":
        method = "agent.session.save";
        break;
      case "unsave":
        method = "agent.session.unsave";
        break;
      case "archive":
      case "restore":
        method = "agent.session.archive";
        payload.archived = action === "archive";
        break;
      default:
        throw Error(msg("chatChangeFailed"));
    }
    changing.add(id);
    try {
      await call(method, payload);
    } catch {
      throw Error(msg("chatChangeFailed"));
    } finally {
      changing.delete(id);
    }
  }
  async function history(query = "", offset = 0, collection = "active") {
    if (!["all", "active", "saved", "archived"].includes(collection))
      throw Error();
    if (
      typeof query !== "string" ||
      query.length > 256 ||
      !Number.isSafeInteger(offset) ||
      offset < 0
    )
      throw Error();
    const epoch = historyEpoch;
    const r = await call("agent.session.list", { limit: 40, query, offset });
    if (epoch !== historyEpoch) throw Error(msg("chatChanged"));
    return {
      next: r.nextOffset,
      rows: r.sessions
        .filter((s) =>
          collection === "all"
            ? true
            : collection === "archived"
              ? s.archived
              : !s.archived && (collection !== "saved" || s.saved),
        )
        .map((s) => {
          sessions.add(s.id);
          return {
            id: s.id,
            running:s.status==="running" || !!s.activeTurnId,
            canBind:
              !s.archived &&
              s.status !== "running" &&
              s.workingDirIsHome === true,
            archived: !!s.archived,
            saved: !!s.saved,
            title: s.title || msg("newChat"),
            directory: directoryKey(s.workingDir),
          };
        }),
    };
  }
  async function listProjects() {
    const r = await call("agent.projects.list");
    return r.projects
      .filter((p) => p.available)
      .map((p) => {
        projects.set(p.id, p.path);
        return { id: p.id, name: p.name, directory: directoryKey(p.path) };
      });
  }
  function select(id) {
    if (id !== null && !sessions.has(id)) throw Error(msg("unknownChat"));
    flush();
    sources.clear();
    sourceMessage = undefined;
    if (id !== selected) artifacts.clear();
    editTarget = undefined;
    selected = id;
    revision++;
  }
  async function page(id, beforeMessageId) {
    if (
      !sessions.has(id) ||
      (beforeMessageId !== undefined &&
        (typeof beforeMessageId !== "string" || beforeMessageId.length > 200))
    )
      throw Error();
    const s = await call("agent.session.readWindow", {
      sessionId: id,
      beforeMessageId,
      messageLimit: 40,
      toolOutputPreviewChars: 256,
    });
    const temp = temporary.get(id);
    if (temp)
      s.messages = s.messages.filter(
        (m) => m.id !== temp.seed && m.messageId !== temp.seed,
      );
    const messages = await historyMessages(s, call);
    if (selected === id)
      for (const m of messages)
        for (const t of m.steps ?? [])
          if (t.lazy) artifacts.set(t.id, t.status);
    return {
      id: s.id,
      ...(temp ? { temporaryParent: temp.parent } : {}),
      terminals: terminals(id),
      progress: progress(s),
      tokens:
        Number.isSafeInteger(s.tokenEstimate) && s.tokenEstimate >= 0
          ? s.tokenEstimate
          : undefined,
      messages,
      project: s.workingDirIsHome
        ? msg("home")
        : require("node:path").basename(s.workingDir || ""),
      before: s.messageWindow?.hasEarlier ? s.messages[0]?.id : null,
      running: !!s.activeTurnId,
      status: s.turnStatus,
      turnId: s.activeTurnId,
    };
  }
  async function open(id) {
    if (id && !sessions.has(id) && notified(id)) {
      const epoch = historyEpoch;
      const existing = await call("agent.session.readWindow", { sessionId: id, messageLimit: 1 });
      if (epoch !== historyEpoch || existing?.id !== id || !notified(id)) throw Error(msg("unknownChat"));
      sessions.add(id);
    }
    select(id);
    return id ? page(id) : null;
  }
  let editTarget;
  async function previewEdit(sessionId, messageId) {
    if (
      !sessionId ||
      sessionId !== selected ||
      typeof messageId !== "string" ||
      !messageId ||
      busy.has(sessionId)
    )
      throw Error(msg("thisMessageCannotBeEdited"));
    const rev = revision;
    const r = await call("agent.rollback.preview", {
      sessionId,
      messageId,
      editOnly: true,
    });
    if (
      rev !== revision ||
      !r.editReady ||
      !r.revision ||
      !r.checkpointId ||
      !Number.isSafeInteger(r.removedMessageCount) ||
      r.removedMessageCount < 1
    )
      throw Error(msg("messageChangedReopenTheChat"));
    const token = require("node:crypto").randomUUID();
    editTarget = {
      sessionId,
      rev,
      token,
      files: new Map([...(r.attachments??[]),...(r.pageCitations??[]),...(r.transcriptCitations??[])].map((f) => [f.id, f])),
      checkpoint: {
        messageId,
        revision: r.revision,
        checkpointId: r.checkpointId,
      },
    };
    return { token, count: r.removedMessageCount };
  }
  async function previewRetry(id, lastId) {
    const rev = revision;
    if (!lastId || id !== selected || !sessions.has(id) || busy.has(id))
      throw Error(msg("cannotRegenerateNow"));
    // Read only timeline data. A long tool turn can span multiple windows.
    let beforeMessageId,
      question,
      count = 0;
    const seen = new Set();
    do {
      const s = await call("agent.session.readWindow", {
        sessionId: id,
        beforeMessageId,
        messageLimit: 40,
        toolOutputPreviewChars: 1,
      });
      const rows = s.messages.map(visible).filter(Boolean);
      if (
        rev !== revision ||
        s.activeTurnId ||
        (!beforeMessageId && rows.at(-1)?.id !== lastId)
      )
        throw Error(msg("chatChangedTryRegeneratingAgain"));
      question = rows.findLast((m) => m.role === "user");
      count += question
        ? s.messages.length - s.messages.findIndex((m) => m.id === question.id)
        : s.messages.length;
      beforeMessageId = s.messageWindow?.hasEarlier
        ? s.messages[0]?.id
        : undefined;
      if (seen.has(beforeMessageId)) break;
      seen.add(beforeMessageId);
    } while (!question && beforeMessageId);
    if (!question?.checkpoint || !question.text.trim())
      throw Error(msg("noCheckpointForThisMessage"));
    const target = await previewEdit(id, question.id);
    const plan = await preview(id, question.id);
    if (
      count !== target.count ||
      plan.count !== count ||
      editTarget?.token !== target.token ||
      confirmation?.token !== plan.token ||
      rev !== revision
    )
      throw Error(msg("confirmTheCheckpointAgain"));
    editTarget.retry = {
      text: question.text,
      refs: (question.files ?? []).map((f) => f.id),
      token: plan.token,
    };
    return plan;
  }
  async function retry(id, recovery) {
    const target = editTarget;
    if (!target?.retry || target.retry.token !== recovery?.token)
      throw Error(msg("confirmTheCheckpointAgain"));
    return edit(
      id,
      target.token,
      target.retry.text,
      target.retry.refs,
      undefined,
      recovery,
    );
  }
  async function edit(id, token, text, refs, picked = new Map(), recovery) {
    const target = editTarget;
    if (
      !target ||
      target.rev !== revision ||
      target.token !== token ||
      target.sessionId !== id ||
      selected !== id ||
      !Array.isArray(refs) ||
      new Set(refs).size !== refs.length
    )
      throw Error(msg("editExpiredEditAgain"));
    const files = refs.map((ref) => {
      const file = target.files.get(ref) ?? picked.get(ref);
      if (!file) throw Error(msg("attachmentExpiredSelectItAgain"));
      return file;
    });
    const c = confirmation;
    if (
      !c ||
      !recovery ||
      c.token !== recovery.token ||
      c.rev !== revision ||
      c.sessionId !== id ||
      c.messageId !== target.checkpoint.messageId ||
      c.checkpointId !== target.checkpoint.checkpointId ||
      !(
        recovery.scope === "conversation" ||
        (recovery.scope === "workspace" && c.allowFiles)
      )
    )
      throw Error(msg("confirmTheCheckpointAgain"));
    confirmation = undefined;
    const result = await send(id, null, text, files, {
      ...target.checkpoint,
      scope: recovery.scope,
      ...(recovery.scope === "workspace" ? { fileVersion: c.fileVersion } : {}),
    });
    if (editTarget === target) editTarget = undefined;
    return result;
  }
  async function send(id, project, text, fileCitations = [], editCheckpoint) {
    if (
      id !== selected ||
      changing.has(id) ||
      busy.has(id) ||
      (project && !projects.has(project))
    )
      throw Error(msg("chatChangedOrSendingInProgress"));
    const rev = revision;
    busy.add(id);
    const lock = id;
    try {
      if (!(await providers.read(call)).current)
        throw Error(msg("configureAModelInSettingsFirst"));
      if (typeof text !== "string" || !text.trim() || text.length > 64000)
        throw Error(msg("send1To64000Characters"));
      if (rev !== revision) throw Error(msg("switchedChats"));
      if (!id) {
        const s = await call("agent.session.create", {
          title: Array.from(text.replace(/⟦(?:file|page-cite|cite):([^⟧]+)⟧/g, (token,id)=>fileCitations.find(f=>f.id===id)?.name||token).trim().replace(/\s+/g, " "))
            .slice(0, 36)
            .join(""),
          workingDir: projects.get(project),
        });
        id = s.id;
        sessions.add(id);
      }
      const r = await call("agent.turn.send", {
        sessionId: id,
        text,
        onlyIfIdle: true,
        ...(editCheckpoint ? { editCheckpoint } : {}),
        fileCitations: fileCitations.filter(ref => ref.path),
        pageCitations: fileCitations.filter(ref => ref.pageUrl),
        citations: fileCitations.filter(ref => ref.messageId),
      });
      if (r.sent === false) throw Error(msg("responseStillGenerating"));
      if (rev === revision) select(id);
      return { id, turnId: r.turnId };
    } finally {
      busy.delete(lock);
    }
  }
  async function cancel(id, turnId) {
    if (!id || id !== selected || !sessions.has(id) || !turnId) throw Error();
    const s = await page(id);
    if (s.turnId === turnId)
      await call("agent.turn.cancel", { sessionId: id, turnId });
    return page(id);
  }
  return {
    terminalsChanged,
    preview,
    restore,
    async agentDetail(parent,id,beforeMessageId){
 if(!parent||parent!==selected||typeof id!=="string")throw Error()
 const s=await call("agent.session.readWindow",{sessionId:id,messageLimit:24,beforeMessageId,toolOutputPreviewChars:2048})
 if(s.parentSessionId!==parent||parent!==selected)throw Error()
 return {model:s.model||"",before:s.messageWindow?.hasEarlier?s.messages[0]?.id:null,
 messages:(await historyMessages(s,call)).map(m=>({...m,steps:m.steps?.map(t=>({...t,lazy:false}))}))}
 },
    ...gates(call, () => selected),
    async artifact(sessionId, toolId) {
      if (!selected || sessionId !== selected || !artifacts.has(toolId))
        throw Error(msg("toolRecordUnavailable"));
      const r = await call("agent.session.readToolArtifact", {
        sessionId,
        toolId,
      });
      if (sessionId !== selected) throw Error(msg("chatChanged"));
      return step({ status: artifacts.get(toolId), output: r.output }).detail;
    },
    event,
    history,
    updateChat,
    async checkProactiveSession(id) {
      if (temporary.has(id)) return false;
      const s = await call("agent.session.readWindow",{sessionId:id,messageLimit:1,toolOutputPreviewChars:1}).catch(() => null);
      return s?.id === id && !s.ephemeral && !temporary.has(id);
    },
    async acceptProactiveSession(id,eventId,created) {
      if (temporary.has(id)) return false;
      const s = await call("agent.session.read",{sessionId:id}).catch(() => null);
      if (s?.id !== id || s.ephemeral || (created && s.proactive?.eventId !== eventId)) return false;
      sessions.add(id); return true;
    },
    authorizeReviewSession: id => { if (typeof id !== "string" || !id) throw Error(msg("unknownChat")); sessions.add(id); },
    deleteSession: request => checkedDelete(request, deletionContext),
    isTemporary: (id) => temporary.has(id),
    async temporary(parent) {
      if (!sessions.has(parent) || temporary.has(parent))
        throw Error(msg("unknownChat"));
      const snapshot = await call("agent.session.createTemporary", {
        parentSessionId: parent,
      });
      const id = snapshot.id,
        seed = snapshot.messages?.[0];
      if (!id || !snapshot.ephemeral || !(seed?.id || seed?.messageId))
        throw Error(msg("operationFailed"));
      temporary.set(id, { parent, seed: seed.id || seed.messageId });
      sessions.add(id);
      return id;
    },
    listProjects,
    async projectDirectory(id) {
      if (!projects.has(id)) throw Error(msg("projectFolderUnavailable"));
      const directory = projects.get(id);
      const available = (await listProjects()).some((p) => p.id === id);
      if (!available || projects.get(id) !== directory)
        throw Error(msg("projectFolderUnavailable"));
      return directory;
    },
    async terminalDirectory(project, expectedSession = null) {
      if (expectedSession !== null && (selected || "") !== expectedSession)
        throw Error(msg("projectChangedReopenIt"));
      if (expectedSession === "" && !project)
        throw Error(msg("noProjectSelected"));
      if (selected) {
        const s = await call("agent.session.readWindow", {
          sessionId: selected,
          messageLimit: 1,
          toolOutputPreviewChars: 1,
        });
        if (s.workingDir) return s.workingDir;
        if (expectedSession !== null) throw Error(msg("chatFolderUnavailable"));
      }
      if (!project) return require("node:os").homedir();
      if (!projects.has(project)) await listProjects();
      if (!projects.has(project)) throw Error(msg("projectFolderUnavailable"));
      return projects.get(project);
    },
    open,
    page,
    send,
    previewEdit,
    previewRetry,
    retry,
    edit,
    cancel,
  };
}
module.exports = { chatService };
