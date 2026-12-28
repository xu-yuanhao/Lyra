const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
app.setPath(
  "userData",
  process.env.LYRA_TEST_DRAFT_HOME || fs.mkdtempSync(path.join(app.getPath("temp"), "ly-thread-")),
);
app
  .whenReady()
  .then(async () => {
    const win = new BrowserWindow({
      show: false,
      width: 420,
      height: 540,
      webPreferences: {
        preload: path.resolve(__dirname, "index.preload.cjs"),
        offscreen: true,
        backgroundThrottling: false,
      },
    });
    const web = win.webContents;
    const read = (expr) => web.executeJavaScript(expr);
    const wheel = async (selector, deltaY = -100000) => {
      const pos = await read(
        "(v=>{const b=v.getBoundingClientRect();return {x:Math.round(b.left+15),y:Math.round(Math.max(b.top+4,Math.min(b.bottom-6,100)))}})(" +
          selector +
          ")",
      );
      web.debugger.attach("1.3");
      try {
        await web.debugger.sendCommand("Input.dispatchMouseEvent", {
          type: "mouseWheel",
          ...pos,
          deltaX: 0,
          deltaY,
        });
      } finally {
        web.debugger.detach();
      }
      await delay(450);
    };
    const emit = (data) => web.send("update", { sessionId: "s", ...data });
    const wait = async (expr) => {
      for (let i = 0; i < 80; i++) {
        if (await read(expr)) return;
        await delay(60);
      }
      throw Error(
        expr + " " + (await read("document.body.innerText.slice(-450)")),
      );
    };
    const tool = (id) => ({
      id,
      title: "Ran shell command",
      command: "echo " + id,
      detail: "out\n".repeat(80),
      status: "completed",
      paths: [],
    });
    const page = {
      id: "s",
      project: "",
      running: false,
      status: "completed",
      messages: [
        { id: "u", role: "user", text: "hello" },
        {
          id: "a",
          role: "assistant",
          reasoning: "first thought",
          text: "first thought message",
          steps: [tool("one"), tool("two")],
        },
        { id: "b", role: "assistant", text: "final answer" },
      ],
      progress: {
        todos: [{ title: "Task A", status: "completed" }],
        plan: { title: "Plan", body: "plan body" },
        agents: [{ id: "agent", title: "worker", status: "completed" }],
      },
    };
    let gates = [];
    const replies = [];
    for (const [key, value] of Object.entries({
      history: { rows: [] },
      projects: [],
      notifications: { revision: 0, rows: [], unread: 0 },
      model: null,
      policy: "approval",
      page,
      agentDetail: { messages: [{ id: "aa", text: "child output" }] },
    }))
      ipcMain.handle(key, () => value);
    ipcMain.handle("open", (_, id) => id === "s" ? page : {...page, id, project: "Other"});
    const images = [];
    ipcMain.handle("pasteImage", (_, bytes) => {
      assert.equal(Buffer.from(bytes).readUInt32BE(0), 0x89504e47);
      images.push(bytes);
      return [{id:"i"+images.length,name:"shot"+images.length+".png"}];
    });
    ipcMain.handle("releaseFiles", () => {});
    ipcMain.handle("gates", () => gates);
    ipcMain.handle("respond", (_, id, token, answer) => {
      replies.push(answer);
      gates.shift();
    });
    await win.loadFile(path.resolve(__dirname, "dist/index.html"));
    await wait("!!document.querySelector('textarea')");
    emit({ openSession: "s" });
    const has = (text) =>
      "document.body.innerText.includes(" + JSON.stringify(text) + ")";
    const btn = (text) =>
      "[...document.querySelectorAll('button')].find(t=>t.innerText.includes(" +
      JSON.stringify(text) +
      ")||t.getAttribute('aria-label')===" +
      JSON.stringify(text) +
      ")";
    const click = async (text) => {
      await wait("!!" + btn(text));
      await read(btn(text) + ".click()");
      await delay(310);
    };
    await wait(has("final answer"));
    if (process.env.LYRA_TEST_DRAFT_HOME) {
      const field = "document.querySelector('form textarea')";
      if (process.argv.includes("--restore-test")) {
        await wait(field+".value==='重启恢复'");
        assert.equal(await read("window.chat.readDraft('temporary:test')"), "");
        console.log("PASS fresh process restored draft and excluded temporary draft");
      } else {
        await read(field+".focus()");
        web.insertText("重启恢复");
        await wait(field+".value==='重启恢复'");
        await read("window.chat.saveDraft('temporary:test','transient')");
        await web.session.flushStorageData();
      }
      app.quit();
      return;
    }
    assert.equal(await read(has("first thought")), false);
    await click("工作过程");
    await wait(has("first thought message"));
    await click("运行命令");
    if (process.env.LYRA_THREAD_CAPTURE)
      fs.writeFileSync(
        path.join(process.env.TEMP, "turn-73.png"),
        (await web.capturePage()).toPNG(),
      );
    await click("echo one");
    await click("echo two");
    await wait("document.querySelectorAll('[data-tool-detail]').length===1");
    assert.ok(
      await read(
        "document.querySelector('[data-tool-detail]').getBoundingClientRect().height>10",
      ),
    );
    assert.equal(
      await read(
        "[...document.querySelectorAll('[data-slot=trace-collapsible-trigger]')].filter(t=>t.textContent.includes('echo') && t.getAttribute('aria-expanded')==='true').length",
      ),
      1,
    );
    await wait("!!document.querySelector('[data-tool-detail] span[style*=shiki]')");
    await click("first thought");
    assert.equal(
      await read(
        "[...document.querySelectorAll('[data-slot=trace-collapsible-trigger]')].filter(t=>t.textContent.includes('echo')&&t.getAttribute('aria-expanded')==='true').length",
      ),
      0,
    );
    emit({ terminals: [{ ...tool("job"), status: "parked", detail: "\u001b[32mgreen\u001b[0m" }] });
    await wait(btn("终端会话列表"));
    await click("终端会话列表");
    await click("echo job");
    await wait(has("green"));
    await wait("!!document.querySelector('[role=region] [data-tool-detail] span[style*=shiki]')");
    emit({ terminals: [] });
    await wait("!(" + btn("终端会话列表") + ")");
    await click("任务");
    await wait(has("Task A"));
    await click("计划");
    await wait(has("plan body"));
    assert.equal(await read(has("Task A")), false);
    await click("子 Agent");
    await click("worker");
    await wait(has("child output"));
    await read(
      "(()=>{const t=document.querySelector('form textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,'my draft');t.dispatchEvent(new Event('input',{bubbles:true}))})()",
    );
    gates = ["permission", "plan_review", "clarification"].map((kind, i) => ({
      kind,
      token: String(i),
      id: String(i),
      title: "request" + i,
      body: "body " + i,
      options: [{ label: "Option A" }],
    }));
    emit({ gatesChanged: true });
    await wait(has("request0"));
    assert.equal(
      await read(
        "document.querySelector('form textarea').getClientRects().length",
      ),
      0,
    );
    assert.ok(await read("document.documentElement.scrollWidth<=innerWidth"));
    if (process.env.LYRA_THREAD_CAPTURE)
      fs.writeFileSync(
        path.join(process.env.TEMP, "gate-73.png"),
        (await web.capturePage()).toPNG(),
      );
    await click("允许本次");
    await click("批准计划");
    await click("Option A");
    assert.deepEqual(replies, [true, "approve", 0]);
    await wait(
      "document.querySelector('form textarea').getClientRects().length>0",
    );
    assert.equal(
      await read("document.querySelector('form textarea').value"),
      "my draft",
    );
    const input = "document.querySelector('form textarea')";
    await read(input + ".focus()");
    const gap = await read(input + ".closest('form').getBoundingClientRect().top - document.querySelector('[data-slot=button-group]').getBoundingClientRect().bottom");
    assert.ok(gap >= 10, "focused toolbar gap "+gap);
    emit({openSession:"second"});
    await wait(has("Other"));
    await wait(input + ".value===''");
    await read(input + ".focus()");
    web.insertText("second draft");
    await wait(input + ".value==='second draft'");
    emit({openSession:"s"});
    await wait(input + ".value==='my draft'");
    await win.loadFile(path.resolve(__dirname, "dist/index.html"));
    await wait("!!document.querySelector('form textarea')");
    emit({openSession:"s"});
    await wait(input + ".value==='my draft'");
    for (const type of ["paste", "drop"]) {
      await read("("+ (async function simulate(type) {
        const canvas=document.createElement("canvas");
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,type==="paste"?"image/png":"image/jpeg"));
        const dt=new DataTransfer();
        dt.items.add(new File([blob],"shot",{type:blob.type}));
        const event=type==="paste"?new ClipboardEvent("paste",{clipboardData:dt,bubbles:true,cancelable:true}):new DragEvent("drop",{dataTransfer:dt,bubbles:true,cancelable:true});
        document.querySelector(type==="drop"?"form:has([data-composer])":"form textarea").dispatchEvent(event);
      }).toString()+")("+JSON.stringify(type)+")");
      await wait(has(type==="paste"?"shot1.png":"shot2.png"));
    }
    assert.equal(images.length,2);
    emit({ running: true, turnId: "t" });
    emit({ message: { id: "uu", role: "user", text: "next" } });
    emit({ messageId: "live", reasoningDelta: "long reasoning\n".repeat(200) });
    await click("long reasoning");
    const view =
      "[...document.querySelectorAll('[data-tool-detail] [data-slot=scroll-area-viewport]')].at(-1)";
    await wait(view + "?.scrollTop>0");
    await read(view + ".scrollIntoView({block:'center'})");
    await delay(220);
    await wheel(view);
    await wait(view + ".scrollTop===0");
    emit({ messageId: "live", reasoningDelta: "more\n".repeat(80) });
    await delay(250);
    assert.equal(await read(view + ".scrollTop"), 0);
    if (await read("!!"+btn("回到底部"))) await click("回到底部");
    const vp =
      "document.querySelector('[data-slot=message-scroller-viewport]')";
    const bottom =
      "(v=>v.scrollHeight>v.clientHeight && v.scrollHeight-v.scrollTop-v.clientHeight<3)(" +
      vp +
      ")";
    emit({ messageId: "live", delta: "stream\n\n".repeat(100) });
    await wait(bottom);
    assert.ok(await read("("+vp+").getBoundingClientRect().bottom > document.querySelector('[data-slot=button-group]').getBoundingClientRect().bottom"));
    await wait("!(" + btn("回到底部") + ")");
    assert.match(await read("getComputedStyle("+vp+").maskImage"), /linear-gradient/);
    await wheel(vp);
    await wait(vp + ".scrollTop===0");
    await read(vp + ".scrollTop=150");
    await delay(240);
    const fade = await read("getComputedStyle("+vp+").maskImage");
    assert.match(fade, /12px/);
    assert.match(fade, /16px/);
    await wheel(vp);
    await wait(vp + ".scrollTop===0");
    emit({ messageId: "live", delta: "another\n\n".repeat(20) });
    await delay(350);
    assert.equal(await read(vp + ".scrollTop"), 0);
    await wheel(vp, 100000);
    await wait(bottom);
    await wait("!(" + btn("回到底部") + ")");
    emit({ messageId: "live", delta: "new output\\n\\n".repeat(40) });
    await delay(300);
    await wait(bottom);
    await wheel(vp);
    await wait(btn("回到底部"));
    await click("回到底部");
    await wait(bottom);
    page.messages.push(
      { id: "uu", role: "user", text: "next" },
      { id: "live", role: "assistant", text: "finished now", reasoning: "long reasoning" },
    );
    emit({ running: false, turnId: "t", status: "completed" });
    await wait(has("finished now"));
    await wait("!" + has("long reasoning"));
    console.log("PASS thread, previews, toolbar, gates, draft, scroll");
    app.exit(0);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
