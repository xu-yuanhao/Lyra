const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("./agent-terminals.cjs");

test("close tolerates only redundant Ctrl+C on a writable owned terminal", async () => {
  const closed = [];
  const service = create(null, () => [
    { sessionId: "x", type: "ui", readOnly: false },
    { sessionId: "y", type: "ui", readOnly: true },
  ], null, async (owner, id) => closed.push([owner, id]));
  const close = (data, sessionId = "x", appendNewline = false) => service.run({
    method: "terminal.write",
    payload: { runtimeCancellation: { sessionId: "owner", turnId: "t" },
      sessionId, data, close: true, appendNewline },
  });
  assert.equal((await close("exit")).status, "blocked");
  assert.equal((await close("\x03", "y")).status, "blocked");
  assert.equal((await close("", "x", true)).status, "blocked");
  assert.equal((await close("\x03")).running, false);
  assert.deepEqual(closed, [["owner", "x"]]);
});

test("private terminal exits carry the originating turn once", async () => {
  const events = [];
  const service = create(async (method, payload) => {
    if (method === "agent.session.readWindow") return { workingDir: process.cwd() };
    if (method === "terminal.sessions.read") return { running: true, output: "ready" };
    if (method === "agent.action.poke") events.push(payload);
  }, () => []);
  const result = await service.run({
    method: "terminal.write",
    payload: { runtimeCancellation: { sessionId: "owner", turnId: "original" },
      data: "test", target: "private", backgroundCommand: true },
  });
  const event = { kind: "exit", sessionId: result.target.sessionId, exitCode: 512 };
  assert.deepEqual(service.snapshot("other"), []);
  service.event({kind:"data", sessionId:event.sessionId, data:"hello"});
  assert.equal(service.snapshot("owner")[0].detail, "hello");
  service.event(event);
  service.event(event);
  assert.deepEqual(service.snapshot("owner"), []);
  assert.equal(events.length, 1);
  assert.equal(events[0].runtimeTurnId, "original");
  assert.equal(events[0].sessionId, "owner");
});

test("shell toolbar follows live processes across turns, not old parked history", async () => {
  const events = [];
  const service = require("./chat.cjs").chatService(async method =>
    method === "agent.session.list" ? { sessions: [{id:"s"}, {id:"b"}] } :
      {id:"s", messages:[], tools:[]}, {}, e => events.push(e));
  await service.history();
  await service.open("s");
  const tool = {id:"job", name:"shell", input:{command:"test"},status:"running"};
  const emit = (kind, tool) => service.event({kind, tool, sessionId:"s",turnId:"t"});
  emit("toolStarted", tool);
  assert.equal((await service.page("s")).terminals[0].command, "test");
  emit("toolFinished", {...tool,status:"completed",output:{raw:{stillRunning:true}}});
  emit("turnFinished");
  assert.equal((await service.open("b")).terminals.length, 0);
  assert.equal((await service.open("s")).terminals[0].status, "parked");
  emit("toolUpdated", {...tool,status:"completed",output:{raw:{stillRunning:false}}});
  assert.deepEqual(events.findLast(e=>e.terminals).terminals, []);
});

test("concurrent background submissions share a process only while live", async () => {
  let launches = 0;
  const service = create(async (method, payload) => {
    if (method === "agent.session.readWindow") return { workingDir: process.cwd() };
    if (method === "terminal.sessions.create") {
      launches++;
      assert.equal(payload.mode, "command");
    }
    if (method === "terminal.sessions.write") assert.fail("command sent twice");
    if (method === "terminal.sessions.read") return { running: true, output: "ready" };
  }, () => []);
  const run = () => service.run({method:"terminal.write", payload:{
    runtimeCancellation:{sessionId:"owner",turnId:"turn"}, target:"private",
    text:"test server", backgroundCommand:true, createNew:true, appendNewline:true,
  }});
  const [a,b] = await Promise.all([run(),run()]);
  assert.equal(launches,1);
  assert.equal(b.shared,true);
  assert.equal(a.target.sessionId,b.target.sessionId);
  service.event({kind:"exit",sessionId:a.target.sessionId,exitCode:0});
  assert.notEqual((await run()).target.sessionId,a.target.sessionId);
  assert.equal(launches,2);
});
