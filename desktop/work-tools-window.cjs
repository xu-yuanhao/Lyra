const fs = require("node:fs/promises"),
  path = require("node:path"),
  { setTimeout: delay } = require("node:timers/promises");
const mod = require("./workspace.cjs"),
  create = mod.workspace;
let workspace;
mod.workspace = (...args) => (workspace = create(...args));
// Simulated identity provider. Never open an external account in a self-test.
const authModule = require("./extras.cjs"), realExtras = authModule.extras;
let fixturePage, completed=false;
const authorizationURL="https://example.invalid/authorize?state=fixture&redirect_uri=http%3A%2F%2F127.0.0.1%3A1457%2Freturn";
authModule.extras=(call,config,emit,open)=>realExtras(async(method,payload)=>{
  if(method==="agent.accounts.loginStart") return {flowId:"fixture",authUrl:authorizationURL};
  if(method==="agent.accounts.loginComplete"){
    if(payload.callbackInput!=="http://127.0.0.1:1457/return?state=fixture&code=test") throw Error("callback mismatch");
    completed=true;
    return {};
  }
  return call(method,payload);
},config,emit,url=>{
  if(url!==authorizationURL) throw Error("unexpected auth page");
  return open(fixturePage);
});
const entry = require.resolve("./window-test.cjs");
require.cache[entry] = {
  loaded: true,
  exports: async ({ chat, getSettings, app, home, call }) => {
    try {
      const until = async (fn, label) => {
        for (let i = 0; i < 180; i++) {
          if (await fn()) return;
          await delay(120);
        }
        throw Error(label);
      };
      const read = (s) => getSettings().webContents.executeJavaScript(s);
      const click = async (label) =>
        until(
          () =>
            read(
              `(()=>{const e=[...document.querySelectorAll("button")].find(e=>e.offsetWidth&&!e.disabled&&(e.ariaLabel===${JSON.stringify(label)}||e.textContent.trim()===${JSON.stringify(label)}));e?.click();return !!e})()`,
            ),
          label,
        );
      const has = (label) =>
        until(
          () =>
            read(
              "document.body.textContent.includes(" +
                JSON.stringify(label) +
                ")",
            ),
          label,
        );
      const close = async () => {
        await read("document.querySelector('[role=dialog] button').click()");
        await until(
          () => read("!document.querySelector('[role=dialog]')"),
          "close",
        );
      };
      await until(
        () => chat.webContents.executeJavaScript("!!window.chat"),
        "chat",
      );
      await chat.webContents.executeJavaScript("window.chat.browser()");
      const assert = require("node:assert/strict");
      const chatRead = (expr) => chat.webContents.executeJavaScript(expr);
      assert.equal(await chatRead("window.chat.policy('approval')"), "approval");
      const dialog = require("electron").dialog,
        previous = dialog.showMessageBox;
      try {
        dialog.showMessageBox = async () => ({ response: 0 });
        assert.equal(
          await chatRead("window.chat.policy('full_auto')"),
          "approval",
        );
        dialog.showMessageBox = async () => ({ response: 1 });
        assert.equal(
          await chatRead("window.chat.policy('full_auto')"),
          "full_auto",
        );
        assert.equal(
          await chatRead("window.chat.policy('approval')"),
          "approval",
        );
      } finally {
        dialog.showMessageBox = previous;
      }
      console.log("Confirmed policy and cancellation passed");
      await click("下载");
      await has("暂无内容");
      await close();
      console.log("Downloads opened");
      const server = require("node:http").createServer((req, res) => {
        if(req.url==="/fav.png"){res.setHeader("Content-Type","image/png");return res.end(require("electron").nativeImage.createFromBitmap(Buffer.alloc(16*16*4,255),{width:16,height:16}).toPNG())}
        if (req.url !== "/sample.txt") {res.setHeader("Content-Type","text/html");return res.end('<link rel="icon" href="/fav.png"><video></video>fixture test test');}
        res.writeHead(200, {
          "Content-Disposition": "attachment; filename=sample.txt",
          "Content-Type": "application/octet-stream",
        });
        res.end("sample");
      });
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      try {
        workspace.open(
          "browser",
          "http://127.0.0.1:" + server.address().port + "/",
        );
        await delay(600);
        const current=()=>workspace.command("state").tabs.find(t=>t.id===workspace.command("state").active)
        const bid=current().id
        await until(()=>!!current().icon,"favicon")
        const view=getSettings().contentView.children.find(v=>v.webContents?.getURL().includes("127.0.0.1"))
        assert.ok(view)
        getSettings().show()
        getSettings().focus()
        const capture=await workspace.command("capture-page",bid)
        assert.match(capture,/^data:image\/png/)
        workspace.command("release-shot",bid)
        for(let i=0;i<3;i++){
          await click("下载")
          console.log("overlay cycle",i+1)
          await until(async()=>!view.getVisible()&&await read("!!document.querySelector('img[src^=\"data:image/jpeg\"]')?.naturalWidth"),"backdrop")
          await close()
          await until(()=>view.getVisible(),"restore page")
        }
        const frame=getSettings().getBounds(), surface=view.getBounds();
        await view.webContents.executeJavaScript("void document.querySelector('video').requestFullscreen().catch(e=>document.title=e.message)",true)
        await until(()=>view.webContents.executeJavaScript("document.fullscreenElement?.tagName==='VIDEO'"),"fullscreen")
        await delay(300)
        assert.equal(getSettings().isFullScreen(),false)
        assert.deepEqual(getSettings().getBounds(),frame)
        assert.deepEqual(view.getBounds(),surface)
        assert.ok(surface.y>0)
        await view.webContents.executeJavaScript("document.exitFullscreen()")
        await until(()=>view.webContents.executeJavaScript("!document.fullscreenElement"),"exit fullscreen")
        assert.deepEqual(view.getBounds(),surface)
        console.log("Favicon, overlay, fullscreen and exit passed")
        await until(async()=> (await workspace.command("browser-library",bid,{kind:"history",query:"127.0.0.1",limit:10})).length===1,"history")
        await workspace.command("mark",bid)
        assert.ok(current().marked)
        await workspace.command("zoom",bid,1)
        assert.equal(current().zoom,110)
        await workspace.command("zoom",bid,0)
        await workspace.command("find-open",bid)
        await workspace.command("find",bid,"test")
        await until(()=>current().matches?.endsWith("/2"),"find")
        const first=current().matches
        await workspace.command("find-next",bid,"test")
        await until(()=>current().matches!==first,"next")
        await workspace.command("find-close",bid)
        await workspace.command("mark",bid)
        assert.equal(current().marked,false)
        console.log("Browser visits, bookmarks, find and zoom passed")
        const browser = require("electron").session.fromPartition(
          "persist:lyra-browsing",
        );
        const saved = path.join(home, "native-sample.txt");
        browser.once("will-download", (_, item) => item.setSavePath(saved));
        browser.downloadURL(
          "http://127.0.0.1:" + server.address().port + "/sample.txt",
        );
        await until(
          async () =>
            (await fs.readFile(saved, "utf8").catch(() => "")) === "sample",
          "native download",
        );
        await click("下载");
        await has("sample.txt");
        await has("已完成");
        await close();
        console.log("Native download passed");
      } finally {
        server.close();
      }
      const root = path.join(home, "Demo");
      await fs.mkdir(root);
      await fs.writeFile(path.join(root, "demo.txt"), "first");
      const samples=require("./office/dist/office.test-fixtures.cjs")
      await fs.writeFile(path.join(root,"notes.docx"),samples.helloDocx())
      await fs.writeFile(path.join(root,"sheet.xlsx"),samples.helloSheet())
      await fs.writeFile(path.join(root,"slides.pptx"),samples.helloDeck())
      const sql=await require("sql.js")()
      const db=new sql.Database()
      db.run("CREATE TABLE sample (id INTEGER, title TEXT); INSERT INTO sample VALUES(1,'DatabaseFixture')")
      await fs.writeFile(path.join(root,"notes.sqlite"),db.export())
      db.close()
      await fs.writeFile(path.join(root,"syntax.ts"),"const code = 42;")
      await fs.writeFile(path.join(root,"sample.md"),"# Sample heading\n\n**Bold**")
      await fs.writeFile(path.join(root,"image.png"),require("electron").nativeImage.createFromBitmap(Buffer.alloc(16*16*4,255),{width:16,height:16}).toPNG())
      const pdfFixture=new (require("electron").BrowserWindow)({show:false})
      await pdfFixture.loadURL("data:text/html,"+encodeURIComponent('<p>Page one</p><p style="break-before:page">Page two</p>'))
      await fs.writeFile(path.join(root,"sample.pdf"),await pdfFixture.webContents.printToPDF({}))
      pdfFixture.destroy()
      workspace.open("files", root);
      await has("demo.txt");
      assert.equal(await read('!!document.querySelector(' + JSON.stringify('[aria-label="Git 更改"]') + ')'),false);
      for(const name of ["sheet.xlsx","slides.pptx","notes.docx"]){
        await click(name)
        await until(()=>read("document.querySelector('[role=tab][aria-selected=true]')?.textContent.includes("+JSON.stringify(name)+")"),name+" selected")
        await until(()=>read("!![...document.querySelectorAll('main canvas')].some(e=>e.offsetWidth) && !document.querySelector('[data-slot=spinner]')"),name)
        await click("编辑文件")
        await until(()=>read("!!document.querySelector('#office-value')"),name+" edit")
        await click("取消")
        await until(()=>read("!document.querySelector('#office-value')"),name+" closed")
      }
      await click("notes.sqlite")
      await has("DatabaseFixture")
      await click("demo.txt");
      const cm="document.querySelector('.cm-content')"
      await until(()=>read(cm+"?.textContent==='first'"),"editor")
      await read(cm+".focus();document.execCommand('selectAll');document.execCommand('insertText',false,'second')")
      await has("保存")
      await click("syntax.ts")
      const token="document.querySelector('.cm-line span')"
      await until(()=>read(token+"?.textContent==='const'"),"highlight")
      const languageId=workspace.command("state").active
      let queries=0
      const originalCommand=workspace.command
      workspace.command=(action,...rest)=>{
        const response=originalCommand(action,...rest)
        if(action==="language")queries++
        return response
      }
      const result=await workspace.command("language",languageId,{path:"syntax.ts",content:"const code = 42;\ncode.",op:"completion",line:1,column:5})
      assert.ok(result?.items?.some(i=>i.label==="toFixed"),JSON.stringify(result)?.slice(0,180))
      const hover=await workspace.command("language",languageId,{path:"syntax.ts",content:"const code = 42;",op:"hover",line:0,column:7})
      assert.ok(hover?.contents?.includes("code"))
      await workspace.command("end-language",languageId,{path:"syntax.ts"})
      await read(cm+".focus();document.execCommand('selectAll');document.execCommand('insertText',false,'const code = 42; code.')")
      getSettings().focus()
      await delay(350)
      await read(cm+".focus()")
      const target=getSettings().webContents
      target.sendInputEvent({type:"keyDown",keyCode:"Space",modifiers:["control"]})
      target.sendInputEvent({type:"keyUp",keyCode:"Space",modifiers:["control"]})
      await delay(900)
      assert.equal(queries,3,"one request per explicit completion")
      workspace.command=originalCommand
      await until(()=>read("document.querySelector('.cm-tooltip-autocomplete')?.textContent.includes('toFixed')"),"editor live completion")
      await read(cm+".dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));document.execCommand('selectAll');document.execCommand('insertText',false,'const code = 42;')")
      console.log("Real TypeScript LSP completion and hover passed")
      const originalColor=await read("getComputedStyle("+token+").color")
      await read("document.documentElement.classList.toggle('dark')")
      await until(()=>read("getComputedStyle("+token+").color!=="+JSON.stringify(originalColor)),"theme switch")
      assert.ok(await read("getComputedStyle(document.querySelector('.cm-editor')).backgroundColor===getComputedStyle(document.querySelector('.cm-gutters')).backgroundColor"))
      await read("document.documentElement.classList.toggle('dark')")
      await click("sample.md")
      await until(()=>read("!!document.querySelector('[data-streamdown=strong]') && document.body.innerText.includes('Sample heading')"),"markdown")
      await click("image.png")
      await until(()=>read("document.querySelector('img[alt=\"image.png\"]')?.naturalWidth===16"),"image")
      await click("放大")
      await until(()=>read(`(()=>{const el=document.querySelector('img[alt="image.png"]'),v=el?.closest('[data-slot=scroll-area-viewport]');return v&&v.scrollWidth>v.clientWidth&&document.documentElement.scrollWidth<=innerWidth})()`),"image zoom")
      await click("sample.pdf")
      await until(()=>read("document.querySelector('canvas[aria-label=\"sample.pdf\"]')?.width>300"),"pdf")
      await click("下一页")
      await has("2 / 2")
      await click("上一页")
      await has("1 / 2")
      await click("demo.txt")
      await until(()=>read(cm+"?.textContent==='second'"),"draft")
      assert.ok(await read("Array.from(document.querySelectorAll('.tab-viewport')).filter(v=>v.offsetWidth&&v.querySelector('[role=tablist]')&&!v.parentElement.querySelector('[data-slot=scroll-area-scrollbar]')&&v.scrollHeight<=v.clientHeight+1).length>=2"))
      await read("document.querySelector('[aria-label=\"关闭 demo.txt\"]')?.click()")
      await until(()=>read("!!document.querySelector('[role=alertdialog]')"),"unsaved")
      await click("取消")
      await until(()=>read("!document.querySelector('[role=alertdialog]')"),"cancel")
      await workspace.command("close",workspace.command("state").active)
      await until(()=>read("!!document.querySelector('[role=alertdialog]')"),"workspace guard")
      await click("取消")
      await until(()=>read("!document.querySelector('[role=alertdialog]')"),"keep draft")
      await click("保存");
      await until(
        async () =>
          (await fs.readFile(path.join(root, "demo.txt"), "utf8")) === "second",
        "save",
      );
      const search="document.querySelector('input[type=search][aria-label=搜索项目内容]')"
      await read(`(()=>{const el=${search};Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Bold');el.dispatchEvent(new Event('input',{bubbles:true}))})()`)
      await until(()=>read("document.body.textContent.includes('sample.md · 3')"),"search results")
      await read("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('sample.md · 3')).click()")
      await until(()=>read("document.querySelector('.cm-activeLine')?.textContent.includes('Bold')"),"search line")
      console.log("Git, edit, draft, Markdown, image, PDF and search passed");
      workspace.open("settings");
      await click("模型")
      await click("添加模型组")
      await read("document.getElementById('provider').click()")
      await until(()=>read("(()=>{const row=[...document.querySelectorAll('[cmdk-item]')].find(e=>e.dataset.value==='login:chatgpt_codex');row?.click();return !!row})()"),"Codex option")
      await has("登录")
      if(!await read("!document.querySelector('#group-label')")) throw Error("API form mixed with OAuth")
      console.log("Subscription provider selection passed")
      const fixture=require("node:http").createServer((req,res)=>res.end("auth fixture"));
      await new Promise(resolve=>fixture.listen(0,"127.0.0.1",resolve));
      try {
        fixturePage="http://127.0.0.1:"+fixture.address().port+"/login";
        await click("登录");
        await until(()=>workspace.command("state").tabs.some(t=>t.url===fixturePage),"in-app login");
        await until(()=>read("document.getElementById('auth-url')?.value==="+JSON.stringify(authorizationURL)),"authorization link");
        const response=await fetch("http://127.0.0.1:1457/return?state=fixture&code=test");
        if(!response.ok)throw Error("authorization rejected");
        await until(()=>completed&&workspace.command("state").active==="settings","auth return");
        await until(()=>read("!!document.getElementById('add-provider')"),"back to models");
        console.log("In-app login, URL, callback and return passed");
      } finally {fixture.close();}

      await click("关于");await has("Chromium")
      await click("项目");await has("添加项目")
      await click("导入选项");await has("导入范围")
      await has("浏览器环境导入");
      const pick = dialog.showOpenDialog;
      try {
        const fixture = path.join(home, "bookmarks.html");
        await fs.writeFile(
          fixture,
          '<a href="https://fixture.example/">Fixture</a>',
        );
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [fixture],
        });
        const preview =
          "window.settings.dotImports({action:'preview',source:'browser'})";
        const result = await read(preview);
        assert.equal(result.items[0].kind, "bookmark");
        assert.equal(
          (
            await read(
              "window.settings.dotImports(" +
                JSON.stringify({
                  action: "commit",
                  ticket: result.ticket,
                  selected: [0],
                }) +
                ")",
            )
          ).count,
          1,
        );
        assert.equal((await read(preview)).items.length, 0);
        console.log("Browser import IPC and deduplication passed");
      } finally {
        dialog.showOpenDialog = pick;
      }
      await click("浏览器");
      await has("链接下载并发数");
      await call("agent.session.create", { workingDir: home });
      await click("使用统计");
      const viewport = `[...document.querySelectorAll('[data-slot=scroll-area-viewport]')].find(x=>x.offsetWidth&&x.querySelector('input[type=date]'))`;
      await until(() => read("!!" + viewport), "usage loaded");
      getSettings().setSize(890, 520);
      await until(
        () => read(`(v=>v.scrollHeight>v.clientHeight)(${viewport})`),
        "scrollable usage",
      );
      const point = await read(
        `(v=>{const b=v.getBoundingClientRect();v.scrollTop=0;return {x:Math.round(b.right-35),y:Math.round(b.top+80),region:getComputedStyle(v).getPropertyValue('-webkit-app-region')}})(${viewport})`,
      );
      assert.equal(point.region, "no-drag");
      const wc = getSettings().webContents;
      await delay(600);
      wc.debugger.attach("1.3");
      await wc.debugger.sendCommand("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x: point.x,
        y: point.y,
        deltaY: 230,
        deltaX: 0,
      });
      await delay(400);
      wc.debugger.detach();
      await until(() => read("(" + viewport + ").scrollTop>0"), "usage wheel");
      console.log("Usage wheel passed");
      console.log("Import and browser settings passed");
      workspace.open("browser")
      const envTab=workspace.command("state").active
      await workspace.command("env-create",envTab,"Test environment")
      const envState=()=>workspace.command("state").tabs.find(t=>t.id===envTab)
      assert.equal(envState().envName,"Test environment")
      await workspace.command("env-rename",envTab,"Rename")
      assert.equal(envState().envName,"Rename")
      await workspace.command("env-delete",envTab)
      assert.equal(envState().env,"personal")
      workspace.command("environment",envTab,"work")
      assert.equal(workspace.command("state").tabs.find(t=>t.id===envTab).env,"work")
      workspace.command("new")
      workspace.command("environment",workspace.command("state").active,"temporary")
      workspace.open("files",root)
      await click("notes.sqlite")
      await has("DatabaseFixture")
      await delay(200)
      getSettings().close()
      await until(()=>!getSettings(),"close workspace")
      await until(async()=>!!(await fs.stat(path.join(home,"workspace-last.json")).catch(()=>null)),"snapshot")
      await chatRead("window.chat.browser()")
      await until(()=>!!getSettings()&&workspace.command("state").canRestore,"restore menu")
      await workspace.command("restore-workspace")
      const restored=workspace.command("state")
      assert.ok(restored.tabs.some(t=>t.env==="work"))
      assert.ok(!restored.tabs.some(t=>t.env==="temporary"))
      await has("DatabaseFixture")
      console.log("Profile selection, restore and document previews passed")
      app.quit();
    } catch (e) {
      console.error(e);
      if (getSettings())
        console.log(
          await getSettings().webContents.executeJavaScript(
            "document.body.innerText.slice(-250)",
          ),
        );
      getSettings()?.destroy();
      chat.destroy();
      app.exit(1);
    }
  },
};
process.argv.push("--self-test");
require("./main.cjs");
