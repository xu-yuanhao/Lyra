const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path");
test("文件管理：真实目录、创建、内容检索、收藏、文本版本冲突和标签权限", async (t) => {
  const dir = await fs.mkdtemp(
    path.join(require("node:os").tmpdir(), "lyra-manager-"),
  );
  const folder = path.join(dir, "fixture");
  await fs.mkdir(folder);
  const rt = await require("./runtime.cjs").connect(
    dir,
    () => {},
    require("./providers.cjs").providers(dir).host,
  );
  let active = true;
  const m = require("./file-manager.cjs")(
    async (name, args) => {
      if (name === "files.read_home") {
        const h = await rt.call(name, args);
        assert.ok(h.systemLocations.length);
        return { ...h, systemLocations: [{ specialId: "home", path: folder }] };
      }
      return rt.call(name, args);
    },
    dir,
    () => active,
    () => {},
  );
  t.after(async () => {
    m.pause();
    await rt.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  let v;
  const run = async (action, input, id) =>
    (v = await m.run({ action, version: v?.version, input, id }));
  await run("start");
  await assert.rejects(run("new-file", "../escape"));
  await run("new-folder", "child");
  await run("new-file", "hello.txt");
  assert.equal(v.rows.length, 2);
  await assert.rejects(run("new-file", "hello.txt"));
  const rowId=name=>v.rows.find(x=>x.name===name)?.id
  await run("rename","notes.txt",rowId("hello.txt"))
  await assert.rejects(run("rename","child",rowId("notes.txt")))
  await run("copy",null,rowId("notes.txt"))
  await run("open",null,rowId("child"))
  await run("paste")
  assert.ok(rowId("notes.txt"))
  await assert.rejects(run("paste"))
  await run("rename","hello.txt",rowId("notes.txt"))
  await run("cut",null,rowId("hello.txt"))
  await run("up")
  await run("paste")
  assert.ok(rowId("hello.txt"))
  await assert.rejects(fs.stat(path.join(folder,"child","hello.txt")))
  await fs.unlink(path.join(folder,"notes.txt"))
  await run("refresh")
  await run("favorite");
  assert.ok(v.favorite);
  await run("open", null, v.rows.find((x) => x.folder).id);
  await run("up");
  assert.ok(v.navigation.some((x) => x.group === "recent"));
  await run("open", null, v.rows.find((x) => !x.folder).id);
  assert.ok(v.file.editable);
  await run("save", "hello-lyra");
  await run("back");
  await run("search", "hello-lyra");
  assert.equal(v.rows.length, 1);
  await run("open", null, v.rows[0].id);
  await fs.writeFile(path.join(folder, "hello.txt"), "external");
  await assert.rejects(run("save", "lost"));
  assert.equal(
    await fs.readFile(path.join(folder, "hello.txt"), "utf8"),
    "external",
  );
  await run("back");
  assert.equal(v.query, "hello-lyra");
  await run("back");
  assert.equal(v.query, "");
  await assert.rejects(run("trash", null, "forged"));
  active = false;
  await assert.rejects(run("refresh"));
});

test("回收站变动后禁止清空，目录监听在离开时释放", async () => {
  const calls = [];
  let changed = false;
  const m = require("./file-manager.cjs")(
    async (name, args) => {
      calls.push(name);
      switch (name) {
        case "files.read_home":
          return {
            systemLocations: [
              { specialId: "home", path: __dirname },
              { specialId: "trash" },
            ],
            disks: [],
            devices: [],
            recentLocations: [],
            favorites: [],
          };
        case "files.read_directory":
          return { entries: [], location: { path: __dirname } };
        case "files.subscribe_directory":
          return { subscriptionId: "watch" };
        case "files.unsubscribe_directory":
          assert.equal(args.subscriptionId, "watch");
          return true;
        case "files.read_trash":
          return {
            entries: changed
              ? [{ id: "new", name: "new" }]
              : [{ id: "old", name: "old" }],
          };
        default:
          throw Error(name);
      }
    },
    __dirname,
    () => true,
    () => {},
  );
  const v = await m.run({ action: "start" });
  const trash = await m.run({
    action: "place",
    version: v.version,
    id: v.navigation.find((x) => x.title === "回收站").id,
  });
  assert.ok(calls.includes("files.unsubscribe_directory"));
  changed = true;
  await assert.rejects(
    m.run({ action: "empty", version: trash.version }),
    /已变化/,
  );
  assert.ok(!calls.includes("files.empty_trash"));
});
