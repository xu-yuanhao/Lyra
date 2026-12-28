const testComputer = process.argv.includes("--test-computer") || process.env.LYRA_TEST_COMPUTER === "1";
const assert = require("node:assert/strict"),
  http = require("node:http"),
  delay = require("node:timers/promises").setTimeout;
const mod = require("./workspace-agent.cjs"),
  real = mod.bridge;
let host;
mod.bridge = (...args) => (host = real(...args));
const entry = require.resolve("./window-test.cjs");
require.cache[entry] = {
  exports: async ({ app, call, home, getSettings, chat }) => {
    const run = (method, payload = {}) => host({ method, payload });
    let round = 0,
      initialContext = false,
      first,
      second,
      url;
    const feedback = [];
    const server = http.createServer(async (req, res) => {
      if (req.url === "/advanced") {
        res.setHeader("content-type", "text/html");
        return res.end(
          `<button><svg width="20" height="20"><title>Vector</title><circle cx="10" cy="10" r="8"/></svg></button><span id="a11y">Options</span><div role="switch" aria-labelledby="a11y" onclick="this.textContent=123">x</div><select aria-label="Color"><option>Red</option><option>Blue</option></select><button onclick="if(confirm('Continue?')) this.textContent='Accepted'">Ask</button>`,
        );
      }
      if (req.url === "/deep") {
        res.setHeader("content-type", "text/html");
        return res.end(`<title>Gestures</title>
        <iframe src="${url.replace("127.0.0.1", "localhost")}/child"></iframe><br>
        <input type=file onchange="fetch('/upload',{method:'POST',body:this.files[0]}).then(r=>r.text()).then(t=>document.querySelector('output').textContent=t)"><br>
        <button onpointerdown="window.held=true">Grab</button><button onpointerup="if(window.held)this.textContent=123">Drop</button><button onclick="this.textContent=456">Visual</button>
        <output></output><br>
        <button draggable=true ondragstart="event.dataTransfer.setData('text/plain','dropped')">Source</button>
        <button ondragover="event.preventDefault()" ondrop="event.preventDefault();this.textContent=event.dataTransfer.getData('text/plain')">Destination</button>`);
      }
      if (req.url === "/upload") {
        let bytes = "";
        for await (const b of req) bytes += b;
        return res.end(bytes === "test" ? "received-upload" : "wrong-content");
      }
      if (req.url === "/child")
        return res.end(
          "<!doctype html><input placeholder=Embedded><button onclick='this.textContent=document.querySelector(&quot;input&quot;).value'>Child</button>",
        );
      if (req.url === "/broken-app") {
        res.end(
          "<body>Application error: a client-side exception has occurred</body>",
        );
        return;
      }
      if (req.url === "/redirect") {
        res.writeHead(302, { Location: "/redirected" });
        res.end();
        return;
      }
      if (req.url === "/replace") {
        res.end("<script>location.replace('/redirected')</script>");
        return;
      }
      if (req.url === "/three") {
        res.setHeader("Content-Type","text/html");
        return res.end('<title>WorkspaceProbe</title><span id="sem">LyraSwitch</span><div role="switch" aria-labelledby="sem">option</div>');
      }
      if (req.method === "GET") {
        res.setHeader("Content-Type", "text/html");
        return res.end(
          "<title>WorkspaceProbe</title>ok<input placeholder='Probe'><button onclick='document.querySelector(&quot;output&quot;).textContent=document.querySelector(&quot;input&quot;).value'>Check</button><output></output>",
        );
      }
      let body = "";
      for await (const part of req) body += part;
      const prompt = JSON.parse(body);
      if (!prompt.stream) {
        res.setHeader("Content-Type", "application/json");
        return res.end(
          JSON.stringify({
            choices: [
              {
                message: { role: "assistant", content: "OK" },
                finish_reason: "stop",
              },
            ],
          }),
        );
      }
      const tool = prompt.messages.filter((m) => m.role === "tool").at(-1);
      round++;
      if(process.env.LYRA_MEASURE_TOOLS){
        const now=performance.now()
        const schema=JSON.stringify(prompt.tools)
        console.log("tool-stats", JSON.stringify({round, count:prompt.tools.length,chars:schema.length,bytes:Buffer.byteLength(schema),body:Buffer.byteLength(body),elapsed:now-globalThis.fixtureStart}))
        await require("node:fs/promises").writeFile(require("node:path").join(".test-output",process.env.LYRA_MEASURE_TOOLS==="before"?"before-"+round+".json":"after-"+round+".json"),schema)
      }
      if (round === 1) {
        initialContext =
          JSON.stringify(prompt.messages).includes("WorkspaceProbe") &&
          [
            "browser_map",
            "browser_read",
            "terminal_list",
            "terminal_read",
            "write_stdin",
          ].every((name) =>
            prompt.tools.some((t) => t.function?.name === name),
          ) &&
          !prompt.tools.some((t) =>
            ["browser_elevate", "computer_act"].includes(t.function?.name),
          );
      }
      if (tool) feedback.push(tool.content);
      const capture = tool?.content?.match(/captureId=([a-f0-9-]+)/)?.[1];
      const [name, args] =
        [
          [
            "ToolSearch",
            {
              query:
                "select:workbench_list_tabs,workbench_read_tab,workbench_read_workspace,workbench_activate_tab,workbench_close_tab",
            },
          ],
          ["workbench_list_tabs", {}],
          ["workbench_read_tab", { tabId: null }],
          ["workbench_read_workspace", {}],
          ["workbench_activate_tab", { tabId: first.tabId }],
          ["workbench_close_tab", { tabId: second.tabId }],
          [
            "browser_navigate",
            {
              url: url + "/three",
              tabId: null,
              timeoutMs: 30000,
              effect: "navigate",
              newTab: true,
              targetMode: "live",
            },
          ],
          [
            "ToolSearch",
            {
              query:
                "select:browser_see,browser_vact,browser_upload,browser_drag",
            },
          ],
          ["browser_see", { targetMode: "live", tabId: null }],
          [
            "browser_vact",
            {
              targetMode: "live",
              captureId: capture,
              point: { x: 20, y: 25 },
              interaction: "hover",
              effect: "observe",
            },
          ],
          [
            "write_stdin",
            {
              chars: "echo terminal-probe",
              target: "private",
              appendNewline: true,
              createNew: true,
            },
          ],
          ["terminal_list", {}],
          [
            "terminal_read",
            {
              sessionId: tool?.content?.match(
                /[a-f0-9]{8}-[a-f0-9-]{27}/i,
              )?.[0],
              waitMs: 1500,
            },
          ],
          ...(!testComputer?[["browser_map",{targetMode:"live",tabId:null}]]:[]),
          ...(testComputer ? [
            ["ToolSearch",{query:"select:computer_list_apps,computer_observe,computer_focus,computer_map,computer_find,computer_act,computer_diff,computer_explain,computer_see",max_results:10}],
            ["computer_explain",{}],
          ]:[]),
        ][round - 1] ?? [];
      if(testComputer&&round===15)assert.equal(prompt.tools.filter(t=>t.function.name.startsWith("computer_")).length,9);
      if (round === 9)
        assert.ok(
          [
            "browser_upload",
            "browser_drag",
            "browser_see",
            "browser_vact",
          ].every((n) => prompt.tools.some((t) => t.function?.name === n)),
        );

      const delta = { role: "assistant", content: name ? "checking" : "done" };
      if (name)
        delta.tool_calls = [
          {
            index: 0,
            id: "host" + round,
            type: "function",
            function: { name, arguments: JSON.stringify(args) },
          },
        ];
      res.setHeader("Content-Type", "text/event-stream");
      for (const [d, finish_reason] of [
        [delta, null],
        [{}, name ? "tool_calls" : "stop"],
      ])
        res.write(
          "data: " +
            JSON.stringify({
              id: "local",
              object: "chat.completion.chunk",
              model: "isolated-test",
              choices: [{ index: 0, delta: d, finish_reason }],
            }) +
            "\n\n",
        );
      res.end("data: [DONE]\n\n");
    });
    try {
      await new Promise((r) => server.listen(0, "127.0.0.1", r));
      url = "http://127.0.0.1:" + server.address().port;
      assert.equal((await run("workbench.listTabs")).tabs.length, 0);
      const status=await chat.webContents.executeJavaScript('window.chat.adminSession("status")');
      assert.equal(status.active,false);
      assert.equal(status.native,process.platform==="win32");
      assert.equal((await chat.webContents.executeJavaScript('window.chat.adminSession("clear")')).active,false);
      console.log("Admin status and revocation passed");
      let oldId;
      if (!process.env.LYRA_DEEP_ONLY) {
        first = await run("lyraLumen.navigate", {
          url: url + "/one?token=private",
          tabId: "null",
          newTab: true,
        });
        assert.equal(first.status, "completed");
        if(process.env.LYRA_TEST_BUILDER){
          getSettings().showInactive();
          const work=getSettings().webContents;
          await delay(800);
          const a=getSettings().contentView.children[0].webContents;

          const builder=require("./builder.cjs");
          const tabs=new Map([["a",{view:{webContents:a},kind:"browser"}]]);
          const exec=code=>work.executeJavaScript(code);
          await a.executeJavaScript("document.body.innerHTML='<button>Test</button><p data-source-file=src/Test.tsx>Preview</p>';document.body.style.background='red';for(const k of ['mousemove','mousedown','mouseup','click'])addEventListener(k,e=>{document.body.dataset[k]=e.target.tagName; if(k==='click') document.body.dataset.ok='yes'},true);void 0");
          await delay(400);
          builder.bind(a,"main");
          const write=(sessionId,parentSessionId,status)=>builder.lifecycle(tabs,{kind:"toolFinished",sessionId,tool:{parentSessionId,status,toolPath:"/tools/filesystem/edit_file",input:{path:"src/Test.tsx"}}});
          for(const sessionId of ["a","b"])builder.lifecycle(tabs,{kind:"toolStarted",sessionId,tool:{parentSessionId:"main"}});
          write("other","unrelated","completed");
          write("b","main","failed");
          await delay(520);
          assert.equal(await a.executeJavaScript("document.querySelectorAll('canvas').length"),0);
          write("b","main","completed");
          await require("./browser-actions.cjs").gesture(a,first.tabId,{interaction:"click",runtimeCancellation:{sessionId:"a"}},[{x:20,y:15}],()=>{});
          await delay(850);
          assert.equal(await a.executeJavaScript("document.body.dataset.ok"),"yes");
          assert.equal(await a.executeJavaScript("document.querySelectorAll('canvas').length"),1);
          const colors=await a.executeJavaScript("(()=>{const c=document.querySelector('canvas');const d=new Uint32Array(c.getContext('2d').getImageData(0,0,c.width,c.height).data.buffer);return [d.includes(0xffff4797),d.includes(0xffbd24ff)]})()");
          assert.deepEqual(colors,[true,true]);
          assert.equal((await run("lyraLumen.navigate",{url:url+"/advanced",newTab:true})).status,"completed");
          await delay(500);
          const b=getSettings().contentView.children[0].webContents;
          await b.executeJavaScript("document.body.style.background='blue';void 0");
          const toggle=`document.querySelector('button[aria-label="Live build canvas"],button[aria-label="实时搭建画布"]')`;
          let captures=0;
          const snapshot=builder.snapshot;
          builder.snapshot=(...args)=>{captures++;return snapshot(...args)};
          await exec(toggle+".click()");
          await delay(2200);
          const pixels="(()=>{const c=document.querySelector('canvas');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let r=0,b=0;for(let i=0;i<d.length;i+=4){if(d[i]>200&&d[i+2]<50)r++;if(d[i+2]>200&&d[i]<50)b++}return [r,b]})()";
          const counts=await exec(pixels);
          console.log("Preview pixels",counts);
          assert.ok(counts.every(n=>n>200));
          await exec("document.querySelector('canvas').dispatchEvent(new WheelEvent('wheel',{deltaY:300}))");
          await delay(350);
          assert.ok((await exec(pixels))[0]<counts[0]);
          await exec(toggle+".click()");
          await delay(400);
          assert.equal(await exec("!!document.querySelector('canvas')"),false);
          assert.equal(await a.executeJavaScript("document.querySelectorAll('canvas').length"),0);
          const total=captures;
          await delay(500);
          assert.equal(captures,total);
          assert.ok(getSettings().contentView.children.some(v=>v.webContents===b&&v.getVisible()));
          await exec(toggle+".click()");
          await delay(850);
          await exec("(()=>{const c=document.querySelector('canvas'),r=c.getBoundingClientRect();c.dispatchEvent(new MouseEvent('dblclick',{clientX:r.left+r.width*.22,clientY:r.top+r.height/2}))})()");
          await delay(750);
          assert.ok(getSettings().contentView.children.some(v=>v.webContents===a&&v.getVisible()));
          assert.equal(await exec("!!document.querySelector('canvas')"),false);
          console.log("Builder passed");
          server.close();return app.quit();
        }
        if(process.env.LYRA_TEST_DROPS){
          const work=getSettings().webContents;
          const exec=code=>chat.webContents.executeJavaScript(code);
          const tokens=await work.executeJavaScript(`(async()=>{
            const state=await window.settings.command("state");
            const t=state.tabs.find(t=>t.id===state.active);
            const keys=Array.from({length:6},()=>crypto.randomUUID());
            await Promise.all(keys.map(k=>window.settings.startReference(k,"quote-page",t.id,t.url)));
            return keys;
          })()`);
          await exec("Promise.all("+JSON.stringify(tokens)+".map(k=>window.chat.dropReference(k)))");
          for(let i=0;i<80&&await exec("document.querySelectorAll('.cm-content [data-slot=attachment]').length!==6");i++)await delay(70);
          assert.equal(await exec("document.querySelectorAll('.cm-content [data-slot=attachment]').length"),6);
          await assert.rejects(exec("window.chat.dropReference("+JSON.stringify(tokens[0])+")"));
          console.log("Six concurrent workspace drops without settings passed");
          const key=await work.executeJavaScript(`(()=>{
            const source=document.querySelector('[data-sidebar=menu-item][draggable=true]');
            const dataTransfer=new DataTransfer();
            source.dispatchEvent(new DragEvent("dragstart",{bubbles:true,dataTransfer}));
            return dataTransfer.getData("application/x-lyra-reference");
          })()`);
          assert.ok(key);
          await exec(`(()=>{
            const target=document.querySelector(".cm-content"),r=target.getBoundingClientRect();
            const dataTransfer=new DataTransfer();
            dataTransfer.setData("application/x-lyra-reference",${JSON.stringify(key)});
            target.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer,clientX:r.left+2,clientY:r.top+3}));
          })()`);
          for(let i=0;i<80&&await exec("document.querySelectorAll('.cm-content [data-slot=attachment]').length!==7");i++)await delay(70);
          assert.equal(await exec("document.querySelectorAll('.cm-content [data-slot=attachment]').length"),7);
          console.log("Sidebar drag into populated composer passed");
          server.close();
          return app.quit();
        }
        assert.equal(
          (await run("workbench.closeTab", { tabId: null })).status,
          "blocked",
        );
        assert.equal(
          (await run("workbench.activateTab", { tabId: null })).status,
          "blocked",
        );
        assert.equal(
          (
            await run("lyraLumen.navigate", {
              url,
              newTab: true,
              tabId: first.tabId,
            })
          ).status,
          "blocked",
        );
        assert.equal(
          (await run("lyraLumen.navigate", { url, newTab: false, tabId: "null" }))
            .status,
          "blocked",
        );
        assert.equal(
          (await run("workbench.readTab", { tabId: null })).tabId,
          first.tabId,
        );
        assert.equal(
          (
            await run("lyraLumen.navigate", {
              url: url + "/one",
              newTab: false,
              tabId: null,
            })
          ).tabId,
          first.tabId,
        );
        getSettings().show();
        getSettings().focus();
        await delay(1400);
        const map = await run("lyraLumen.map", { tabId: "null", frameId: "null" });
        assert.equal(map.controls?.length, 2, JSON.stringify(map));
        const [field, submit] = map.controls;
        assert.equal(
          (
            await run("lyraLumen.act", {
              tabId: "",
              targetRef: submit.targetRef,
              interaction: "click",
            })
          ).status,
          "blocked",
        );
        assert.equal(
          (
            await run("lyraLumen.press", {
              targetRef: field.targetRef,
              key: "ArrowRight",
            })
          ).status,
          undefined,
        );
        assert.equal(
          (await run("lyraLumen.scroll", { direction: "up", amount: 100 }))
            .status,
          undefined,
        );
        assert.ok(map.mapAppendix.includes("targetRef=" + submit.targetRef));
        for (const [method, payload] of [
          ["type", { ...field, text: "lyra-probe" }],
          ["act", { ...submit, interaction: "click" }],
          ["wait", { until: "textContains", text: "lyra-probe" }],
        ]) {
          const result = await run("lyraLumen." + method, payload);
          const wc = getSettings().contentView.children.find((v) =>
            v.webContents?.getURL().startsWith(url),
          )?.webContents;
          if (method === "type")
            assert.equal(
              await wc.executeJavaScript(
                "document.querySelector('input').value",
              ),
              "lyra-probe",
            );
          if (result.status)
            console.log(
              await wc.executeJavaScript(
                "[document.hasFocus(),document.querySelector('input').value,document.body.innerText]",
              ),
            );
          assert.equal(result.status, undefined, JSON.stringify(result));
        }
        second = await run("lyraLumen.navigate", { url: url + "/two" });
        assert.equal(second.status, "completed");
        await delay(300);
        assert.equal(
          (await run("lyraLumen.act", { ...submit, interaction: "click" }))
            .status,
          "blocked",
        );
        const s = await run("agent.readTurnContext");
        assert.equal(s.workbench.tabs.length, 2);
        assert.ok(!JSON.stringify(s).includes("private"));
        assert.equal(s.workbench.activeTabId, second.tabId);
        await run("workbench.activateTab", { tabId: first.tabId });
        assert.equal((await run("workbench.readTab")).tabId, first.tabId);
        assert.equal(
          (await run("workbench.closeTab", { tabId: second.tabId })).closed,
          true,
        );
        assert.equal(
          (await run("workbench.closeTab", { tabId: second.tabId })).status,
          "blocked",
        );
        assert.equal(
          (await run("lyraLumen.navigate", { url: "file:///tmp" })).status,
          "blocked",
        );
        const before = await run("workbench.listTabs");
        const changed = await run("lyraLumen.navigate", {
          url: url + "/four",
          tabId: first.tabId,
          newTab: false,
        });
        assert.equal(changed.tabId, first.tabId);
        assert.equal(
          (await run("workbench.listTabs")).tabs.length,
          before.tabs.length,
        );
        assert.equal(
          (await run("lyraLumen.navigate", { url, targetMode: "isolated" }))
            .status,
          "blocked",
        );
        console.log("workspace lifecycle passed");
        second = await run("lyraLumen.navigate", { url: url + "/two" });
        await delay(400);
        await require("./providers.cjs")
          .providers(home)
          .save(
            call,
            {
              id: "local_openai_compatible",
              create: true,
              url: url + "/v1",
              model: "isolated-test",
              secret: "",
            },
            new AbortController().signal,
          );
        const session = await call("agent.session.create", {
          workingDir: home,
        });
        globalThis.fixtureStart=performance.now();
        await call("agent.turn.send", {
          sessionId: session.id,
          text: "List current workspace tabs",
        });
        for (let i = 0; i < 180 && round < (testComputer ? 16 : 15); i++) {
          await delay(150);
          const { gates } = await call("agent.userGate.list", {
            sessionId: session.id,
          });
          for (const g of gates)
            if (g.kind === "permission")
              await call("agent.userGate.resolve", {
                sessionId: session.id,
                kind: g.kind,
                gateId: g.id,
                allowed: true,
              });
        }
        assert.equal(round, testComputer ? 16 : 15);
        if(!testComputer){
          assert.match(feedback[13],/LyraSwitch/);
          console.log("Agent browser_map semantic label passed");
        }
        if(testComputer)assert.match(feedback[14],/platform|recommendation|semantic|accessibility/i);
        assert.match(feedback[10], /private terminal/i);
        assert.match(feedback[11], /private/i);
        assert.match(feedback[12], /cursor=/);
        feedback.splice(10);
        assert.ok(
          feedback.at(-2).includes("captureId"),
          feedback.at(-2).slice(0, 220),
        );
        assert.ok(
          feedback.at(-1).includes("Gesture dispatched"),
          feedback.at(-1).slice(0, 240),
        );
        assert.ok(
          initialContext,
          "active tab in initial prompt and no unsupported schemas",
        );
        for (const i of [1, 2, 3])
          assert.ok(
            feedback[i].includes("WorkspaceProbe") &&
              feedback[i].includes(second.tabId),
            feedback[i],
          );
        const after = await run("workbench.listTabs");
        assert.equal(after.tabs.length, 2);
        assert.equal(after.activeTab.url, url + "/three");
        assert.ok(!after.tabs.some((t) => t.tabId === second.tabId));
        assert.match(feedback[4], /activated/);
        assert.match(feedback[5], /closed/);
        assert.match(feedback[6], /three/);
        oldId = after.activeTabId;
        getSettings().close();
        for (let i = 0; i < 60 && getSettings(); i++) await delay(50);
        assert.equal(getSettings(), null);
      }
      if(oldId){
        const missing=await run("lyraLumen.navigate",{tabId:oldId,newTab:false,url:url+"/fresh"});
        assert.equal(missing.code,"workspace_tab_missing");
        assert.equal(missing.dispatched,false);
        assert.equal(getSettings(),null);
      }
      const fresh = await run("lyraLumen.navigate", { url: url + "/fresh",newTab:true });
      if(oldId){
        const missing=await run("lyraLumen.navigate",{tabId:oldId,url:url+"/old"});
        assert.equal(missing.dispatched,false);
        assert.ok(missing.content.includes(fresh.tabId));
        assert.equal((await run("workbench.readTab")).tabId,fresh.tabId);
        console.log("Expired tab to fresh navigation passed");
      }
      assert.equal(fresh.status, "completed");
      assert.equal((await run("lyraLumen.navigate",{url:url+"/three",newTab:false,tabId:""})).status,"blocked");
      const foreground = await run("lyraLumen.navigate",{ url:url+"/three",newTab:true,tabId:"" });
      const background = await run("lyraLumen.read",{ tabId:fresh.tabId });
      assert.equal(background.tabId,fresh.tabId, JSON.stringify(background));
      assert.ok(background.content.trim());
      assert.equal((await run("workbench.readTab")).tabId,foreground.tabId);
      assert.equal((await run("lyraLumen.press",{tabId:fresh.tabId,key:"Enter"})).status,"blocked");
      await run("workbench.closeTab",{tabId:foreground.tabId});
      await run("workbench.activateTab",{tabId:fresh.tabId});
      console.log("Named background read without focus theft passed");
      const failedPage = await run("lyraLumen.navigate", {url:"http://127.0.0.1:1/",newTab:true});
      assert.equal(failedPage.status,"failed");
      const diagnosis = await run("lyraLumen.read", {tabId:failedPage.tabId});
      assert.match(diagnosis.message,/Navigation failed:/);
      assert.equal(diagnosis.documentReady,false);
      await run("workbench.closeTab",{tabId:failedPage.tabId});
      await run("workbench.activateTab",{tabId:fresh.tabId});
      console.log("Failed document preserves navigation diagnosis");
      assert.equal(
        (await run("workbench.closeTab", { tabId: oldId })).status,
        "blocked",
      );
      assert.equal((await run("workbench.readTab")).tabId, fresh.tabId);
      if (!process.env.LYRA_DEEP_ONLY)
        console.log("agent round trip and stale tab checks passed");
      // The dedicated native suite ends after the model/host round trip.
      // Browser gestures remain in the default workspace suite.
      if (testComputer) {
        server.close();
        app.quit();
        return;
      }
      for (const path of ["/redirect", "/replace"]) {
        const dest = await run("lyraLumen.navigate", {
          url: url + path,
          tabId: fresh.tabId,
        });
        assert.equal(dest.status, "completed", JSON.stringify(dest));
        assert.equal(dest.url, url + "/redirected");
      }
      await run("lyraLumen.navigate", {
        url: url + "/deep",
        tabId: fresh.tabId,
      });
      getSettings().show();
      getSettings().focus();
      await delay(1400);
      const doIt = async (method, payload = {}) => {
        const r = await run("lyraLumen." + method, payload);
        assert.ok(r.status !== "blocked", method + " " + r.message);
        return r;
      };
      const deep = await doIt("map");
      const ref = (label) => {
        const x = deep.controls.find((c) => c.label === label);
        assert.ok(x, JSON.stringify(deep.controls));
        return x.targetRef;
      };
      const childId = deep.controls.find((c) => c.label === "Embedded").frameId;
      assert.ok(childId);
      assert.ok(
        !(await doIt("read", { frameId: childId })).content.includes(
          "Destination",
        ),
      );
      await doIt("type", { targetRef: ref("Embedded"), text: "inside" });
      await doIt("act", { targetRef: ref("Child"), interaction: "click" });
      await delay(200);
      assert.equal(
        await getSettings().contentView.children[0].webContents.mainFrame.frames[0].executeJavaScript(
          "document.querySelector('input').value",
        ),
        "inside",
      );
      await doIt("wait", { until: "textContains", text: "inside" });
      const childFrame=getSettings().contentView.children[0].webContents.mainFrame.frames[0];
      await childFrame.executeJavaScript("const h=document.body.appendChild(document.createElement('div'));h.attachShadow({mode:'closed'}).innerHTML='<button>ChildAX</button>';void 0");
      const childMap=await doIt("map",{frameId:childId,ax:true,query:"ChildAX"});
      assert.ok(childMap.controls.some(c=>c.label==="ChildAX"),JSON.stringify(childMap).slice(0,300));
      console.log("cross-origin frame passed");
      const file = require("path").join(home, "fixture.txt");
      await require("fs/promises").writeFile(file, "test");
      const uploadRef = deep.controls.find((c) => c.role === "file").targetRef;
      for (const files of [[file, file], ["relative.txt"], [home]]) {
        assert.equal(
          (
            await run("lyraLumen.upload", {
              targetRef: uploadRef,
              effect: "upload",
              files,
            })
          ).status,
          "blocked",
        );
      }
      await doIt("upload", {
        targetRef: uploadRef,
        effect: "upload",
        files: [file],
      });
      await doIt("wait", { until: "textContains", text: "received-upload" });
      console.log("upload passed");
      await doIt("drag", {
        targetRef: ref("Grab"),
        toTargetRef: ref("Drop"),
        effect: "editDraft",
      });
      await doIt("wait", { until: "textContains", text: "123" });
      await doIt("drag", {
        targetRef: ref("Source"),
        toTargetRef: ref("Destination"),
        effect: "editDraft",
      });
      await doIt("wait", { until: "textContains", text: "dropped" });
      console.log("drag passed");
      const targetPage = getSettings().contentView.children[0].webContents;
      const captureOriginal = targetPage.capturePage;
      try {
        targetPage.capturePage = async () => { throw Error("UnknownVizError"); };
        const fallbackImage = await doIt("see", {modelSupportsImageInput:true});
        assert.ok(fallbackImage.screenshot.data.length > 100);
      } finally {
        targetPage.capturePage = captureOriginal;
      }
      console.log("Viewport capture via CDP fallback passed");
      const image = await doIt("see", { modelSupportsImageInput: true });
      assert.ok(image.screenshot.data.length > 100);
      const { x, y } = deep.controls.find((c) => c.label === "Visual");
      const click = {
        point: { x, y },
        captureId: image.captureId,
        interaction: "click",
        effect: "editDraft",
      };
      await doIt("vact", click);
      await doIt("wait", { until: "textContains", text: "456" });
      assert.equal((await run("lyraLumen.vact", click)).status, "blocked");
      const plain = await doIt("see", { modelSupportsImageInput: false });
      assert.ok(!plain.screenshot && plain.content.includes("456"));
      assert.equal(
        (
          await run("lyraLumen.vact", {
            ...click,
            captureId: plain.captureId,
            point: { x: -1, y: 1 },
          })
        ).status,
        "blocked",
      );
      console.log("visual gesture and stale capture passed");
      const wc = getSettings().contentView.children[0].webContents;
      await wc.executeJavaScript("document.body.append('changed')");
      assert.equal(
        (await run("lyraLumen.vact", { ...click, captureId: plain.captureId }))
          .status,
        "blocked",
      );
      await doIt("navigate", { url: url + "/advanced", tabId: fresh.tabId });
      const browserCommand=async action=>getSettings().webContents.executeJavaScript(
        `(async()=>{const state=await window.settings.command("state");return window.settings.command("${action}",state.active,${JSON.stringify(wc.getURL())})})()`);
      await wc.executeJavaScript('document.body.insertAdjacentHTML("afterbegin","<input type=password>")');
      await wc.executeJavaScript(`document.body.insertAdjacentHTML("afterbegin",'<button id="sso" onclick="this.textContent=&quot;Provider selected&quot;">Continue with Google</button>')`);
      const mixed=await doIt("map",{query:"Sign in with Google"});
      assert.equal(mixed.needsUser,false);
      const option=mixed.controls.find(c=>c.label==="Continue with Google");
      assert.ok(option);
      await doIt("act",{targetRef:option.targetRef,interaction:"click"});
      for(let i=0;i<50&&!(await wc.executeJavaScript('document.getElementById("sso").textContent==="Provider selected"'));i++) await delay(50);
      assert.equal(await wc.executeJavaScript('document.getElementById("sso").textContent'),"Provider selected");
      await wc.executeJavaScript('document.getElementById("sso").remove()');
      const takeover=await run("lyraLumen.map");
      assert.match(takeover.message,/Manual sign-in/);
      await wc.executeJavaScript('document.querySelector("input[type=password]").remove()');
      await browserCommand("manual-end");
      console.log("Automatic login handoff passed");
      await wc.executeJavaScript(`const root=document.body.appendChild(document.createElement("div")).attachShadow({mode:"closed"});root.innerHTML='<button aria-label="DeepVerify">GO</button>';root.firstChild.onclick=()=>document.body.dataset.verified="true";void 0`);
      const ax=await doIt("map",{ax:true,query:"DeepVerify"});
      assert.equal(ax.controls.length,1,JSON.stringify(ax.controls));
      const deepRef=ax.controls[0].targetRef;
      assert.match((await doIt("map",{explainRef:deepRef})).content,/actions=.*press/);
      await doIt("act",{targetRef:deepRef,interaction:"focus"});
      await doIt("press",{targetRef:deepRef,key:"Enter"});
      await delay(150);
      assert.equal(await wc.executeJavaScript("document.body.dataset.verified"),"true");
      console.log("AX shadow map/query/explain/focus/press passed");
      const runIsolated = wc.executeJavaScriptInIsolatedWorld;
      let reads = 0;
      try {
        wc.executeJavaScriptInIsolatedWorld = async (...args) => {
          const r = await runIsolated.apply(wc,args);
          reads++;
          wc.emit("did-frame-navigate",{isMainFrame:false});
          return r;
        };
        const stable = await doIt("read");
        assert.equal(stable.partial,true);
        assert.ok(reads >= 2 && stable.content.trim());
        reads = 0;
        const freshMap = await doIt("map");
        assert.equal(freshMap.partial, true);
        assert.ok(reads >= 2 && freshMap.content.trim());
      } finally {
        wc.executeJavaScriptInIsolatedWorld = runIsolated;
      }
      console.log("Changing child frame recovered by fresh main document read");
      try {
        await wc.executeJavaScript('document.body.prepend("Accessible fallback marker");void 0');
        wc.executeJavaScriptInIsolatedWorld = async () => { throw Error("Script failed to execute"); };
        const fallback = await doIt("read", { frameId:"main" });
        assert.match(fallback.content,/Accessible fallback marker/);
        assert.equal(fallback.partial,true);
      } finally {
        wc.executeJavaScriptInIsolatedWorld = runIsolated;
      }
      console.log("AX fallback after isolated script failure passed");
      const previousRef=(await doIt("map")).controls.find(c=>c.label==="Ask").targetRef;
      await browserCommand("manual-start");
      assert.equal((await run("lyraLumen.reload",{})).status,"blocked");
      const resumed=doIt("read");
      await delay(250);
      await browserCommand("manual-end");
      await resumed;
      assert.equal((await run("lyraLumen.act",{targetRef:previousRef,interaction:"click"})).status,"blocked");
      const controls = (await doIt("map")).controls;
      console.log("Manual handoff + fresh observation passed");
      assert.ok(controls.some(c=>c.label==="Vector"),JSON.stringify(controls));
      assert.ok(controls.some(c=>c.role==="switch"&&c.label==="Options"));
      const targetRef = controls.find((c) => c.label === "Ask").targetRef;
      await doIt("act", {
        interaction: "select",
        targetRef: controls.find((c) => c.label === "Color").targetRef,
        optionLabel: "Blue",
      });
      assert.equal(
        await wc.executeJavaScript("document.querySelector('select').value"),
        "Blue",
      );
      const pending = await doIt("act", { targetRef, interaction: "click" });
      assert.equal(pending.status, "dialogPending");
      assert.equal(
        (await run("lyraLumen.dialog", { dialogId: "wrong", accept: true }))
          .status,
        "blocked",
      );
      await doIt("dialog", { dialogId: pending.dialog.id, accept: true });
      assert.match((await doIt("read")).content, /Accepted/);
      await doIt("reload");
      assert.equal(
        (await run("lyraLumen.act", { targetRef, interaction: "click" }))
          .status,
        "blocked",
      );
      const ask = (await doIt("map")).controls.find(
        (c) => c.label === "Ask",
      ).targetRef;
      await wc.executeJavaScript(
        "document.addEventListener('mousedown', e=>window.down=[e.button,performance.now()]);document.addEventListener('mouseup', ()=>window.heldMs=performance.now()-window.down[1]);void 0",
      );
      await doIt("act", {
        targetRef: ask,
        interaction: "click",
        button: "middle",
        holdMs: 140,
      });
      assert.equal(await wc.executeJavaScript("window.down[0]"), 1);
      assert.ok(await wc.executeJavaScript("window.heldMs>=110"));
      const again = await doIt("act", { targetRef: ask, interaction: "click" });
      await doIt("dialog", { dialogId: again.dialog.id, accept: false });
      assert.doesNotMatch((await doIt("read")).content, /Accepted/);
      assert.equal(
        (
          await run("lyraLumen.dialog", {
            dialogId: again.dialog.id,
            accept: true,
          })
        ).status,
        "blocked",
      );
      console.log("select, dialog and recovery passed");
      const electron=require("electron");
      const other=electron.session.fromPartition("isolated-"+Date.now());
      const origin=new URL(wc.getURL()).origin;
      await other.cookies.set({url:origin,name:"isolation",value:"keep"});
      await wc.executeJavaScript('localStorage.setItem("sample","clear")');
      const prompt=electron.dialog.showMessageBox;
      try {
        electron.dialog.showMessageBox=async()=>({response:0});
        await browserCommand("clear-site");
        assert.equal(await wc.executeJavaScript('localStorage.getItem("sample")'),"clear");
        electron.dialog.showMessageBox=async()=>({response:1});
        await browserCommand("clear-site");
        await delay(600);
        assert.equal(await wc.executeJavaScript('localStorage.getItem("sample")'),null);
        assert.equal((await other.cookies.get({url:origin,name:"isolation"})).length,1);
        console.log("Site clearing, cancellation and profile isolation passed");
      }finally{electron.dialog.showMessageBox=prompt}
      const broken = await run("lyraLumen.navigate", {
        url: url + "/broken-app",
        tabId: fresh.tabId,
      });
      assert.equal(broken.status, "failed");
      assert.match(broken.message, /Application error/);
      if (process.env.LYRA_TEST_SITE) {
        const result = await run("lyraLumen.navigate", {
          url: process.env.LYRA_TEST_SITE,
          newTab: true,
          tabId: null,
        });
        console.log("Site:", result.status, result.message);
        assert.equal(result.status, "completed");
        assert.equal(result.documentReady, true);
        const page = getSettings().contentView.children.find((v) =>
          v.webContents?.getURL().startsWith(result.url),
        )?.webContents;
        assert.ok(page);
        for (
          let i = 0;
          i < 100 &&
          !(await page.executeJavaScript("!!document.body?.innerText.trim()"));
          i++
        )
          await delay(100);
        assert.ok(
          await page.executeJavaScript("!!document.body?.innerText.trim()"),
        );
        await delay(1800);
        const pageCheck = await page.executeJavaScript(
          "({title:document.title,url:document.URL,body:document.body.innerText.trim().slice(0,140)})",
        );
        console.log("document verified", pageCheck);
        assert.match(pageCheck.url, /^https?:/);
        assert.ok(pageCheck.body);
        assert.doesNotMatch(pageCheck.body, /ERR_|^Application error:/i);
      }
      if (process.env.LYRA_TEST_GITHUB === "1") {
        getSettings().close();
        for (let i = 0; i < 60 && getSettings(); i++) await delay(50);
        assert.equal(getSettings(), null);
        const result = await run("lyraLumen.navigate", {
          effect: "navigate",
          newTab: true,
          tabId: null,
          targetMode: "live",
          timeoutMs: 30000,
          url: "https://github.com",
        });
        console.log("GitHub navigation", result.status, result.message);
        assert.equal(result.status, "completed");
        const page = getSettings()?.contentView.children.find((v) =>
          v.webContents?.getURL().startsWith("https://github.com/"),
        )?.webContents;
        assert.ok(page);
        for (let i = 0; i < 200 && page.isLoadingMainFrame(); i++)
          await delay(100);
        assert.match(page.getTitle(), /GitHub/i);
        assert.ok(
          await page.executeJavaScript("document.querySelector('main')!==null"),
        );
        assert.equal((await run("workbench.listTabs")).tabs.length, 1);
        console.log("GitHub verified", page.getURL(), page.getTitle());
      }
      server.close();
      app.quit();
    } catch (e) {
      console.error(e);
      getSettings()?.destroy();
      app.exit(1);
    }
  },
};
process.argv.push("--self-test");
require("./main.cjs");
