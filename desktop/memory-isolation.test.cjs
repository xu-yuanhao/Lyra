const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  http = require("node:http");
const { providers } = require("./providers.cjs");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
test("same-name projects: inspect actual provider input and interrupt live turn", async (t) => {
  const home = await fs.mkdtemp(
    path.join(require("node:os").tmpdir(), "ly-isolate-"),
  );
  const bodies = [];
  let hang = false;
  const server = http.createServer(async (req, res) => {
    let raw = "";
    for await (const b of req) raw += b;
    res.setHeader("Content-Type", "application/json");
    if (req.url.endsWith("/models"))
      return res.end(JSON.stringify({ data: [{ id: "local-test" }] }));
    console.log(req.url, JSON.parse(raw).stream);
    bodies.push(raw);
    if (!hang && JSON.parse(raw).stream) {
      res.setHeader("Content-Type", "text/event-stream");
      for (const [delta, reason] of [
        [{ role: "assistant", content: "OK" }, null],
        [{}, "stop"],
      ])
        res.write(
          "data: " +
            JSON.stringify({
              id: "chatcmpl-test",
              object: "chat.completion.chunk",
              created: 1,
              model: "local-test",
              choices: [{ index: 0, delta, finish_reason: reason }],
            }) +
            "\n\n",
        );
      return res.end("data: [DONE]\n\n");
    }
    if (!hang)
      res.end(
        JSON.stringify({
          choices: [
            {
              message: { role: "assistant", content: "OK" },
              finish_reason: "stop",
            },
          ],
        }),
      );
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  let proc, rt;
  const cp = require("node:child_process"),
    spawn = cp.spawn;
  cp.spawn = (...args) => {
    proc = spawn(...args);
    return proc;
  };
  delete require.cache[require.resolve("./runtime.cjs")];
  const { connect } = require("./runtime.cjs");
  cp.spawn = spawn;
  const conf = providers(home);
  const start = async () => {
    rt = await connect(home, () => {}, conf.host);
  };
  t.after(() => {
    rt?.close();
    server.closeAllConnections();
    server.close();
  });
  await start();
  await conf.save(
    rt.call,
    {
      id: "local_openai_compatible",
      create: true,
      url: "http://127.0.0.1:" + server.address().port + "/v1",
      model: "local-test",
      secret: "",
    },
    new AbortController().signal,
  );
  const c = (name, args) => rt.call("agent." + name, args);
  const projects = [];
  for (const sub of ["A", "B"]) {
    const workingDir = path.join(home, sub, "same");
    await fs.mkdir(workingDir, { recursive: true });
    const { project } = await c("projects.register", { workingDir });
    const s = await c("session.create", { workingDir });
    projects.push({ sessionId: s.id, projectId: project.id });
    await c("memory.frozen.create", {
      projectId: project.id,
      scope: "project",
      fact: "tulip reference ONLY_" + sub,
      sourceType: "user_declaration",
    });
  }
  const manager = () => require("./preferences.cjs")(rt.call);
  const settings = (action, params = {}) =>
    manager()("memories", { ...params, action, managed: true });
  assert.equal((await settings("projects")).projects.length, 2);
  const legacy = (
    await c("memory.shared.update", {
      scope: "global",
      fact: "tulip reference UNASSIGNED",
      sourceType: "user_declaration",
    })
  ).record;
  const db = new (require("node:sqlite").DatabaseSync)(
    path.join(home, "runtime", "memory.sqlite"),
  );
  try {
    db.prepare("UPDATE memories SET scope='project' WHERE id=?").run(legacy.id);
  } finally {
    db.close();
  }
  const [pending] = (
    await settings("list", { page: "shared", scope: "unassigned" })
  ).rows;
  assert.equal(pending.id, legacy.id);
  await assert.rejects(
    c("memory.frozen.create", { scope: "project", fact: "missing owner" }),
  );
  await c("memory.shared.update", {
    scope: "global",
    fact: "tulip reference EVERYWHERE",
    sourceType: "user_declaration",
  });
  async function send(p) {
    const before = bodies.length;
    await c("turn.send", { sessionId: p.sessionId, text: "tulip reference" });
    for (let i = 0; i < 150 && bodies.length === before; i++) await wait(100);
    assert.ok(bodies.length > before);
    return bodies[before];
  }
  for (const [i, p] of projects.entries()) {
    const other = projects[1 - i];
    const rows = await c("memory.longterm.list", {
      sessionId: p.sessionId,
      projectId: other.projectId,
    });
    console.log(rows.records.map((r) => [r.fact, r.projectId]));
    assert.equal(rows.records.length, 2);
    const raw = await send(p);
    console.log(
      "project",
      i,
      "A",
      raw.includes("ONLY_A"),
      "B",
      raw.includes("ONLY_B"),
      "global",
      raw.includes("EVERYWHERE"),
    );
    assert.ok(!raw.includes("UNASSIGNED"));
    const foreign = (
      await settings("list", { page: "frozen", scope: other.projectId })
    ).rows[0];
    await assert.rejects(
      c("memory.longterm.update", {
        sessionId: p.sessionId,
        id: foreign.id,
        fact: "wrong project",
      }),
    );
    assert.ok(raw.includes(i ? "ONLY_B" : "ONLY_A"));
    assert.ok(!raw.includes(i ? "ONLY_A" : "ONLY_B"));
    assert.ok(raw.includes("EVERYWHERE"));
    await wait(600);
  }
  // A fresh conversation in the same project inherits curated facts.
  const sibling = await c("session.create", { workingDir: path.join(home, "A", "same") });
  const inherited = await send({ sessionId: sibling.id });
  assert.ok(inherited.includes("ONLY_A"));
  assert.ok(inherited.includes("EVERYWHERE"));
  assert.ok(!inherited.includes("ONLY_B"));
  assert.ok(!inherited.includes("UNASSIGNED"));
  await settings("assign", {
    id: legacy.id,
    previous: pending.fact,
    revision: pending.revision,
    projectId: projects[0].projectId,
  });
  const visible = async (p) =>
    (
      await c("memory.longterm.search", {
        sessionId: p.sessionId,
        query: "tulip reference",
      })
    ).records.map((x) => x.fact);
  assert.ok((await visible(projects[0])).includes(legacy.fact));
  assert.ok(!(await visible(projects[1])).includes(legacy.fact));
  const { sessionId } = projects[0];
  hang = true;
  await send(projects[0]);
  await wait(250);
  const snapshot = () => c("memory.snapshot", { sessionId });
  const status = async () => {
    let s = await snapshot();
    console.log(
      s.status,
      s.runtimeTurns.map((t) => [t.state, t.failureKind]),
    );
    return s;
  };
  assert.equal((await status()).status, "running");
  await assert.rejects(
    c("memory.recover.run", { sessionId, interruptedOnly: true }),
  );
  const exited = new Promise((r) => proc.once("exit", r));
  proc.kill("SIGKILL");
  await exited;
  await start();
  await status();
  const m = require("./preferences.cjs")(rt.call);
  const run = (action) =>
    m("memories", { action, managed: true, id: sessionId });
  assert.equal((await run("session")).canRecover, true);
  await run("recover");
  assert.equal(
    (await status()).runtimeTurns.at(-1).failureKind,
    "recover_after_reload",
  );
  assert.equal((await run("session")).canRecover, false);
  await assert.rejects(run("recover"));
  assert.ok((await visible(projects[0])).includes(legacy.fact));
  assert.ok(!(await visible(projects[1])).includes(legacy.fact));
  hang = false;
  await send(projects[0]);
  for (let n = 0; n < 100 && (await snapshot()).status === "running"; n++)
    await wait(100);
  assert.equal((await status()).runtimeTurns.at(-1).state, "completed");
});
