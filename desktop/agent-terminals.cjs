const { randomUUID } = require("node:crypto");
const { stripVTControlCharacters } = require("node:util");

exports.create = (call, panes, open, closePane, changed = () => {}) => {
  // Observe PTY events without consuming the agent's read cursor.
  const active = new Map(), timers = new Map();
  function publish(owner) {
    clearTimeout(timers.get(owner));
    timers.delete(owner);
    changed(owner);
  }
  function forget(id) {
    const entry = active.get(id);
    if (entry && active.delete(id)) publish(entry.owner);
  }
  function watch(owner, id, title, command, background) {
    active.set(id, { owner, id, title, command: command.slice(0, 2048),
      status: background ? "parked" : "running", paths: [], detail: "" });
    publish(owner);
  }
  const { discover } = require("./shell-profiles.cjs");
  const path = require("node:path");
  const cursors = new Map();
  const cancelled = new Set(),
    waiting = new Map();
  const jobs = new Map(),
    queues = new Map();
  const invoke = (op, sessionId, args = {}) =>
    call("terminal.sessions." + op, { sessionId, ...args });
  const blocked = (message) => ({
    ok: false,
    status: "blocked",
    message,
    content: message,
  });
  const close = async (job) => {
    job.closing = true;
    try {
      await job.start;
      await invoke("close", job.sessionId);
      jobs.delete(job.sessionId);
      forget(job.sessionId);
    } finally {
      job.closing = false;
    }
  };
  async function execute(owner, method, p) {
    const stopped = () => cancelled.has(p.runtimeCancellation.turnId);
    if (stopped()) return blocked("Turn cancelled.");
    const mine = [...jobs.values()].filter((j) => j.owner === owner);
    const visible = panes(owner);
    if (method === "terminal.list")
      return {
        profiles: (await discover()).map((p) => p.id),
        terminals: [
          ...mine.map(({ sessionId, title, ended }) => ({
            sessionId,
            title: ended ? title + " (exited)" : title,
            type: "private",
          })),
          ...visible,
        ],
      };
    // Strict providers populate unused optional fields with empty strings
    // and the first enum value. Never infer a split from direction alone.
    p = { ...p };
    for (const key of [
      "splitFromSessionId",
      "shellProfile",
      "cursor",
      "target",
      "splitDirection",
      "title",
      "cwd",
    ])
      if (p[key] == null || p[key] === "" ||
          (key === "title" && p.sessionId && typeof p.title === "string" &&
           p.title.trim().toLowerCase() === "null")) delete p[key];
    for (const key of ["appendNewline", "backgroundCommand", "close", "createNew"]) {
      if (p[key] == null) continue;
      if (p[key] === "true" || p[key] === "false") p[key] = p[key] === "true";
      if (typeof p[key] !== "boolean") return blocked(key + " must be a boolean.");
    }
    if (
      p.sessionId === "" &&
      (p.createNew === true ||
        p.backgroundCommand === true ||
        p.splitFromSessionId)
    )
      delete p.sessionId;
    const id = p.sessionId;
    const writing = method === "terminal.write";
    if (
      id != null &&
      (typeof id !== "string" ||
        !id.trim() ||
        p.createNew ||
        p.backgroundCommand)
    )
      return blocked("Use an exact sessionId or omit it for a new terminal.");
    let job =
      mine.find((j) => j.sessionId === id) ||
      visible.find((j) => j.sessionId === id);
    if (id != null && !job)
      return blocked("Unknown terminal. Use terminal_list.");
    if (writing && job?.readOnly)
      return blocked("User terminals are read-only. Use a private terminal.");
    if (!writing && !job)
      return blocked("Specify a sessionId from terminal_list.");
    const data = p.data ?? p.text ?? "";
    if (writing && (typeof data !== "string" || data.length > 65536))
      return blocked("Invalid terminal input.");
    if (writing && p.close === true) {
      if (!job || (data && data !== "\x03") || p.appendNewline)
        return blocked("Closing requires sessionId and empty chars.");
      if (job.type === "ui") await closePane(owner, id);
      else await close(job);
      forget(id);
      return {
        target: { type: job.type },
        sessionId: id,
        running: false,
        output: "Closed",
      };
    }
    if (p.target != null && !["ui", "private"].includes(p.target))
      return blocked("Use ui or private.");
    const split = p.splitFromSessionId;
    const ui =
      p.target === "ui" ||
      (!p.target &&
        !p.backgroundCommand &&
        (p.createNew || !data || split || p.title));
    if (
      p.splitDirection != null &&
      split &&
      !["horizontal", "vertical"].includes(p.splitDirection)
    )
      return blocked("Specify a visible splitFromSessionId and direction.");
    if (
      split != null &&
      (!visible.some((t) => t.sessionId === split) || !ui || job)
    )
      return blocked("Choose a visible sessionId as splitFromSessionId.");
    if (
      job &&
      (p.cwd ||
        p.title ||
        p.shellProfile ||
        (p.target && p.target !== job.type))
    )
      return blocked("Creation options cannot change an existing terminal.");
    if (ui && p.backgroundCommand)
      return blocked("Background commands require private terminals.");
    if (!job && !ui && !p.createNew && !p.backgroundCommand) {
      const live = mine.filter((j) => !j.ended);
      if (live.length > 1)
        return blocked("Multiple terminals. Pass an exact sessionId.");
      job = live[0];
    }
    let launched = false;
    if (!job) {
      if (!ui && !data.trim())
        return blocked(
          "Provide a command or close an unused private terminal first (limit 12).",
        );
      const root = (
        await call("agent.session.readWindow", {
          sessionId: owner,
          messageLimit: 1,
          toolOutputPreviewChars: 1,
        })
      ).workingDir;
      if (stopped()) return blocked("Turn cancelled.");
      const cwd = path.resolve(
        root || require("node:os").homedir(),
        p.cwd || ".",
      );
      if (
        !(
          await require("node:fs/promises")
            .stat(cwd)
            .catch(() => null)
        )?.isDirectory()
      )
        return blocked("Directory unavailable.");
      const profile = p.shellProfile
        ? (await discover()).find((x) => x.id === p.shellProfile)
        : undefined;
      if (p.shellProfile && !profile)
        return blocked("Choose a shellProfile from terminal_list.");
      if (stopped()) return blocked("Turn cancelled.");
      if (ui) {
        if (
          p.title != null &&
          (typeof p.title !== "string" ||
            p.title.length > 80 ||
            /[\x00-\x1f]/.test(p.title))
        )
          return blocked("Invalid terminal title.");
        const sid = await open({
          owner,
          cwd: split && !p.cwd ? undefined : cwd,
          title: p.title?.trim(),
          profile,
          splitFromSessionId: split,
          splitDirection: p.splitDirection ?? "horizontal",
        });
        job = panes(owner).find((t) => t.sessionId === sid && !t.readOnly);
        if (!job) return blocked("Pane closed before input.");
        if (stopped()) {
          await closePane(owner, sid);
          return blocked("Turn cancelled.");
        }
      } else {
        launched = p.backgroundCommand === true;
        // Owner queues serialize registration. Rejoin a still-live command without writing it again.
        const key = launched && p.runtimeCancellation.turnId
          ? JSON.stringify([p.runtimeCancellation.turnId, cwd, p.shellProfile, data]) : null;
        const prior = key && mine.find(j => j.key === key && !j.ended && !j.closing);
        if (prior) return {
          target: { type: "private", sessionId: prior.sessionId },
          running: true, shared: true, output: "",
        };
        if (mine.length >= 12) return blocked("Close an unused private terminal first (limit 12).");
        const sessionId = randomUUID();
        job = {
          sessionId,
          owner,
          type: "private",
          title: "PTY " + sessionId.slice(0, 8),
          turn: p.runtimeCancellation.turnId,
          notify: launched, key,
        };
        jobs.set(sessionId, job);
        watch(owner, sessionId, job.title, data, launched);
        try {
          job.start = invoke("create", sessionId, {
            cwd,
            shell: profile?.shell,
            source: "agent",
            persist: false,
            cols: 120,
            rows: 36,
            mode: launched ? "command" : "shell",
            command: launched ? data : undefined,
          });
          await job.start;
        } catch (e) {
          jobs.delete(sessionId);
          forget(sessionId);
          throw e;
        }
      }
    }
    if (stopped()) return blocked("Turn cancelled.");
    const sessionId = job.sessionId;
    if (writing && job.type === "ui" && !job.readOnly && !active.has(sessionId))
      watch(owner, sessionId, job.title, "", false);
    if (writing && !launched && (data || p.appendNewline)) {
      if (job.ended)
        return blocked(
          "Terminal exited. Read its output or start a new terminal.",
        );
      await invoke("write", sessionId, {
        data: p.appendNewline === true ? data + "\r" : data,
        source: "agent",
      });
    }
    if (
      typeof p.cursor === "number" &&
      Number.isSafeInteger(p.cursor) &&
      p.cursor >= 0
    )
      p.cursor = String(p.cursor);
    if (p.cursor != null && typeof p.cursor !== "string")
      return blocked("Invalid cursor.");
    const cursor = writing ? (job.cursor ?? cursors.get(sessionId)) : p.cursor;
    if (cursor != null && !/^\d{1,19}$/.test(cursor))
      return blocked("Invalid cursor.");
    const read = () =>
      invoke("read", sessionId, { cursor, maxBytes: 16384, waitMs: 0 });
    let result = await read();
    const wait = writing
      ? 250
      : Math.min(5000, Math.max(0, Number(p.waitMs) || 0));
    if (wait && result.running && !result.output) {
      await new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          waiting.get(sessionId)?.delete(done);
          if (!waiting.get(sessionId)?.size) waiting.delete(sessionId);
          resolve();
        };
        const timer = setTimeout(done, wait);
        if (!waiting.has(sessionId)) waiting.set(sessionId, new Set());
        waiting.get(sessionId).add(done);
        if (job.ended) done();
      });
      result = await read();
    }
    if (job.type === "private") job.cursor = result.cursor;
    else if (!job.readOnly) {
      cursors.set(sessionId, result.cursor);
      if (cursors.size > 256) cursors.delete(cursors.keys().next().value);
    }
    return {
      ...result,
      target: { type: job.type, sessionId },
      output: stripVTControlCharacters(result.output),
    };
  }
  return {
    snapshot(owner) {
      return [...active.values()].filter(row => row.owner === owner)
        .map(({owner, ...row}) => ({...row, kind:"pty"}));
    },
    forget,
    accepts: (method) =>
      ["terminal.list", "terminal.read", "terminal.write"].includes(method),
    run({ method, payload: p }) {
      const owner = p?.runtimeCancellation?.sessionId;
      if (!owner) return blocked("Missing agent session.");
      const task = (queues.get(owner) ?? Promise.resolve())
        .then(() => execute(owner, method, p))
        .catch(() =>
          blocked("Terminal unavailable. Check terminal_list before retrying."),
        )
        .finally(() => {
          if (queues.get(owner) === task) queues.delete(owner);
        });
      queues.set(owner, task);
      return task;
    },
    async release(owner) {
      await queues.get(owner);
      for (const row of active.values()) if (row.owner === owner) forget(row.id);
      await Promise.allSettled(
        [...jobs.values()].filter((j) => j.owner === owner).map(close),
      );
    },
    cancel(owner, turn) {
      if (!turn || !owner) return;
      cancelled.add(turn);
      if (cancelled.size > 256)
        cancelled.delete(cancelled.values().next().value);
      for (const job of jobs.values()) {
        if (
          job.owner !== owner ||
          job.turn !== turn ||
          job.ended ||
          job.closing
        )
          continue;
        job.notify = false;
        void close(job).catch(() =>
          console.warn("Terminal cancellation failed"),
        );
      }
    },
    event(e) {
      const row = active.get(e.sessionId);
      if (row && e.kind === "exit") forget(e.sessionId);
      if (row && e.kind === "data" && typeof e.data === "string") {
        row.detail = (row.detail + e.data).slice(-8192);
        if (!timers.has(row.owner)) timers.set(row.owner, setTimeout(() => publish(row.owner), 200));
      }
      if (e.kind === "data" || e.kind === "exit")
        for (const done of waiting.get(e.sessionId) ?? []) done();
      const j = jobs.get(e.sessionId);
      if (!j) return;

      if (e.kind !== "exit" || j.ended) return;
      j.ended = true;

      if (j.notify && !j.closing)
        void call("agent.action.poke", {
          sessionId: j.owner,
          reason: "terminal_command_completed",
          runtimeTurnId: j.turn,
          terminal: {
            sessionId: j.sessionId,
            commandId: j.sessionId,
            status: e.exitCode === 0 ? "completed" : "failed",
            exitCode: e.exitCode,
          },
        }).catch(() => console.warn("Terminal completion delivery failed"));
    },
  };
};
