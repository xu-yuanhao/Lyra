const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  os = require("node:os");
const { execFileSync } = require("node:child_process");
test("second batch isolated runtime", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "lyra-work-tools-"));
  const home = path.join(dir, "home"),
    root = path.join(dir, "project");
  await fs.mkdir(home);
  await fs.mkdir(root);
  const rt = await require("./runtime.cjs").connect(
    home,
    () => {},
    () => {},
  );
  t.after(async () => {
    rt.close();
    await fs
      .rm(dir, { recursive: true, force: true, maxRetries: 4 })
      .catch(() => {});
  });
  const call = rt.call;
  await t.test("edit and stale revision", async () => {
    const file = path.join(root, "one.txt");
    await fs.writeFile(file, "a\r\nb");
    const bridge = require("./project-files.cjs")(call, root),
      args = { path: "one.txt" };
    await bridge("list-files", { path: "" });
    await bridge("preview-file", args);
    assert.equal(
      await bridge("save-file", {
        ...args,
        original: "a\r\nb",
        content: "a\nc",
      }),
      "a\r\nc",
    );
    await fs.writeFile(file, "external");
    await assert.rejects(
      bridge("save-file", { ...args, original: "a\r\nc", content: "lost" }),
    );
    assert.equal(await fs.readFile(file, "utf8"), "external");
  });
  await t.test("parallel file revisions and project search",async()=>{
    const folder=await fs.mkdtemp(path.join(dir,"open-"))
    const files=require("./project-files.cjs")(call,folder)
    await fs.mkdir(path.join(folder,"nested"))
    await fs.writeFile(path.join(folder,"a.txt"),"one")
    await fs.writeFile(path.join(folder,"nested","b.md"),"line1\nneedle")
    await files("list-files",{path:""})
    const matches=await files("search-files",{query:"needle"})
    assert.equal(matches.hits[0].line,2)
    assert.equal(matches.hits[0].path,"nested/b.md")
    const a=await files("preview-file",{path:"a.txt"})
    const b=await files("preview-file",{path:"nested/b.md"})
    assert.equal(await files("save-file",{path:"a.txt",original:a,content:"new"}),"new")
    assert.equal(await files("save-file",{path:"nested/b.md",original:b,content:"two"}),"two")
    await files("release-file",{path:"a.txt"})
    await assert.rejects(files("save-file",{path:"a.txt",original:"new",content:"lost"}))
  })
  await t.test("Git", async () => {
    const git = (...a) =>
      execFileSync("git", a, { cwd: root, windowsHide: true });
    git("init", "-q");
    git("add", "one.txt");
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.org",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "-qm",
      "fixture",
    );
    const file = path.join(root, "one.txt");
    await fs.writeFile(file, "modified");
    const run = require("./work-tools.cjs").git(call, root);
    const act = (op) => run({ op, path: "one.txt", scope: "unstaged" });
    assert.match(await act("diff"), /modified/);
    const [commit]=await run({op:"history"})
    assert.match(await run({op:"show",hash:commit.hash}),/fixture/)
    await assert.rejects(run({op:"show",hash:"--all"}))
    await act("stage");
    assert.equal((await act("list")).rows[0].staged, true);
    await assert.rejects(act("discard"));
    await act("unstage");
    await act("discard");
    assert.equal(await fs.readFile(file, "utf8"), "external");
  });
  await t.test("download settings and local HTTP", async () => {
    const server = require("node:http").createServer((req, res) => {
      res.writeHead(200, { "content-length": 4 });
      res.end("test");
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.close());
    const run = (name, args = {}) =>
      call("download." + name, {
        storageRoot: path.join(home, "downloads"),
        ...args,
      });
    await run("settings.update", {
      defaultDirectory: root,
      maxConcurrentDownloads: 2,
    });
    assert.equal((await run("settings.read")).maxConcurrentDownloads, 2);
    await run("enqueue", {
      urls: ["http://127.0.0.1:" + server.address().port + "/sample.txt"],
      source: "manual",
    });
    for (let i = 0; i < 40; i++) {
      const [x] = (await run("list")).tasks;
      if (x?.state === "failed") throw Error(x.errorMessage);
      if (x?.state === "completed") {
        assert.equal(await fs.readFile(x.savePath, "utf8"), "test");
        return;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.fail("timeout");
  });
});
