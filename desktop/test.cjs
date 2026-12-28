const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises");
const { connect } = require("./runtime.cjs"),
  { providers, address } = require("./providers.cjs"),
  { chatService } = require("./chat.cjs");
test("只允许安全地址和指定宿主能力", async () => {
  for (const url of [
    "http://example.org",
    "file:///etc",
    "https://user:key@example.org",
    "https://example.org/?key=1",
  ])
    assert.throws(() => address(url));
  const config = providers(__dirname);
  await assert.rejects(config.host({ method: "exec", payload: {} }));
  await assert.rejects(
    config.host({
      method: "sensitiveValues.resolveForAgentUse",
      payload: { reason: "provider-api-key", ref: { desktopId: "../x" } },
    }),
  );
});
test("真实运行时保存、项目绑定、搜索与取消、重启恢复", async (t) => {
  const dir = await fs.mkdtemp(__dirname + "/probe-");
  const config = providers(dir);
  let chat;
  const events = [];
  async function start() {
    const rt = await connect(dir, (e) => chat?.event(e), config.host);
    chat = chatService(rt.call, config, (e) => events.push(e));
    return rt;
  }
  let rt = await start();
  t.after(() => rt.close());
  const call = rt.call;
  assert.equal((await config.read(call)).current, undefined);
  await assert.rejects(chat.send(null, undefined, "未配置"));
  await assert.rejects(chat.open("foreign"));
  await assert.rejects(chat.send(null, "foreign", "test"));
  await call("agent.projects.register", { workingDir: dir });
  const [p] = await chat.listProjects();
  assert.ok(p);
  assert.equal(
    await fs.realpath(await chat.terminalDirectory(p.id)),
    await fs.realpath(dir),
  );
  await assert.rejects(chat.terminalDirectory("foreign"));
  const model = "lyra-offline-transport-test";
  await call("agent.provider.profile.save", {
    routeId: "ollama",
    profileName: "ollama",
    baseUrl: "http://127.0.0.1:1",
    models: [{ id: model }],
    defaultModel: model,
    setDefault: true,
  });
  assert.equal((await config.read(call)).current.model, model);
  await assert.rejects(
    config.testProvider(
      call,
      { id: "ollama", url: "http://127.0.0.1:1", model: "invalid", secret: "" },
      new AbortController().signal,
    ),
    /连接失败/,
  );
  assert.equal((await config.read(call)).current.model, model);
  const { id, turnId } = await chat.send(
    null,
    p.id,
    "标题" + "一".repeat(42) + "正文搜索",
  );
  // Cancellation is acknowledged before the asynchronous turn finishes.
  async function cancelled(turn) {
    let snapshot = await chat.cancel(id, turn);
    for (let n = 0; snapshot.running && n < 100; n++) {
      await require("node:timers/promises").setTimeout(30);
      snapshot = await chat.page(id);
    }
    assert.equal(snapshot.running, false);
    return snapshot;
  }
  const page = await cancelled(turnId);
  assert.equal(
    await fs.realpath(await chat.terminalDirectory()),
    await fs.realpath(dir),
  );
  assert.equal(page.running, false);
  assert.deepEqual(await chat.gates(id), []);
  assert.equal(page.project, p.name);
  const checkpoint = page.messages.find((m) => m.role === "user");
  assert.equal(checkpoint.checkpoint, true);
  assert.ok(p.directory);
  const temp=await chat.temporary(id);
  assert.equal((await chat.open(temp)).temporaryParent,id);
  assert.equal((await chat.page(temp)).messages.length,0);
  assert.ok(!(await chat.history("",0,"all")).rows.some(r=>r.id===temp));
  await assert.rejects(chat.updateChat(temp,"save"));
  const tempTurn=await chat.send(temp,undefined,"Discuss in memory");
  let tempPage=await chat.cancel(temp,tempTurn.turnId);
  for(let i=0;tempPage.running&&i<100;i++){
    await require("node:timers/promises").setTimeout(30);
    tempPage=await chat.page(temp);
  }
  assert.equal(tempPage.messages.filter(m=>m.role==="user").length,1);
  assert.equal(tempPage.messages[0].text,"Discuss in memory");
  await chat.open(id);
  await assert.rejects(chat.projectDirectory("unknown"));
  assert.equal(typeof await chat.projectDirectory(p.id),"string");
  assert.equal((await chat.history()).rows.find(row=>row.id===id).directory,p.directory);
  const old = await chat.preview(id, checkpoint.id);
  await assert.rejects(chat.previewRetry(id, "stale"));
  const plan = await chat.previewRetry(id, page.messages.at(-1).id);
  const retry = await chat.retry(id, {
    token: plan.token,
    scope: "conversation",
  });
  const regenerated = await cancelled(retry.turnId);
  assert.equal(regenerated.messages.filter((m) => m.role === "user").length, 1);
  assert.equal(regenerated.messages[0].text, page.messages[0].text);
  assert.notEqual(regenerated.messages[0].id, page.messages[0].id);
  assert.equal((await chat.history("正文搜索")).rows[0].id, id);
  assert.equal((await chat.history("标题")).rows[0].id, id);
  await chat.open(null);
  const n = events.length;
  chat.event({
    kind: "messageDelta",
    sessionId: id,
    messageId: "a",
    delta: "a",
  });
  assert.equal(events.length, n);
  await chat.open(id);
  chat.event({
    kind: "messageDelta",
    sessionId: id,
    messageId: "a",
    delta: "a",
  });
  chat.event({
    kind: "messageDelta",
    sessionId: id,
    messageId: "a",
    delta: "b",
  });
  chat.event({
    kind: "turnFinished",
    sessionId: id,
    status: "cancelled",
    turnId,
  });
  assert.equal(events.at(-2).delta, "ab");
  assert.equal(events.at(-1).running, false);
  await assert.rejects(chat.updateChat("missing","archive"));
  await assert.rejects(chat.updateChat(id,"delete"));
  await assert.rejects(chat.updateChat(id,"rename","  "));
  await chat.updateChat(id,"rename","  Changed title  ");
  await chat.updateChat(id,"save");
  assert.equal((await chat.history("Changed title",0,"saved")).rows[0].id,id);
  await chat.updateChat(id,"archive");
  assert.equal((await chat.history("Changed title")).rows.length,0);
  assert.equal((await chat.history("",0,"saved")).rows.length,0);
  await call("agent.session.flush");
  rt.close();
  await new Promise((r) => setTimeout(r, 500));
  rt = await start();
  assert.equal((await config.read(rt.call)).current.model, model);
  const archived=(await chat.history("Changed title",0,"archived")).rows[0];
  assert.equal(archived.id,id);assert.ok(archived.saved);
  await chat.updateChat(id,"restore");
  await chat.updateChat(id,"unsave");
  assert.equal((await chat.history("",0,"saved")).rows.length,0);
  assert.equal((await chat.history("正文搜索")).rows[0].id, id);
  assert.equal((await chat.open(id)).project, p.name);
  const ref = {
    id: "test-file",
    name: "file.txt",
    path: require("node:path").join(dir, "file.txt"),
    kind: "file",
  };
  await fs.writeFile(ref.path, "test");
  const attached = await chat.send(id, null, "引用附件", [ref]);
  const withFile = await cancelled(attached.turnId);
  assert.deepEqual(withFile.messages.findLast((m) => m.role === "user").files, [
    { id: ref.id, name: ref.name },
  ]);
  const filePlan = await chat.previewRetry(id, withFile.messages.at(-1).id);
  await assert.rejects(
    chat.retry(id, { token: filePlan.token, scope: "workspace" }),
  );
  const retried = await chat.retry(id, {
    token: filePlan.token,
    scope: "conversation",
  });
  const repeated = await cancelled(retried.turnId);
  assert.deepEqual(repeated.messages.findLast((m) => m.role === "user").files, [
    { id: ref.id, name: ref.name },
  ]);
  await assert.rejects(chat.restore(id, old.token));
  const latest = repeated.messages.findLast((m) => m.role === "user");
  const current = await chat.preview(id, latest.id);
  assert.ok(current.count >= 1);
  await assert.rejects(chat.restore(id, "wrong"));
  await chat.restore(id, current.token);
  await assert.rejects(chat.restore(id, current.token));
  assert.ok(!(await chat.page(id)).messages.some((m) => m.id === latest.id));
  assert.equal(await fs.readFile(ref.path, "utf8"), "test");
  const next = await chat.send(id, null, "原始附件", [ref]);
  const attachedPage = await cancelled(next.turnId);
  const question = attachedPage.messages.findLast((m) => m.role === "user");
  const edit = await chat.previewEdit(id, question.id);
  assert.deepEqual(Object.keys(edit).sort(), ["count", "token"]);
  await assert.rejects(chat.edit(id, edit.token, " ", []));
  await assert.rejects(chat.edit(id, edit.token, "修改", ["untrusted"]));
  const replacement = await chat.edit(
    id,
    edit.token,
    "修改附件",
    [ref.id],
    undefined,
    {
      scope: "conversation",
      token: (await chat.preview(id, question.id)).token,
    },
  );
  const changed = await cancelled(replacement.turnId);
  assert.deepEqual(
    changed.messages.filter((m) => m.role === "user").map((m) => m.text),
    [page.messages[0].text, "修改附件"],
  );
  assert.deepEqual(changed.messages.findLast((m) => m.role === "user").files, [
    { id: ref.id, name: ref.name },
  ]);
  await assert.rejects(chat.edit(id, edit.token, "重复", []));
  const firstEdit = await chat.previewEdit(id, changed.messages[0].id);
  const rewrite = await chat.edit(
    id,
    firstEdit.token,
    "替换首轮",
    [],
    undefined,
    {
      scope: "conversation",
      token: (await chat.preview(id, changed.messages[0].id)).token,
    },
  );
  const after = await cancelled(rewrite.turnId);
  assert.deepEqual(
    after.messages.filter((m) => m.role === "user").map((m) => m.text),
    ["替换首轮"],
  );
  assert.equal(await fs.readFile(ref.path, "utf8"), "test");
  const afterId = after.messages[0].id;
  const stale = await rt.call("agent.rollback.preview", {
    sessionId: id,
    messageId: afterId,
    editOnly: true,
  });
  await assert.rejects(
    rt.call("agent.turn.send", {
      sessionId: id,
      onlyIfIdle: true,
      text: "无效",
      editCheckpoint: { ...stale, messageId: afterId, revision: "changed" },
    }),
  );
  assert.equal((await chat.page(id)).messages[0].id, afterId);
});

test("流式增量复用历史，最终消息替换增量且支持更早消息修正", async () => {
  const { split, merge } = await import("./src/message-buffer.ts");
  const rows = Array.from({ length: 10000 }, (_, i) => ({
    id: String(i),
    text: "历史",
    role: "assistant",
  }));
  let state = merge(split(rows), { messageId: "reply", delta: "开" });
  const history = state.history;
  for (let i = 0; i < 1000; i++) {
    state = merge(state, { messageId: "reply", delta: "文" });
    assert.equal(state.history, history);
  }
  assert.equal(state.last.text, "开" + "文".repeat(1000));
  const final = { id: "reply", role: "assistant", text: "最终" };
  state = merge(state, { message: final });
  state = merge(state, { message: { ...rows[2], text: "修正" } });
  assert.equal(state.last, final);
  assert.equal(state.history.length, rows.length);
  assert.equal(state.history[2].text, "修正");
  assert.equal(history[2].text, "历史");
});
test("网页来源仅匹配同轮结果，流式增量不重复发送，历史可恢复", async () => {
  const results = [
    { title: "标题", snippet: "摘要", url: "https://example.org" },
    { title: "缺少摘要", url: "https://example.org/other" },
  ];
  const tool = {
    id: "t",
    toolPath: "/tools/web/search",
    output: { raw: { results } },
  };
  const message = {
    id: "m",
    role: "assistant",
    text: "https://example.org",
    blocks: [{ type: "tool", toolId: "t" }],
  };
  const events = [];
  const service = chatService(
    async (method) => {
      if (method === "agent.session.list") return { sessions: [{ id: "s" }] };
      if (method === "agent.session.readToolArtifact")
        return { output: tool.output };
      return {
        id: "s",
        messages: [
          message,
          { role: "user", text: "新一轮" },
          { ...message, blocks: [] },
        ],
        tools: [{ ...tool, output: { truncated: true } }],
      };
    },
    {},
    (e) => events.push(e),
  );
  await service.history();
  const page = await service.open("s");
  assert.deepEqual(page.messages[0].sources, [
    { url: "https://example.org/", title: "标题", description: "摘要" },
  ]);
  assert.equal(page.messages[2].sources, undefined);
  const event = (kind, data) =>
    service.event({ kind, sessionId: "s", ...data });
  event("toolFinished", { tool });
  for (let n = 0; n < 2; n++)
    event("messageDelta", { messageId: "m", delta: "x".repeat(16385) });
  event("messageCommitted", { message });
  assert.equal(events.shift().step.id, tool.id);
  assert.deepEqual(events[0].sources, page.messages[0].sources);
  assert.equal(events[1].sources, undefined);
  assert.deepEqual(events[2].message.sources, page.messages[0].sources);
});

test("搜索文本与网页地址分流，拒绝特权协议", () => {
  const { destination } = require("./workspace.cjs");
  assert.equal(destination("example.org/a"), "https://example.org/a");
  assert.equal(
    new URL(destination("搜索 中文&?")).searchParams.get("q"),
    "搜索 中文&?",
  );
  for (const input of [
    "javascript:alert(1)",
    "file:///etc/passwd",
    "https://u:p@example.org",
    "data:text/plain,test",
  ])
    assert.throws(() => destination(input));
});
test("文件内容搜索与后台执行结果沿用原工具 ID", () => {
  const { step } = require("./activity.cjs");
  assert.equal(step({ name: "file", label: "Used Lyra tool", input: { action: "grep" } }).title, "Searched code text");
  const shell = { id: "a", name: "shell", status: "completed" };
  assert.equal(step({ ...shell, output: { raw: { stillRunning: true } } }).status, "parked");
  const final = step({ ...shell, status: "failed", output: { raw: { stillRunning: false, exitCode: 1 } } });
  assert.equal(final.id, shell.id);
  assert.equal(final.status, "failed");
});

test("真实步骤投影、同消息推理增量、历史按需加载和会话隔离", async () => {
  const { merge, split } = await import("./src/message-buffer.ts");
  let state = split([]),
    reads = 0;
  const tool = {
    id: "t",
    status: "running",
    name: "run",
    input: { command: "echo ok", secret: "hidden" },
    changes: [{ kind: "file", path: "src/test.ts" }],
  };
  const chat = chatService(
    async (method) => {
      if (method === "agent.session.list") return { sessions: [{ id: "s" }] };
      if (method === "agent.session.readToolArtifact") {
        reads++;
        return { output: { content: "ok", raw: { secret: true } } };
      }
      return {
        id: "s",
        messages: [
          {
            role: "assistant",
            id: "m",
            text: "结果",
            reasoningContent: "过程",
            blocks: [{ type: "tool", toolId: "t" }],
          },
        ],
        tools: [{ ...tool, output: { truncated: true, preview: "secret" } }],
      };
    },
    {},
    (e) => {
      state = merge(state, e);
    },
  );
  await chat.history();
  const page = await chat.open("s");
  assert.equal(reads, 0);
  assert.equal(page.messages[0].reasoning, "过程");
  assert.doesNotMatch(JSON.stringify(page), /secret|hidden/);
  assert.equal(await chat.artifact("s", "t"), "ok");
  await assert.rejects(chat.artifact("s", "forged"));
  const event = (kind, data) => chat.event({ sessionId: "s", kind, ...data });
  event("messageReasoningDelta", { messageId: "m", delta: "过程" });
  event("toolStarted", { messageId: "m", tool });
  event("toolUpdated", { tool: { ...tool, status: "completed" } });
  event("messageCommitted", {
    message: { id: "m", role: "assistant", text: "结果" },
  });
  assert.equal(state.last.reasoning, "过程");
  assert.equal(state.last.steps.length, 1);
  assert.equal(state.last.steps[0].status, "completed");
  assert.deepEqual(state.last.steps[0].paths, ["src/test.ts"]);
  await chat.open(null);
  await assert.rejects(chat.artifact("s", "t"));
});
test("审批重查会话、请求内容、类型与版本，只允许真实选项", async () => {
  let selected = "s";
  const request = {
    kind: "permission",
    sessionId: "s",
    turnId: "turn",
    id: "g",
    payload: { title: "读取文件" },
  };
  const sent = [];
  const api = require("./activity.cjs").gates(
    async (method, body) => {
      if (method === "agent.userGate.list") return { gates: [request] };
      assert.equal(method, "agent.userGate.resolve");
      sent.push(body);
    },
    () => selected,
  );
  async function token() {
    return (await api.gates("s"))[0].token;
  }
  const first = await token();
  await assert.rejects(api.respond("s", first, "true"));
  request.payload.title = "写入文件";
  await assert.rejects(api.respond("s", first, true));
  assert.equal(sent.length, 0);
  await api.respond("s", await token(), false);
  assert.equal(sent[0].allowed, false);
  request.kind = "clarification";
  request.payload = { options: [{ value: "brief", label: "简短" }] };
  await assert.rejects(api.respond("s", await token(), 1));
  await api.respond("s", await token(), 0);
  assert.equal(sent[1].selectedOptionValue, "brief");
  request.kind = "plan_review";
  request.payload = { activeVersionId: "v1", markdown: "测试计划" };
  const old = await token();
  request.payload.activeVersionId = "v2";
  await assert.rejects(api.respond("s", old, "approve"));
  await api.respond("s", await token(), "approve");
  assert.equal(sent[2].expectedReviewVersion, "v2");
  selected = "other";
  await assert.rejects(api.respond("s", old, "approve"));
  assert.equal(sent.length, 3);
});
test("回退确认绑定预览，文件恢复只接受显式选择和原始文件版本", async () => {
  const requests = [];
  const r = {
    available: true,
    removedMessageCount: 4,
    revision: "7",
    checkpointId: "a",
    fileVersion: "snapshot",
    warnings: ["范围有限"],
    changedFiles: [
      {
        path: "src/test.ts",
        absolutePath: "private",
        restoreAction: "writePreviousContent",
      },
    ],
  };
  const service = chatService(
    async (method, args) => {
      if (method === "agent.session.list") return { sessions: [{ id: "s" }] };
      if (method === "agent.session.readWindow")
        return {
          id: "s",
          messages: [
            {
              id: "m",
              role: "user",
              text: "原问题",
              rollback: { available: true },
            },
            ...["tool1", "tool2", "last"].map((id) => ({
              id,
              role: "assistant",
              text: "answer",
            })),
          ],
        };
      if (method === "agent.rollback.preview")
        return args.editOnly
          ? { ...r, editReady: true, revision: "edit-v" }
          : r;
      requests.push({ method, args });
      if (method === "agent.turn.send") return { sent: true, turnId: "new" };
    },
    { read: async () => ({ current: "test" }) },
    () => {},
  );
  await service.history();
  await service.open("s");
  const p = await service.preview("s", "m");
  assert.deepEqual(p.files, [
    { path: "src/test.ts", action: "writePreviousContent" },
  ]);
  assert.deepEqual(p.warnings, ["范围有限"]);
  assert.equal(p.allowFiles, true);
  await assert.rejects(service.restore("s", p.token, true));
  await service.restore("s", p.token, "workspace");
  assert.deepEqual(requests[0], {
    method: "agent.rollback.restore",
    args: {
      sessionId: "s",
      messageId: "m",
      revision: "7",
      checkpointId: "a",
      fileVersion: "snapshot",
    },
  });
  await assert.rejects(service.restore("s", p.token, "workspace"));
  r.filesBlocked = true;
  const q = await service.preview("s", "m");
  assert.equal(q.allowFiles, false);
  await assert.rejects(service.restore("s", q.token, "workspace"));
  await service.restore("s", q.token, "conversation");
  assert.equal(requests[1].method, "agent.rollback.restoreConversation");
  assert.equal(requests.length, 2);
  const target = await service.previewEdit("s", "m");
  const resend = (token) =>
    service.edit("s", target.token, "edited", [], undefined, {
      token,
      scope: "workspace",
    });
  const blocked = await service.preview("s", "m");
  await assert.rejects(resend(blocked.token));
  r.filesBlocked = false;
  const other = await service.preview("s", "other");
  await assert.rejects(resend(other.token));
  const safe = await service.preview("s", "m");
  await resend(safe.token);
  assert.equal(requests.length, 3);
  assert.equal(requests[2].method, "agent.turn.send");
  assert.deepEqual(requests[2].args.editCheckpoint, {
    messageId: "m",
    checkpointId: "a",
    revision: "edit-v",
    scope: "workspace",
    fileVersion: "snapshot",
  });
  const plan = await service.previewRetry("s", "last");
  assert.deepEqual(plan.files, p.files);
  await assert.rejects(
    service.retry("s", { token: "wrong", scope: "workspace" }),
  );
  await service.retry("s", { token: plan.token, scope: "workspace" });
  assert.equal(requests[3].args.text, "原问题");
  assert.deepEqual(
    requests[3].args.editCheckpoint,
    requests[2].args.editCheckpoint,
  );
  await assert.rejects(
    service.retry("s", { token: plan.token, scope: "workspace" }),
  );
});

test("通知跨会话去重、待处理生命周期与已读持久化", async () => {
  const home = await fs.mkdtemp(
    require("node:path").join(require("node:os").tmpdir(), "lyra-notices-"),
  );
  const { notifications } = require("./notifications.cjs");
  const start = () =>
    notifications(
      home,
      async (_, p) => ({ id: p.sessionId, title: p.sessionId }),
      () => {},
    );
  const center = await start();
  const finished = {
    kind: "turnFinished",
    sessionId: "background",
    turnId: "a",
    status: "finished",
  };
  await Promise.all([center.event(finished), center.event(finished)]);
  const gate = {
    kind: "userGateRequested",
    sessionId: "other",
    gate: {
      id: "gate",
      turnId: "b",
      kind: "permission",
      payload: { private: "do not save" },
    },
  };
  await center.event(gate);
  assert.equal(center.snapshot().unread, 2);
  assert.equal(center.snapshot().rows[0].title, "需要授权");
  await center.change("read-all");
  assert.equal((await start()).snapshot().unread, 0);
  assert.equal((await start()).snapshot().rows.length, 1);
  await center.change("clear-read");
  assert.equal(center.snapshot().rows[0].gate, "gate");
  await center.event({
    kind: "userGateResolved",
    sessionId: "other",
    gateId: "gate",
  });
  assert.equal(center.snapshot().rows.length, 0);
  await center.event({ ...finished, status: "cancelled", turnId: "c" });
  assert.equal(center.snapshot().unread, 0);
  await center.event({ ...finished, status: "failed", turnId: "d" });
  assert.equal(center.snapshot().rows[0].title, "任务失败");
  await assert.rejects(center.change("read", "foreign"));
  await fs.unlink(require("node:path").join(home, "notifications.json"));
  await fs.rmdir(home);
});

test("系统通知只投递新增事件，已读撤回，点击定位，平台不支持时保留收件箱", () => {
  const sent = [],
    opened = [];
  const { systemNotices } = require("./system-notices.cjs");
  class Fake extends require("node:events").EventEmitter {
    static isSupported() {
      return true;
    }
    constructor(data) {
      super();
      this.data = data;
    }
    show() {
      sent.push(this);
    }
    close() {
      this.closed = true;
      this.emit("close");
    }
  }
  const row = { title: "需要授权", label: "测试", id: "a", read: false };
  const state = { rows: [row] };
  const service = systemNotices(Fake, (id) => opened.push(id));
  service.sync(state);
  assert.equal(sent.length, 0);
  service.sync(state, row);
  service.sync(state, row);
  assert.equal(sent.length, 1);
  sent[0].emit("click");
  assert.deepEqual(opened, ["a"]);
  service.sync(state, row);
  service.sync({ rows: [] });
  assert.equal(sent[1].closed, true);
  Fake.isSupported = () => false;
  service.sync(state, row);
  assert.equal(sent.length, 2);
  assert.equal(state.rows.length, 1);
});

test("项目文件仅按需读取已列出的普通文件", async (t) => {
  const path = require("node:path"),
    dir = await fs.mkdtemp(
      path.join(require("node:os").tmpdir(), "lyra-tree-"),
    );
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.mkdir(path.join(dir, "src"));
  await fs.writeFile(path.join(dir, "src", "a.ts"), "hello");
  await fs.truncate(path.join(dir, "src", "a.ts"), 600000);
  await fs.symlink(
    require("node:os").tmpdir(),
    path.join(dir, "link"),
    process.platform === "win32" ? "junction" : "dir",
  );
  let reads = 0;
  const files = require("./project-files.cjs")(async (method, { path }) => {
    reads++;
    assert.equal(method, "files.read_directory");
    return {
      entries: (await fs.readdir(path, { withFileTypes: true })).map((e) => ({
        kind: e.isFile() ? "file" : "directory",
        name: e.name,
      })),
    };
  }, dir);
  await files("list-files", { path: "" });
  assert.equal(reads, 1);
  await assert.rejects(files("preview-file", { path: "src/a.ts" }));
  await assert.rejects(files("list-files", { path: "link" }));
  await assert.rejects(files("list-files", { path: ".." }));
  await files("list-files", { path: "src" });
  await assert.rejects(files("preview-file", { path: "src/a.ts" }), /512/);
  assert.equal(reads, 2);
});

test("连续工具跨消息合并，正文、用户和历史分页边界保留", async () => {
  const { groupHistory } = await import("./src/message-buffer.ts");
  const step = (id) => ({ id, role: "assistant", text: "", steps: [{ id }] });
  const list = [
    step("1"),
    step("2"),
    { id: "3", role: "assistant", text: "答复" },
    step("4"),
    { id: "5", role: "user", text: "提问" },
    step("6"),
  ];
  const { groups, previous } = groupHistory(list, "assistant");
  assert.deepEqual(
    groups.map((g) => g.message.id),
    ["4", "5"],
  );
  assert.deepEqual(
    groups[0].previous.map((m) => m.id),
    ["1", "2", "3"],
  );
  assert.deepEqual(
    previous.map((m) => m.id),
    ["6"],
  );
  assert.equal(groupHistory(list, "user").groups.at(-1).message.id, "6");
  assert.equal(list.length, 6);
});

test("manual model verification preserves siblings and discovery uses saved provider", async t=>{
  const dir=await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(),"lyra-models-"));
  const requests=[];
  const server=require("node:http").createServer((req,res)=>{
    requests.push(req.url);
    req.resume();
    res.setHeader("Content-Type","application/json");
    res.end(JSON.stringify(req.url==="/api/tags"?{models:[{name:"third",model:"third"}]}:{message:{role:"assistant",content:"OK"}}));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const config=providers(dir), rt=await connect(dir,()=>{},config.host);
  t.after(()=>{server.close();rt.close()});
  const url="http://127.0.0.1:"+server.address().port;
  const started=performance.now();
  const ids=await config.preview(rt.call,{id:"ollama",url,secret:"",create:true},new AbortController().signal);
  console.log("preview ms",Math.round(performance.now()-started));
  assert.deepEqual(ids,["third"]);
  assert.equal((await config.read(rt.call)).list.length,0);
  const save=model=>config.save(rt.call,{id:"ollama",url,model,secret:""},new AbortController().signal);
  await rt.call("agent.provider.profile.save", {
    routeId:"ollama", profileName:"ollama", baseUrl:url, defaultModel:"first",
    models:[{id:"first",contextWindow:32768}], setDefault:true,
  });
  const verifying=performance.now();
  await save("first");
  console.log("save ms",Math.round(performance.now()-verifying));
  assert.deepEqual(requests,["/api/tags"]);
  const data=await save("second");
  assert.equal(data.current.model,"second");
  const rows=(await rt.call("agent.models.list")).models;
  assert.equal(rows.find(m=>m.provider==="ollama" && m.model==="first").contextWindow,32768);
  assert.deepEqual(data.current.models.sort(),["first","second"]);
  await rt.call("agent.models.switch",{provider:"ollama",model:"first"});
  assert.equal((await config.read(rt.call)).current.model,"first");
  await assert.rejects(config.refresh(rt.call,"unknown"));
  const refreshing=performance.now();
  const fresh=await config.refresh(rt.call,"ollama");
  console.log("refresh ms",Math.round(performance.now()-refreshing));
  assert.deepEqual(requests,["/api/tags","/api/tags"]);
  assert.ok(fresh.current.candidates.includes("third"));
  assert.ok(!fresh.current.models.includes("third"));
  await assert.rejects(config.selectModels(rt.call,"ollama",[{model:"first",enabled:false}]));
  await assert.rejects(config.selectModels(rt.call,"ollama",[{model:"second",enabled:false},{model:"foreign",enabled:true}]));
  const changed=await config.selectModels(rt.call,"ollama",[{model:"second",enabled:false},{model:"third",enabled:true}]);
  assert.deepEqual(changed.current.models.sort(),["first","third"]);
  const restored=await config.selectModels(rt.call,"ollama",[{model:"second",enabled:true}]);
  assert.deepEqual(restored.current.models.sort(),["first","second","third"]);
});

test("provider search resolves names, protocols, mixed scripts and typos",async()=>{
 const {providerTerms,providerFilter}=await import("./src/provider-search.ts");
 const native=providerTerms({id:"openai",label:"OpenAI",protocol:"openai_responses",models:[],candidates:[]});
 assert.equal(providerFilter("openai","自定义 OpenAI",native),0);
 for(const [id,protocol,queries] of [
  ["ollama","ollama_chat",["羊","欧拉ma","自定义 Ollama 协议","ollmaa"]],
  ["glm","openai_chat_completions",["清华","智谱","ChatGLM","Z.AI"]],
  ["moonshot_cn","openai_chat_completions",["月之暗面","kimi"]],
  ["alibaba","openai_chat_completions",["阿里千问","通义千问","qwen","百炼"]],
  ["deepseek","openai_chat_completions",["深度求索","deepsek","DeepSeek R1","ＤＳ"]],
  ["google_gemini","gemini_generate_content",["自定义 Gemini","谷歌","Gemini 协议"]],
  ["custom_openai_compatible","openai_chat_completions",["自定义","自定义 OpenAI","OpenAI 兼容"]]
 ]){
 const words=providerTerms({id,protocol,label:id,models:["some-actual-model"],candidates:[]});
 for(const q of [...queries,"actual-model"])assert.ok(providerFilter(id,q,words)>0,q);
 assert.equal(providerFilter(id,"ISO",words),0);
 }
});

test("Gemini native verification uses the configured base and protocol",async t=>{
  const dir=await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(),"lyra-gemini-"));
  let request;
  const server=require("node:http").createServer(async(req,res)=>{
    let body="";for await(const chunk of req)body+=chunk;
    request={path:req.url,key:req.headers["x-goog-api-key"],body:JSON.parse(body)};
    res.end(JSON.stringify({candidates:[{content:{parts:[{text:"OK"}]}}]}));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const config=providers(dir,{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()});
  const rt=await connect(dir,()=>{},config.host);
  t.after(()=>{server.close();rt.close()});
  const draft={id:"google_gemini",model:"gemini-test",url:"http://127.0.0.1:"+server.address().port+"/v1beta",secret:"fixture"};
  await config.testProvider(rt.call,draft,new AbortController().signal);
  assert.equal((await config.read(rt.call)).list.length,0);
  const result=await config.save(rt.call,draft,new AbortController().signal);
  assert.equal(request.path,"/v1beta/models/gemini-test:generateContent");
  assert.equal(request.key,"fixture");
  assert.ok(request.body.contents.length);
  assert.deepEqual(result.current.models,["gemini-test"]);
  const add=label=>config.save(rt.call,{create:true,id:"google_gemini",label,model:"another",url:"http://127.0.0.1:"+server.address().port+"/v1beta",secret:"fixture2"},new AbortController().signal);
  const added=await add("Second");
  assert.equal(added.list.length,2);
  assert.equal(added.current.label,"Second");
  const id=added.current.id;
  assert.notEqual(id,"google_gemini");
  await assert.rejects(add("Second"));
  const keys=async()=> (await fs.readdir(dir)).filter(f=>f.endsWith(".bin"));
  assert.equal((await keys()).length,2);
  await assert.rejects(config.remove(rt.call,"missing"));
  const remaining=await config.remove(rt.call,id);
  assert.equal(remaining.current.id,"google_gemini");
  assert.equal((await keys()).length,1);
  const empty=await config.remove(rt.call,"google_gemini");
  assert.equal(empty.current,undefined);
  assert.equal(empty.list.length,0);
  assert.equal((await keys()).length,0);
});

test("vision metadata survives draft, restart, and attachment delivery",async t=>{
  const dir=await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(),"lyra-vision-"));
  const png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const image=require("node:path").join(dir,"example.png");
  await fs.writeFile(image,Buffer.from(png,"base64"));
  const bodies=[];let bare=false;
  const server=require("node:http").createServer(async(req,res)=>{
    let raw="";for await(const c of req)raw+=c;
    res.setHeader("Content-Type","application/json");
    if(req.url==="/v1/models")return res.end(JSON.stringify({data:bare?[{id:"studio-unknown"}]:[{id:"studio-unknown",input_modalities:["text","image"]},{id:"text-only",input_modalities:["text"]}]}));
    bodies.push(JSON.parse(raw));res.end(JSON.stringify({choices:[{message:{role:"assistant",content:"OK"},finish_reason:"stop"}]}));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const config=providers(dir);
  let rt=await connect(dir,()=>{},config.host);
  t.after(()=>{server.close();rt.close()});
  const draft={id:"local_openai_compatible",create:true,url:"http://127.0.0.1:"+server.address().port+"/v1",secret:""};
  await config.preview(rt.call,draft,new AbortController().signal);
  await config.save(rt.call,{...draft,model:"auto/deepseek-v4.1-flash",extraModels:["studio-unknown","text-only","gpt-4o","manual"],modelOverrides:{manual:{"input.image":"supported"}}},new AbortController().signal);
  rt.close();await new Promise(r=>setTimeout(r,500));rt=await connect(dir,()=>{},config.host);
  bare=true;
  const saved=(await config.read(rt.call)).current;
  await config.refresh(rt.call,saved.id);
  const {models}=await rt.call("agent.models.list");
  const vision=id=>models.find(m=>m.model===id)?.supportsImageInput;
  assert.equal(vision("studio-unknown"),true,"provider vision");
  assert.equal(vision("text-only"),false,"text only");
  assert.equal(vision("gpt-4o"),true,"offline catalog");
  assert.equal(vision("auto/deepseek-v4.1-flash"),true,"gateway release alias");
  assert.equal(vision("manual"),true,"saved override");
  for(const flag of ["unsupported","supported","auto"]){
    const updated=await config.selectModels(rt.call,saved.id,[{model:"auto/deepseek-v4.1-flash",enabled:true,overrides:{"input.image":flag}}]);
    if(flag!=="auto")assert.equal(updated.current.capabilities["auto/deepseek-v4.1-flash"].automatic["input.image"],true);
    assert.equal(updated.current.capabilities["auto/deepseek-v4.1-flash"].effective["input.image"],flag!=="unsupported");
  }
  const s=await rt.call("agent.session.create",{workingDir:dir});
  await rt.call("agent.turn.send",{sessionId:s.id,text:"describe",fileCitations:[{id:"fixture",name:"example.png",kind:"file",path:image}]});
  for(let i=0;i<120&&!bodies.length;i++)await new Promise(r=>setTimeout(r,50));
  assert.ok(bodies.length,"model received request");
  assert.ok(JSON.stringify(bodies[0].messages).includes("data:image/png;base64,"),"image reaches provider");
});

test("Ollama probes only the active model and sends the image on its first turn",async t=>{
  const dir=await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(),"lyra-show-"));
  const image=require("node:path").join(dir,"sample.png");
  await fs.writeFile(image,Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64"));
  const probes=[],messages=[];
  const server=require("node:http").createServer(async(req,res)=>{
    let raw="";for await(const c of req)raw+=c;
    res.setHeader("Content-Type","application/json");
    if(req.url==="/api/tags")return res.end(JSON.stringify({models:Array.from({length:100},(_,i)=>({name:"test-"+i}))}));
    if(req.url==="/api/show"){probes.push(JSON.parse(raw).model);return res.end(JSON.stringify({capabilities:["completion","vision","tools"]}))}
    if(req.url==="/api/chat")messages.push(...JSON.parse(raw).messages);
    res.end(JSON.stringify({message:{role:"assistant",content:"OK"},done:true})+"\n");
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const config=providers(dir),rt=await connect(dir,()=>{},config.host);
  t.after(()=>{server.close();rt.close()});
  const draft={id:"ollama",create:true,url:"http://127.0.0.1:"+server.address().port,secret:""};
  const ids=await config.preview(rt.call,draft,new AbortController().signal);
  assert.equal(ids.length,100);
  await config.save(rt.call,{...draft,model:"test-7",extraModels:["test-8"]},new AbortController().signal);
  assert.deepEqual(probes,[]);
  const s=await rt.call("agent.session.create",{workingDir:dir});
  await rt.call("agent.turn.send",{sessionId:s.id,text:"describe",fileCitations:[{id:"fixture",name:"sample.png",kind:"file",path:image}]});
  for(let i=0;i<120&&!messages.length;i++)await new Promise(r=>setTimeout(r,50));
  assert.deepEqual(probes,["test-7"]);
  assert.ok(messages.some(m=>m.images?.length));
});

test("search preferences persist and preserve URL navigation",async t=>{
 const {destination,browserPreferences}=require("./workspace.cjs");
 const dir=await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(),"lyra-search-"));
 const prefs=await browserPreferences(dir);
 assert.equal(prefs.engine,"bing");
 for(const [id,host,key] of [["google","www.google.com","q"],["baidu","www.baidu.com","wd"],["duckduckgo","duckduckgo.com","q"],["bing","www.bing.com","q"]]){
  await prefs.change(id);
  const engine=(await browserPreferences(dir)).engine;
  const url=new URL(destination("a & 中文",engine));
  assert.equal(url.hostname,host);
  assert.equal(url.searchParams.get(key),"a & 中文");
  assert.equal(destination("https://example.org/p?q=1",engine),"https://example.org/p?q=1");
 }
 await assert.rejects(prefs.change("__proto__"));
});
test("independent session can join a known project once",async t=>{
 const dir=await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(),"lyra-project-"));
 const config=providers(dir),rt=await connect(dir,()=>{},config.host);
 t.after(()=>rt.close());
 const chat=chatService(rt.call,config,()=>{});
 await rt.call("agent.projects.register",{workingDir:dir});
 const [project]=await chat.listProjects();
 const s=await rt.call("agent.session.create",{title:"independent"});
 const row=(await chat.history()).rows.find(r=>r.id===s.id);
 assert.ok(row.canBind);
 await assert.rejects(chat.updateChat(row.id,"bind","unknown"));
 await chat.updateChat(row.id,"bind",project.id);
 const boundRow=(await chat.history()).rows.find(r=>r.id===s.id);
 assert.equal(boundRow.directory,project.directory);
 assert.equal(boundRow.canBind,false);
 const pinned=await rt.call("agent.session.create",{title:"project-owned",workingDir:dir});
 assert.equal((await chat.history()).rows.find(r=>r.id===pinned.id).canBind,false);
 await assert.rejects(chat.updateChat(pinned.id,"bind",project.id));
 await assert.rejects(chat.updateChat(row.id,"bind",project.id));
});

test("settings: isolated skill and pinned memory lifecycle",async t=>{
 const dir=await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(),"lyra-pref-"));
 const config=providers(dir),rt=await connect(dir,()=>{},config.host);
 t.after(()=>rt.close());
 const fixture=dir+"/fixture";
 await fs.mkdir(fixture);
 await fs.writeFile(fixture+"/SKILL.md","---\nid: test-skill\nname: Test Skill\ndescription: Fixture\n---\nSample only.\n");
 const pref=require("./preferences.cjs")(rt.call);
 const manage=require("./skills.cjs")(rt.call,async()=>fixture);
 await manage("folder");const [skill]=await manage("list");assert.ok(skill.active);
 const info=await manage("detail",skill);
 assert.equal(info.prompt,"Sample only.");
 const changeSkill={id:skill.id,prompt:"New instructions",fingerprint:info.sourceFingerprint};
 await manage("edit",changeSkill);
 assert.equal((await manage("detail",skill)).prompt,changeSkill.prompt);
 await assert.rejects(manage("edit",changeSkill));
 assert.match(await fs.readFile(fixture+"/SKILL.md","utf8"),/Sample only/);
 await manage("delete",skill);
 assert.deepEqual(await manage("list"),[]);
 await manage("folder");
 await manage("toggle",{id:skill.id,active:false});
 const fromFile=require("./skills.cjs")(rt.call,async()=>fixture+"/SKILL.md");
 assert.equal((await fromFile("list"))[0].active,false);
 await fromFile("delete",skill);
 await fromFile("file");
 assert.equal((await fromFile("detail",skill)).prompt,"Sample only.");
 await fromFile("toggle",{id:skill.id,active:false});assert.equal((await manage("list"))[0].active,false);
 const record=await rt.call("agent.memory.frozen.create",{scope:"global",fact:"Old entry",content:{text:"Old entry",kind:"memory_agent_fact"}});
 const [prior]=await pref("memories");
 await pref("memories",{action:"edit",id:record.record.id,previous:prior.name,revision:prior.revision,value:"New entry"});
 const check=(await rt.call("agent.memory.frozen.search",{query:"New entry"})).records[0];
 assert.equal(check.content.text,"New entry");
 assert.equal(check.content.kind,"memory_agent_fact");
 await pref("memories",{action:"archive",id:check.id,previous:check.fact,revision:check.revision});
 const [m]=await pref("memories",{action:"create",value:"Testing a sample"});
 const change={action:"edit",previous:m.name,id:m.id,revision:m.revision,value:"Use SI units"};
 const [edited]=await pref("memories",change);
 assert.equal(edited.name,change.value);
 assert.ok(edited.revision>m.revision);
 await assert.rejects(pref("memories",change));
 const result=await rt.call("agent.memory.frozen.search",{query:"SI units"});
 assert.equal(result.records[0].content.fact,change.value);
 assert.equal(result.records[0].sourceType,"user_declaration");
 assert.deepEqual(await pref("memories",{action:"archive",previous:edited.name,id:m.id,revision:edited.revision}),[]);
});

test("MCP lifecycle and encrypted stdio variables",async t=>{
 const dir=await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(),"lyra-mcp-"));
 const {vault,manager}=require("./mcp.cjs");
 const secure=vault({isEncryptionAvailable:()=>true, encryptString:v=>Buffer.from(v),decryptString:v=>v.toString()},()=>{throw Error()});
 const rt=await connect(dir,()=>{},secure.host);
 t.after(()=>rt.close());
 const m=manager(rt.call,secure.seal);
 const file=dir+"/server.cjs";
 await fs.writeFile(file,`require('node:fs').writeFileSync('server.pid',String(process.pid));require('readline').createInterface({input:process.stdin}).on('line',line=>{
 const req=JSON.parse(line);
 if(req.id==null)return;
 const result=req.method==='initialize'?{protocolVersion:req.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'fixture',version:'1'}}:{tools:[{name:process.env.LYRA_SAMPLE==='sample'?'demo':'missing',description:'local',inputSchema:{type:'object'}}]};
 console.log(JSON.stringify({jsonrpc:'2.0',id:req.id,result}))
 })`);
 const d={kind:"stdio",name:"Fixture",command:process.execPath,args:[file],cwd:dir,values:[{key:"LYRA_SAMPLE",value:"sample"}],variables:[],startup:5000,timeout:5000};
 await m("save",d);
 const [row]=await m();
 assert.equal(row.enabled,false);
 const id=row.id;
 const saved=await m("detail",{id});
 assert.equal(saved.values[0].value,"");
 assert.equal(saved.values[0].stored,true);
 await m("save",{...saved,name:"Renamed"});
 assert.equal(await m("test",{id}),true);
 assert.equal((await m("tools",{id}))[0].name,"demo");
 assert.equal((await m())[0].enabled,false);
 const child=Number(await fs.readFile(dir+"/server.pid","utf8"));
 const alive=()=>{try{process.kill(child,0);return true}catch{return false}};
 for(let i=0;i<50&&alive();i++)await new Promise(r=>setTimeout(r,40));
 assert.equal(alive(),false);
 await m("toggle",{id,enabled:true});
 await m("save",{...await m("detail",{id}),name:"Edited"});
 assert.equal((await m())[0].enabled,true);
 await m("disconnect",{id});
 await m("delete",{id});
 assert.deepEqual(await m(),[]);
 const seen=[];
 const server=require("node:http").createServer(async(req,res)=>{
 if(req.method!=="POST"){res.writeHead(405).end();return}
 seen.push(req.headers.authorization);
 let body="";for await(const chunk of req)body+=chunk;
 const q=JSON.parse(body);
 if(q.id==null){res.writeHead(202).end();return}
 const result=q.method==="initialize"?{protocolVersion:q.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:"fixture",version:"1"}}:{tools:[{name:"remote",description:"local",inputSchema:{type:"object"}}]};
 res.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify({jsonrpc:"2.0",id:q.id,result}));
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 t.after(()=>server.close());
 await m("save",{...d,kind:"http",url:"http://127.0.0.1:"+server.address().port+"/mcp",values:[{key:"Authorization",value:"Bearer fixture"}]});
 const [http]=await m();
 assert.equal(await m("test",http),true);
 assert.equal((await m("tools",http))[0].name,"remote");
 assert.ok(seen.length>=2&&seen.every(x=>x==="Bearer fixture"));
 await m("delete",http);
 for(const kind of ["sse","http"]){
 const remote={...d,kind,url:"https://example.invalid/mcp",bearer:"EXAMPLE_TOKEN",variables:[{key:"X-Org",value:"ORG"}]};
 await assert.rejects(m("save",{...remote,url:"file:///etc"}));
 await m("save",remote);
 const [item]=await m();
 const data=await m("detail",item);
 assert.equal(data.kind,kind);
 assert.equal(data.bearer,"EXAMPLE_TOKEN");
 assert.equal(data.variables[0].value,"ORG");
 await assert.rejects(m("save",{...data,url:"https://other.invalid/mcp"}));
 await m("delete",item);
 }
});

test("Memory settings: scopes, links, history, non-ranking search and maintenance",async t=>{
 const dir=await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(),"lyra-memory-"));
 const rt=await connect(dir,()=>{});t.after(()=>rt.close());
 const pref=require("./preferences.cjs")(rt.call);
 const m=(action,d={})=>pref("memories",{...d,action,managed:true});
 const list=async(page="shared",q={})=>(await m("list",{page,...q})).rows;
 const op=r=>({id:r.id,revision:r.revision,previous:r.fact});
 const {project}=await rt.call("agent.projects.register",{workingDir:dir});
 await m("create",{value:"First project note",scope:"project",projectId:project.id,layer:"shared",tags:"one, two"});
 await m("create",{value:"Second note",scope:"global",layer:"frozen"});
 const [first]=await list("shared",{scope:"project",query:"two"});
 assert.equal(first.accessCount,0);
 assert.equal((await list("shared",{query:"first"}))[0].accessCount,0);
 assert.equal((await list("shared",{scope:"global"})).length,0);
 await m("edit",{...op(first),value:"Edited project note",tags:"test"});
 const rows=await list();assert.equal(rows.length,1);
 const r=rows[0];assert.equal(r.fact,"Edited project note");
 const [f]=await list("frozen");
 await assert.rejects(m("link",{...op(r),other:f.id}));
 await m("create",{value:"Related note",scope:"project",projectId:project.id,layer:"frozen"});
 const related=(await list("frozen",{scope:project.id}))[0];
 await m("link",{...op(r),other:related.id});
 const [linked]=await list();assert.equal(linked.relatedTo[0].targetId,related.id);
 await m("archive",op(linked));
 const [a]=await list("archived");assert.equal(a.layer,"shared");
 await m("restore",op(a));
 const [back]=await list();assert.equal(back.id,first.id);
 await m("tombstone",op(back));
 const [gone]=await list("forgotten");assert.equal(gone.fact,"[forgotten]");
 await m("hard_delete",op(gone));assert.equal((await list("forgotten")).length,0);
 const {id}=await rt.call("agent.session.create",{workingDir:dir});
 assert.equal((await m("session",{id})).layers.length,4);
 await assert.rejects(m("recover",{id}));
 assert.ok((await m("recall",{query:"Second"})).matches.length);
 for(const action of ["export","projectFiles"])assert.ok((await m(action)).paths.length);
 assert.ok((await m("rebuild")).ftsRecords>=1);
 for(const page of ["cleanup","review","history","sessions"])assert.ok(Array.isArray(await list(page)));
});

test("Memory review checks changed targets before applying project proposals",async t=>{
 const dir=await fs.mkdtemp(require("node:path").join(require("node:os").tmpdir(),"lyra-review-"));
 const rt=await connect(dir,()=>{});t.after(()=>rt.close());
 const pref=require("./preferences.cjs")(rt.call);
 const m=(action,d={})=>pref("memories",{...d,action,managed:true});
 const {project}=await rt.call("agent.projects.register",{workingDir:dir});const {record}=await rt.call("agent.memory.shared.update",{fact:"original",scope:"project",projectId:project.id});
 const db=new (require("node:sqlite").DatabaseSync)(require("node:path").join(dir,"runtime","memory.sqlite"));
 try{
 const add=db.prepare("INSERT INTO memory_candidates(id,fact,content_json,category,scope,confidence,source_type,proposed_action,conflict_with,target_id,status,created_at,layer) VALUES(?,?,'{}','other',?,0.9,'agent_inference','update',?,?,?,?,'shared')");
 for(const status of ["pending","needs_user_confirmation","stability_pending"])add.run(status,"suggested "+status,"project:"+project.id,record.id,record.id,status,new Date().toISOString());
 }finally{db.close()}
 const {rows}=await m("list",{page:"review"});assert.equal(rows.length,3);
 const info=async id=>{const r=await m("reviewInfo",{id});return {id,previous:r.fact,proposedAction:r.proposedAction,target:r.previous}};
 const stale=await info("pending");assert.equal(stale.target,"original");
 await m("apply",await info("needs_user_confirmation"));
 await assert.rejects(m("apply",stale));
 await m("reject",await info("pending"));
 assert.equal((await m("list",{page:"history"})).rows.length,2);
 assert.equal((await m("list",{page:"shared"})).rows[0].fact,"suggested needs_user_confirmation");
});

test("工具按首次出现位置保留，晚到的完成事件不移动子任务", async () => {
  const {merge,split}=await import("./src/message-buffer.ts")
  const send=(s,event)=>merge(s,{messageId:"a",...event})
  let s=send(split([]),{step:{id:"before"}})
  s=send(s,{delta:"接着检查"})
  s=send(s,{step:{id:"after"}})
  s=send(s,{message:{id:"a",role:"assistant",text:"接着检查"}})
  s=merge(s,{message:{id:"b",role:"assistant",text:"完成"}})
  s=merge(s,{step:{id:"before",agentId:"child",status:"completed"}})
  const [a]=s.history
  assert.equal(a.leadingSteps,1)
  assert.deepEqual(a.steps.map(t=>t.id),["before","after"])
  assert.equal(a.steps[0].agentId,"child")
  assert.equal(s.last.id,"b")
})

test("工作过程按顺序合并相邻同类工具，保留答复与澄清记录", async()=>{
  const {workParts,groupHistory}=await import("./src/message-buffer.ts");
  const {step}=require("./activity.cjs");
  const question=step({id:"q",name:"clarification",input:{question:"Where?"},output:{answer:"Local"}});
  assert.equal(question.preview,"Where?");
  assert.equal(question.answer,"Local");
  const action=id=>step({id,name:"shell",input:{action:"run",command:"echo "+id}});
  const prev=[{id:"a",text:"start",steps:[action("a")]},{id:"b",text:"",steps:[action("b")]},{id:"c",text:"next",steps:[action("c"),question]}];
  const final={id:"end",text:"done"};
  const parts=workParts(prev,final,false);
  assert.deepEqual(parts.map(p=>p.type==="steps"?p.steps.map(t=>t.id):p.message.text),["start",["a","b"],"next",["c"],["q"]]);
  assert.equal(groupHistory([...prev,final]).groups[0].message.text,"done");
});

test("review and clarification stay in activity history", () => {
  const { step } = require("./activity.cjs");
  const review = step({name:"plan_finalize", reviewDecision:"approved", output:{content:"done",raw:{rendererHint:"plan",markdown:"# Design"}}});
  assert.equal(review.preview, require("./locale.cjs").msg("planApproved"));
  assert.equal(review.detail, "# Design");
  assert.equal(step({name:"clarification",output:{answer:"yes"}}).answer,"yes");
});
