"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs/promises"), os = require("node:os"), path = require("node:path");
const { connect } = require("./runtime.cjs");
const { createDotSessionDeleteHandler } = require("./dot-session-delete.cjs");

test("real lyrad: cancel, scoped confirmation, current/noncurrent delete, isolated persistent collections", async (t) => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "lyra-dot-session-delete-"));
  // Keep all project and daemon state under this one unique, isolated test root.
  let rt;
  t.after(async () => {
    rt?.close();
    // Runtime socket close kills only its own child; release Windows file handles.
    await fs.rm(home, { recursive: true, force: true, maxRetries: 30, retryDelay: 80 });
  });
  const dir = path.join(home, "project");
  await fs.mkdir(dir);
  const marker = path.join(dir, "KEEP.txt");
  await fs.writeFile(marker, "unchanged", { flag: "wx" });
  rt = await connect(home, () => {});
  const create = async (title) => (await rt.call("agent.session.create", { title, workingDir: dir })).id;
  const a = await create("dot-delete Alpha"), b = await create("dot-delete Beta"), c = await create("dot-keep Gamma");
  for (const sessionId of [a,b]) await rt.call("agent.session.save", { sessionId });
  await rt.call("agent.session.archive", { sessionId: b, archived: true });
  let current = a;
  const known = new Set([a,b,c]), busy = new Set(), changing = new Set();
  const ctx = {
    known: (id) => known.has(id), blocked: (id) => changing.has(id) || busy.has(id),
    acquire: (id) => !changing.has(id) && !!changing.add(id),
    release: (id) => changing.delete(id),
    forget: (id) => { known.delete(id); if (current === id) current = null; },
  };
  const handler = createDotSessionDeleteHandler({ call: (m,p) => rt.call(m,p) });
  const prepare = (sessionId) => handler({ action: "prepare", sessionId },ctx);
  const op = (action, sessionId, token, context=ctx) => handler({ action, sessionId, token },context);
  const list = async (query = "") => (await rt.call("agent.session.list", {limit:40,query})).sessions;
  const ready = async (sessionId) => { const r = await prepare(sessionId); assert.equal(r.kind,"ready"); return r.token; };
  const initial = await list("dot-delete");
  assert.ok(initial.some(r => r.id === a && r.saved)); assert.ok(initial.some(r => r.id === b && r.archived));
  const cancelled = await ready(a);
  assert.equal((await op("cancel",a,cancelled)).kind,"cancelled");
  assert.equal((await op("commit",a,cancelled)).reason,"stale");
  assert.equal(current,a); assert.equal((await list("dot-delete")).length,2);
  const blocked = await ready(a);
  busy.add(a); assert.equal((await op("commit",a,blocked)).reason,"busy"); busy.delete(a);
  assert.equal(current,a); assert.equal((await list("dot-delete")).length,2);
  const stale = await ready(a);
  await rt.call("agent.session.rename",{sessionId:a,title:"dot-delete Alpha changed"});
  assert.equal((await op("commit",a,stale)).reason,"stale");
  const tok = await ready(b);
  assert.equal((await op("commit",a,tok)).reason,"stale");
  assert.equal((await op("commit",b,tok,{...ctx})).reason,"stale");
  assert.equal((await op("commit",b,tok)).kind,"deleted"); assert.equal(current,a);
  assert.equal((await op("commit",b,tok)).reason,"stale");
  assert.equal((await op("commit",a,await ready(a))).kind,"deleted"); assert.equal(current,null);
  assert.equal((await list("dot-delete")).length,0);
  rt.close(); rt = undefined;
  rt = await connect(home, () => {});
  assert.equal((await list("dot-delete")).length,0);
  assert.ok((await list("dot-keep")).some(r=>r.id===c));
  assert.equal(await fs.readFile(marker,"utf8"),"unchanged");
});