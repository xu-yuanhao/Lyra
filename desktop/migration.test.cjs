const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  os = require("node:os");
const { Worker } = require("node:worker_threads");
const { migration } = require("./migration.cjs");
test("selected Agent import installs only selected skill, initially disabled", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lyra-import-"));
  const config = path.join(dir, ".codex");
  for (const name of ["kiwi", "pear"]) {
    const dest = path.join(config, "skills", name);
    await fs.mkdir(dest, { recursive: true });
    await fs.writeFile(
      path.join(dest, "SKILL.md"),
      "---\nname: " + name + "\ndescription: fixture only\n---\nTest",
    );
  }
  await fs.writeFile(
    path.join(config, "config.toml"),
    '[mcp_servers.testfixture]\ncommand="node"\nargs=["demo.js"]\n',
  );
  const rt = await require("./runtime.cjs").connect(
    dir, () => {}, () => {}, { importFixture: true },
  );
  t.after(() => {
    rt.close();
    return fs
      .rm(dir, { recursive: true, force: true, maxRetries: 4 })
      .catch(() => {});
  });
  const signal = new AbortController().signal;
  const api = migration(rt.call, dir);
  const projectIds = [];
  for (const name of ["atlas", "boreal"]) {
    const workingDir = path.join(dir, name);
    const dest = path.join(workingDir, ".agents", "skills", name);
    await fs.mkdir(dest, { recursive: true });
    await fs.writeFile(
      path.join(dest, "SKILL.md"),
      "---\nname: " + name + "\ndescription: fixture only\n---\nTest",
    );
    projectIds.push(
      (await rt.call("agent.projects.register", { workingDir })).project.id,
    );
  }
  const { items, ticket } = await api(
    { action: "preview", source: "codex" },
    signal,
  );
  assert.equal(items.length, 3);
  assert.ok(items.every((i) => i.ready));
  const result = await api(
    {
      action: "commit",
      ticket,
      selected: [
        items.find((i) => i.kind === "skill").index,
        items.find((i) => i.kind === "mcp").index,
      ],
    },
    signal,
  );
  assert.deepEqual(result, { count: 2, failed: 0 });
  const next = await api({ action: "preview", source: "codex" }, signal);
  assert.equal(next.items.filter((i) => i.ready).length, 1);
  const scoped = await api(
    { action: "preview", source: "codex", projectId: projectIds[0] },
    signal,
  );
  assert.equal(scoped.items.length, 1);
  const importedId = scoped.items[0].name;
  assert.match(importedId, /^atlas-/);
  assert.equal(
    (
      await api(
        {
          action: "commit",
          ticket: scoped.ticket,
          selected: [scoped.items[0].index],
        },
        signal,
      )
    ).count,
    1,
  );
  await rt.call("agent.projects.setOverride", {
    projectId: projectIds[0],
    kind: "skill",
    itemId: importedId,
    enabled: true,
  });
  for (const projectId of projectIds) {
    const data = await rt.call("agent.projects.settings", { projectId });
    assert.equal(
      data.skills.find((x) => x.id === importedId).enabled,
      projectId === projectIds[0],
    );
  }
  const list = await require("./extras.cjs").extras(rt.call)(
    { action: "accounts" },
    signal,
  );
  assert.ok(list.some((a) => a.id === "chatgpt_codex"));
  assert.equal(
    await require("./extras.cjs").extras(rt.call)({ action: "source" }, signal),
    "https://clawhub.ai",
  );
  await assert.rejects(
    rt.call("agent.skills.updateStoreConfig", {
      indexUrl: "http://invalid.example",
    }),
  );
  const auth = await rt.call("agent.accounts.loginStart", {
    provider: "chatgpt_codex",
  });
  assert.ok(auth.authUrl.startsWith("https://auth.openai.com/"));
  await assert.rejects(
    rt.call("agent.accounts.loginComplete", {
      provider: "chatgpt_codex",
      flowId: auth.flowId,
      callbackInput: "?code=fixture",
    }),
    /state/,
  );
  const servers = await rt.call("agent.mcp.list", {});
  assert.ok(
    servers.servers.some(
      (x) => x.id === items.find((i) => i.kind === "mcp").name && !x.enabled,
    ),
  );
  const all = await rt.call("agent.skills.list", {});
  assert.ok(
    JSON.stringify(all).includes(
      items.filter((i) => i.kind === "skill")[0].name,
    ),
  );
  assert.ok(
    !JSON.stringify(all).includes(
      items.filter((i) => i.kind === "skill")[1].name,
    ),
  );
  assert.ok(
    !all.activeSkills?.includes(
      items.filter((i) => i.kind === "skill")[0].name,
    ),
  );
});
test("browser HTML, JSON, SQLite and protocol filtering", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lyra-bookmarks-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true, maxRetries: 4 }));
  const files = [
    "bookmarks.html",
    "bookmarks.json",
    "History",
    "places.sqlite",
    "History.db",
  ].map((n) => path.join(dir, n));
  await fs.writeFile(
    files[0],
    '<A HREF="https://example.org">Test</A><a href="file:///bad">Local</a>',
  );
  await fs.writeFile(
    files[1],
    JSON.stringify({
      roots: {
        bar: {
          children: [
            { type: "url", url: "https://example.org/json", name: "JSON" },
          ],
        },
      },
    }),
  );
  for (const [index, sql] of [
    "CREATE TABLE urls(url,title,last_visit_time); INSERT INTO urls VALUES ('https://example.net','Chromium',1)",
    "CREATE TABLE moz_places(url,title,last_visit_date,visit_count); INSERT INTO moz_places VALUES ('https://example.net/ff','Firefox',1,1)",
    "CREATE TABLE history_items(id,url); CREATE TABLE history_visits(history_item,title,visit_time);INSERT INTO history_items VALUES (1,'https://example.org/safari');INSERT INTO history_visits VALUES (1,'Safari',1)",
  ].entries()) {
    const db = new (require("node:sqlite").DatabaseSync)(files[index + 2]);
    db.exec(sql);
    db.close();
  }
  const rows = await new Promise((resolve, reject) =>
    new Worker(path.join(__dirname, "browser-import.cjs"), {
      workerData: files,
    })
      .once("message", resolve)
      .once("error", reject),
  );
  assert.deepEqual(
    rows.map((r) => r.title),
    ["Test", "JSON", "Chromium", "Firefox", "Safari"],
  );
});

test("subscription callback accepts only the pending login and keeps values behind references", async (t) => {
  const flow = {};
  let target;
  for (const port of [1457, 1456, 1455]) {
    const url = new URL("https://example.invalid/login");
    url.searchParams.set("state", "fixture");
    url.searchParams.set(
      "redirect_uri",
      "http://127.0.0.1:" + port + "/return",
    );
    if (await require("./extras.cjs").callback(url, flow)) {
      target = url.searchParams.get("redirect_uri");
      break;
    }
  }
  assert.ok(target);
  t.after(flow.close);
  assert.equal((await fetch(target + "?state=invalid&code=test")).status, 400);
  assert.equal(flow.callback, undefined);
  const ok = target + "?state=fixture&code=test";
  assert.equal((await fetch(ok)).status, 200);
  assert.equal(flow.callback, ok);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lyra-fixture-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const { host } = require("./providers.cjs").providers(dir, {
    isEncryptionAvailable: () => true,
    encryptString: (x) => Buffer.from(x),
    decryptString: (x) => x.toString(),
  });
  const result = await host({
    method: "sensitiveValues.storeForAgentUse",
    payload: {
      owner: "ai-provider",
      valueKind: "token",
      label: "Subscription token for fixture",
      value: "test-data",
    },
  });
  assert.equal(JSON.stringify(result).includes("test-data"), false);
  assert.deepEqual(
    await host({
      method: "sensitiveValues.resolveForAgentUse",
      payload: { reason: "provider-api-key", ref: result.ref },
    }),
    { value: "test-data" },
  );
});

test("browser visits persist, deduplicate and stay removed across reloads", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lyra-library-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  function reload() {
    delete require.cache[require.resolve("./migration.cjs")];
    return require("./migration.cjs").library(dir);
  }
  const l = reload();
  const row = { kind: "history", url: "https://example.org/", title: "first" };
  const last = { ...row, title: "last" };
  await Promise.all([l.visit(row), l.visit(last)]);
  const next = reload();
  assert.deepEqual(await next.read(), [last]);
  await next.update((rows) => rows.filter((r) => r.url !== row.url));
  assert.deepEqual(await reload().read(), []);
});

test("agent detail stays scoped to the open parent", async () => {
  const service = require("./chat.cjs").chatService(async (_, {sessionId}) => ({
    id: sessionId, messages: [], tools: [], model: "test-model",
    parentSessionId: sessionId === "child" ? "parent" : null,
  }), {}, () => {});
  service.authorizeReviewSession("parent");
  await service.open("parent");
  assert.equal((await service.agentDetail("parent", "child")).model, "test-model");
  await assert.rejects(service.agentDetail("parent", "other"));
  await service.open(null);
  await assert.rejects(service.agentDetail("parent", "child"));
});
