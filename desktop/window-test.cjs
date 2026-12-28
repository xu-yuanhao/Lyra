const assert = require("node:assert/strict"),
  { setTimeout: delay } = require("node:timers/promises");
module.exports = async ({ chat, getSettings, app, home, call }) => {
  const read = (w, expr) =>
    w.webContents.executeJavaScript(expr).catch((e) => {
      throw new Error("Desktop assertion failed: " + expr.slice(0, 90), {
        cause: e,
      });
    });
  async function until(check) {
    for (let n = 0; n < 160; n++) {
      if (await check()) return;
      await delay(80);
    }
    throw Error("窗口状态等待超时 "+String(check).slice(0,180));
  }
  try {
    if(process.env.LYRA_TEST_GLASS){
      chat.setSize(1200,800);
      chat.showInactive();
      await read(chat,"window.chat.settings()");
      await until(()=>getSettings()&&read(getSettings(),"!!window.settings"));
      const w=getSettings();
      w.showInactive();
      await until(()=>read(w,"!!document.querySelector('[data-slot=sidebar-menu-button][data-active]')"));
      assert.equal(await read(w,"window.settings.theme()"),"light");
      await read(w,"document.querySelector('[data-slot=sidebar-menu-button]').click()");
      await until(()=>read(w,"!!document.querySelector('#theme:enabled')"));
      for(const mode of ["light","dark","lagoon","lagoonDark","neutralLight","neutralDark"]){
        await read(w,"document.querySelector('#theme').click()");
        await until(()=>read(w,"document.querySelectorAll('[role=option]').length===7"));
        await delay(300);const i=["light","dark","lagoon","lagoonDark","neutralLight","neutralDark"].indexOf(mode);
        await read(w,"document.querySelectorAll('[role=option]')["+i+"].click()");
        await until(async()=>await read(w,"window.settings.theme()")===mode);
        await until(()=>read(w,"document.querySelector('#theme').getAttribute('aria-expanded')==='false'"));
        if(mode==="light"||mode==="dark")await until(()=>read(chat,"!!document.querySelector('[data-fluted-glass]')?.firstElementChild?.shadowRoot?.querySelector('.bfg-canvas')"));
        await until(()=>read(w,"document.documentElement.classList.contains('dark')==="+(mode==="dark"||mode==="neutralDark"||mode==="lagoonDark")+"&&document.documentElement.classList.contains('lagoon')==="+(mode.startsWith("lagoon"))));
        assert.ok(await read(w, "(()=>{const style=getComputedStyle(document.querySelector('[data-slot=sidebar-menu-button][data-active]'));return !style.boxShadow.includes('inset') && style.backgroundColor!=='rgba(0, 0, 0, 0)'})()"));
        const palette = await read(w, `(()=>{
          const active=document.querySelector('[data-slot=sidebar-menu-button][data-active]');
          const probe=document.createElement("span");
          document.body.append(probe);
          probe.style.backgroundColor="var(--selection-fill)";
          const selected=getComputedStyle(probe).backgroundColor;
          probe.style.backgroundColor="var(--accent)";
          const hover=getComputedStyle(probe).backgroundColor;
          probe.remove();
          return {selected,hover,actual:getComputedStyle(active).backgroundColor};
        })()`);
        assert.equal(palette.actual,palette.selected);
        assert.ok(await read(w,"[...document.querySelectorAll('[aria-current=page]:not(button)')].every(e=>getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)')"));

        for(const color of [palette.hover,palette.selected])assert.equal(new Set(color.match(/\d+/g)).size,1);
        for(const win of [chat,w]){
          if(win===w||mode.startsWith("neutral"))await until(()=>read(win,"!document.querySelector('[data-fluted-glass],[data-lagoon]')"));
          if(win===chat&&mode.startsWith("lagoon"))await until(()=>read(win,"document.querySelector('[data-lagoon]')?.firstElementChild?.shadowRoot?.querySelector('.ao-canvas')?.getBoundingClientRect().width>=innerWidth-1"));
        }
        const shortcut = "document.querySelector('[data-slot=sidebar-header] [data-slot=sidebar-menu-item]:last-child [data-slot=sidebar-menu-button]')";
        chat.setSize(1200,800);await until(()=>read(chat,"!!"+shortcut));await delay(350);const point=await read(chat,"(b=>({x:Math.round(b.left+18),y:Math.round(b.top+12)}))("+shortcut+".getBoundingClientRect())");
        chat.webContents.sendInputEvent({type:"mouseMove",...point});
        await until(()=>read(chat,"getComputedStyle("+shortcut+").backgroundColor==="+JSON.stringify(palette.hover)));
        if(mode.startsWith("lagoon"))assert.equal(await read(chat,"getComputedStyle(document.querySelector('[data-slot=sidebar-inset]')).backgroundColor"),"rgba(0, 0, 0, 0)");await delay(1100);
        for(const [name,win] of [["chat",chat],["settings",w]]){
          require("fs").writeFileSync(require("path").join(require("os").tmpdir(),name+"-"+mode+".png"),(await win.webContents.capturePage()).resize({width:560}).toPNG());
        }
        if(mode==="dark"){
          chat.setSize(720,850);
          await delay(450);
          assert.ok(await read(chat,"document.querySelector('[data-fluted-glass]').firstElementChild.shadowRoot.querySelector('.bfg-canvas').getBoundingClientRect().bottom>=innerHeight-1"));
        }
        console.log(mode,await read(w,"[...document.querySelectorAll('[data-slot=sidebar-menu-button][data-active]')].map(b=>getComputedStyle(b).backgroundColor)"));
      }
      for(const width of [1200,480]){
        w.setContentSize(width,800);
        await delay(450);
        const items="document.querySelectorAll('[data-slot=sidebar-menu-button]')";
        const showMenu=async()=>{
          if(width<768){
            await read(w,"document.querySelector('main [data-sidebar=trigger]').click()");
            await until(()=>read(w,items+".length>=10"));
            await delay(300);
          }
        };
        await showMenu();
        const size=await read(w,items+".length");
        if(width===1200)assert.ok(size>=10);
        for(let i=0;i<size;i++){
          const item=items+"["+i+"]";
          if(i)await showMenu();
          const section=await read(w,item+".innerText");
          await read(w,item+".click()");
          await delay(320);
          assert.ok(await read(w,"document.documentElement.scrollWidth<=innerWidth && !document.querySelector('vite-error-overlay')"));
          console.log(width,section);
          assert.ok(await read(w,"getComputedStyle(document.querySelector('[data-slot=breadcrumb-page]')).backgroundColor==='rgba(0, 0, 0, 0)'"));
        }
      }
      return app.quit();
    }
    if(process.env.LYRA_TEST_LAGOON){
      chat.setSize(1200,800);chat.showInactive();
      await read(chat,"window.chat.settings()");
      await until(()=>getSettings()&&read(getSettings(),"!!window.settings"));
      await read(getSettings(),"window.settings.setTheme('lagoon')");
      await until(()=>read(chat,"document.documentElement.classList.contains('lagoon')&&!!document.querySelector('[data-lagoon]')?.firstElementChild?.shadowRoot?.querySelector('.ao-canvas')"));
      await until(()=>read(chat,"Number(document.querySelector('[data-lagoon]').firstElementChild.shadowRoot.querySelector('.ao-scene').dataset.draws)>0"));
      await delay(1100);
      require('fs').writeFileSync(require('path').join(require('os').tmpdir(),'lyra-lagoon.png'),(await chat.webContents.capturePage()).resize({width:700}).toPNG());
      console.log("Lagoon passed");
      return app.quit();
    }
    if(process.env.LYRA_TEST_BADGE==="1"){
      await until(()=>read(chat,"!!document.querySelector('textarea')"));
      const {id}=await call("agent.session.create",{title:"BadgeFixture"+"很长的会话标题".repeat(10),workingDir:home});
      chat.setSize(1100,750);
      const ready=require("node:events").once(chat.webContents,"did-finish-load");
      chat.reload();await ready;
      const row="document.querySelector('button[aria-label*=BadgeFixture]')";
      await until(()=>read(chat,"!!"+row));
      for(const rowState of ["running","failed"]){
        chat.webContents.send("update",{sessionId:id,rowState});
        await until(()=>read(chat,row+".querySelector('[data-sidebar=menu-badge]')!==null"));
        await delay(120);
        const sizes=await read(chat,`(b=>{const t=b.querySelector('span'),i=b.querySelector('[data-sidebar=menu-badge]');return [t.getBoundingClientRect().right,i.getBoundingClientRect().left,i.getBoundingClientRect().right,b.getBoundingClientRect().right,t.scrollWidth,t.clientWidth]})(${row})`);
        console.log(rowState,sizes);
        assert.ok(sizes[0]<=sizes[1]&&sizes[2]<=sizes[3]&&sizes[4]>sizes[5]);
      }
      return app.quit();
    }
    if(process.env.LYRA_TEST_REFERENCES==="1"){
      await until(()=>read(chat,"!!document.querySelector('textarea')"));
      chat.webContents.on("console-message",(_,level,message)=>{if(level>=2)console.log(message)});
      await read(chat,`(()=>{const t=document.querySelector("textarea");Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(t,"beforeafter");t.dispatchEvent(new Event("input",{bubbles:true}));t.setSelectionRange(6,6)})()`);
      await read(chat,"window.chat.quoteMessage('ref-message','assistant','sample',false)");
      await until(()=>read(chat,"!!document.querySelector('.cm-content [data-slot=attachment-action]')"));
      const content=()=>read(chat,"document.querySelector('.cm-content').textContent");
      assert.match(await content(),/before.*sample.*after/);
      await read(chat,`(()=>{const chip=document.querySelector('.cm-content [draggable=true]');const view=document.querySelector('.cm-content');const r=view.getBoundingClientRect(),dataTransfer=new DataTransfer();chip.dispatchEvent(new DragEvent("dragstart",{bubbles:true,dataTransfer}));view.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer,clientX:r.left+1,clientY:r.top+5}));})()`);
      await until(async()=>/sample.*beforeafter/.test(await content()));
      await read(chat,"document.querySelector('.cm-content [data-slot=attachment-action]').click()");
      await until(()=>read(chat,"document.querySelector('textarea')?.value==='beforeafter'"));
      const point=await read(chat,"(()=>{const r=document.querySelector('textarea').getBoundingClientRect();return {x:r.left+12,y:r.top+12}})()");
      const client=chat.webContents.debugger;
      client.attach();
      try {
        for(const type of ["dragEnter","dragOver","drop"])await client.sendCommand("Input.dispatchDragEvent",{type,...point,data:{items:[],files:[__filename],dragOperationsMask:1}});
        await until(()=>read(chat,"document.querySelector('.cm-content')?.textContent.includes('window-test.cjs')"));
      } finally {client.detach()}
      await read(chat,"window.chat.quoteMessage('another-message','assistant','sample',false)");
      await until(()=>read(chat,"document.querySelectorAll('.cm-content [data-slot=attachment-title]').length===2"));
      for(const dark of [true,false]){
        const styles=await read(chat,`(()=>{
          document.documentElement.classList.toggle('dark',${dark});
          const editor=document.querySelector('.cm-content');
          return [...editor.querySelectorAll('[data-slot=attachment-title]')].map(e=>{
            const s=getComputedStyle(e),host=getComputedStyle(e.parentElement);
            return {color:s.color,font:s.fontSize===getComputedStyle(editor).fontSize,plain:host.borderTopWidth==='0px'&&host.backgroundColor==='rgba(0, 0, 0, 0)'};
          })
        })()`);
        assert.ok(styles.every(s=>s.font&&s.plain),JSON.stringify(styles));
        assert.notEqual(styles[0].color,styles[1].color);
      }
      await read(chat,"window.chat.browser()");
      await until(()=>getSettings()&&read(getSettings(),"!!window.settings"));
      const w=getSettings();
      const id=await read(w,"window.settings.command('new').then(()=>true)");
      assert.equal(id,true);
      console.log("inline reference placement and removal passed");
      app.quit();return;
    }
    if(process.env.LYRA_TEST_VAULT==="1"){
      await until(()=>read(chat,"!!document.querySelector('textarea')"));
      await read(chat,"window.chat.settings()");
      await until(()=>!!getSettings());
      const w=getSettings();
      const general="Array.from(document.querySelectorAll('button')).find(e=>['通用','General'].includes(e.textContent.trim()))";
      await until(()=>read(w,"!!"+general));
      await read(w,general+".click()");
      await until(()=>read(w,"!!document.getElementById('language')"));
      const button="Array.from(document.querySelectorAll('button')).find(e=>['添加凭据','Add credential'].includes(e.textContent.trim()))";
      await until(()=>read(w,"!!"+button+" && !("+button+").disabled"));
      await read(w,button+".click()");
      await until(()=>read(w,"!!document.getElementById('vault-secret')"));
      await read(w,"(()=>{document.getElementById('vault-label').value='Fixture';document.getElementById('vault-secret').value=crypto.randomUUID();document.getElementById('vault-label').form.requestSubmit()})()");
      await until(()=>read(w,"!document.querySelector('[role=dialog]') && document.body.innerText.includes('Fixture')"));
      const [row]=await read(w,"window.settings.protectedValues({action:'list'})");
      assert.deepEqual(Object.keys(row).sort(),["id","label"]);
      assert.equal(row.label,"Fixture");
      assert.deepEqual(await read(w,"window.settings.protectedValues({action:'delete',id:"+JSON.stringify(row.id)+"})"),[]);
      console.log("Credential settings passed");
      return app.quit();
    }
    if(process.env.LYRA_TEST_DESTINATIONS==="1"){
      await until(()=>read(chat,"!!document.querySelector('textarea')"));
      const fs=require("node:fs/promises"),path=require("node:path");
      for(const file of ["first.txt","second.txt"])await fs.writeFile(path.join(home,file),"testing "+file);
      const payloadDir=path.join(home,"USB-Payload");
      await fs.mkdir(payloadDir);
      await fs.writeFile(path.join(payloadDir,"SHA256SUMS.txt"),"testing SHA256SUMS.txt");
      const {id}=await call("agent.session.create",{title:"Link fixture",workingDir:home});
      await read(chat,"window.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,key:'k'}))");
      await until(()=>read(chat,"!!document.querySelector('[cmdk-item]')"));
      await read(chat,"document.querySelector('[cmdk-item]').click()");
      await until(()=>read(chat,"!!document.querySelector('[role=log]')"));
      for(const data of [{running:true,turnId:"links"},{message:{id:"test-user",role:"user",text:"test"}},{message:{id:"test-answer",role:"assistant",text:"first.txt [second](second.txt) https://example.org/ "+String.fromCharCode(96)+payloadDir+String.fromCharCode(96)+" SHA256SUMS.txt"}}])
        chat.webContents.send("update",{sessionId:id,...data});
      async function menu(label){
        await until(()=>read(chat,"!document.querySelector('[role=menuitem]')"));
        const button="document.querySelector('[role=log] button[aria-label=\""+label+"\"]')";
        await until(()=>read(chat,"!!"+button));
        await read(chat,button+".click()");
        await until(()=>read(chat,"!!document.querySelector('[role=menuitem]')"));
      }
      for(const file of ["first.txt","second.txt","SHA256SUMS.txt"]){
        await menu(file);
        await read(chat,"document.querySelectorAll('[role=menuitem]')[1].click()");
        await until(()=>getSettings()&&read(getSettings(),"document.querySelector('.cm-content')?.textContent.includes('testing "+file+"')"));
      }
      await menu("first.txt");
      await read(chat,"document.querySelector('[role=menuitem]').click()");
      await until(()=>read(getSettings(),"document.body.innerText.includes('first.txt') && !document.querySelector('.cm-content')?.getClientRects().length"));
      await menu("https://example.org/");
      await until(()=>read(chat,"document.querySelectorAll('[role=menuitem]').length>=2"));
      console.log("Message destinations passed");
      return app.quit();
    }
    const { safeStorage } = require("electron");
    const secret = crypto.randomUUID(),
      desktopId = "1".repeat(64);
    const encrypted = safeStorage.encryptString(secret);
    assert.ok(!encrypted.includes(secret));
    await require("node:fs/promises").writeFile(
      require("node:path").join(home, desktopId + ".bin"),
      encrypted,
    );
    const vault = require("./providers.cjs").providers(home, safeStorage);
    assert.equal(
      (
        await vault.host({
          method: "sensitiveValues.resolveForAgentUse",
          payload: { reason: "provider-api-key", ref: { desktopId } },
        })
      ).value,
      secret,
    );
    await until(() => read(chat, "!!document.querySelector('textarea')"));
    assert.equal(getSettings(), undefined);
    assert.ok(
      await read(
        chat,
        "!!document.querySelector('.title-region [data-sidebar-identity] svg path') && !document.querySelector('[data-slot=sidebar-header] [data-sidebar=trigger]') && !document.querySelector('[data-slot=sidebar-header]').textContent.includes('Lyra')",
      ),
    );
    assert.ok(
      await read(
        chat,
        "!!document.querySelector('[data-slot=empty] [data-slot=empty-title]')",
      ),
    );

    await until(() =>
      read(
        chat,
        `document.querySelector('[data-slot=empty-title]')?.textContent==='无论何事，随时随地，更多可能' && document.querySelector('img[alt=Lyra]')?.naturalWidth===192`,
      ),
    );
    assert.deepEqual(
      await read(
        chat,
        `[document.body,document.querySelector("textarea"),document.querySelector("button"),document.querySelector("canvas")].map(e=>getComputedStyle(e).getPropertyValue("-webkit-app-region"))`,
      ),
      ["drag", "no-drag", "no-drag", "no-drag"],
    );
    const mark = await read(
      chat,
      `(()=>{const b=document.querySelector('[data-slot=empty-icon] canvas').getBoundingClientRect();return {x:Math.round(b.left+b.width/2),y:Math.round(b.top+b.height/2)}})()`,
    );
    await until(()=>read(chat,`(()=>{
      const header=document.querySelector('[data-sidebar=header] [aria-keyshortcuts] span');
      const first=document.querySelector('[data-sidebar=content] [data-sidebar=menu-button] svg');
      return first&&header&&Math.abs(first.getBoundingClientRect().left-header.getBoundingClientRect().left)<1;
    })()`));
    const posterVisible =
      "!document.querySelector('[data-slot=empty-icon] canvas').dataset.moving";
    chat.webContents.sendInputEvent({ type: "mouseMove", ...mark });
    chat.webContents.sendInputEvent({
      type: "mouseDown",
      ...mark,
      button: "left",
      clickCount: 1,
    });
    chat.webContents.sendInputEvent({
      type: "mouseMove",
      x: mark.x + 36,
      y: mark.y,
      modifiers: ["leftButtonDown"],
    });
    await until(() => read(chat, "!(" + posterVisible + ")"));
    await until(()=>read(chat,"document.querySelector('img[alt=Lyra]').hidden && !document.querySelector('[data-slot=empty-icon] canvas').style.transform"));
    chat.webContents.sendInputEvent({
      type: "mouseUp",
      x: mark.x + 36,
      y: mark.y,
      button: "left",
      clickCount: 1,
    });
    await until(() => read(chat, posterVisible));
    if (
      !(await read(
        chat,
        "matchMedia('(prefers-reduced-motion: reduce)').matches",
      ))
    ) {
      for (const type of ["mouseDown", "mouseUp"])
        chat.webContents.sendInputEvent({
          type,
          ...mark,
          button: "left",
          clickCount: 1,
        });
      await until(() => read(chat, "!(" + posterVisible + ")"));
      await until(()=>read(chat,"document.querySelector('img[alt=Lyra]').style.transform.startsWith('rotate(')"));
      await until(() => read(chat, posterVisible));
    }
    const initialSize = chat.getContentSize(),
      sizes = [];
    for (const width of [1018, 1030]) {
      chat.setContentSize(width, initialSize[1]);
      await until(() => read(chat, "innerWidth===" + width));
      sizes.push(
        await read(
          chat,
          "getComputedStyle(document.querySelector('[data-slot=empty-title]')).fontSize",
        ),
      );
    }
    assert.equal(sizes[0], sizes[1]);
    chat.setContentSize(...initialSize);
    console.log("品牌标题、跨断点字号、点击旋转和拖动归位通过");
    const hints =
      "Array.from(document.querySelectorAll('[data-sidebar=header] kbd'),k=>k.textContent)";
    assert.deepEqual(await read(chat, hints), []);
    const labelOffsets=()=>read(chat,"Array.from(document.querySelectorAll('[data-sidebar=header] [data-sidebar=menu-button]'),b=>{let r=document.createRange();r.selectNodeContents(b.lastChild);return Math.round(r.getBoundingClientRect().left-b.getBoundingClientRect().left)})");
    const offsets=await labelOffsets();
    assert.ok(offsets.length>=8);
    assert.equal(new Set(offsets.slice(0,8)).size,1,JSON.stringify(offsets));
    const control = (down) =>
      read(
        chat,
        "window.dispatchEvent(new KeyboardEvent('" +
          (down ? "keydown" : "keyup") +
          "',{key:'Control',ctrlKey:" +
          down +
          "}))",
      );
    const headerLayout=()=>read(chat,"[...document.querySelectorAll('[data-sidebar=header] button')].map(e=>[e.offsetTop,e.offsetLeft,e.clientWidth,...Array.from(e.childNodes).filter(n=>n.nodeType===3&&n.textContent.trim()).map(n=>{const r=document.createRange();r.selectNodeContents(n);return r.getBoundingClientRect().x})])");
    const initialLayout=await headerLayout();
    await control(true);
    await until(
      async () => (await read(chat, hints)).join() === "N,P,K",
    );
    assert.deepEqual(await headerLayout(),initialLayout);
    await control(false);
    await until(async () => !(await read(chat, hints)).length);
    await control(true);
    await read(chat, "window.dispatchEvent(new Event('blur'))");
    await until(async () => !(await read(chat, hints)).length);
    const sidebarWidth = () =>
      read(
        chat,
        "document.querySelector('[data-slot=sidebar-container]').getBoundingClientRect().width",
      );
    const dragRail = async (dx) => {
      const pt = await read(
        chat,
        `(()=>{const e=document.querySelector('[data-sidebar=rail]'),r=e.getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),hit:e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))}})()`,
      );
      assert.ok(pt.hit, JSON.stringify(pt));
      const { x, y } = pt;
      chat.webContents.sendInputEvent({ type: "mouseMove", x, y });
      await delay(60);
      chat.webContents.sendInputEvent({
        type: "mouseDown",
        button: "left",
        clickCount: 1,
        x,
        y,
      });
      chat.webContents.sendInputEvent({
        type: "mouseMove",
        modifiers: ["leftButtonDown"],
        x: x + dx,
        y,
      });
      chat.webContents.sendInputEvent({
        type: "mouseUp",
        button: "left",
        clickCount: 1,
        x: x + dx,
        y,
      });
      await delay(330);
    };
    const normal = await sidebarWidth();
    await dragRail(220);
    await until(async () => (await sidebarWidth()) === normal * 1.25);
    const wide = await sidebarWidth();
    assert.ok(
      wide > normal && wide <= normal * 1.25 + 1,
      JSON.stringify({ wide, normal }),
    );
    await dragRail(32 - wide);
    await until(() =>
      read(chat, "!!document.querySelector('[aria-label=展开侧栏]')"),
    );
    await read(chat, "document.querySelector('[aria-label=展开侧栏]').click()");
    await until(() =>
      read(chat, "!!document.querySelector('[data-sidebar=rail]')"),
    );
    await read(
      chat,
      "document.querySelector('[data-slot=sidebar-wrapper]').getAnimations({subtree:true}).forEach(a=>{if(a instanceof CSSTransition)a.finish()})",
    );
    await until(() =>
      read(
        chat,
        "document.querySelector('[data-slot=sidebar-container]').getBoundingClientRect().x===0",
      ),
    );
    await dragRail(normal - wide);
    const identityButton =
      "document.querySelector('.title-region [data-sidebar=trigger]')";
    const iconPoint = await read(
      chat,
      `(e=>{const r=e.getBoundingClientRect();return {x:Math.floor(r.x+r.width/2),y:Math.floor(r.y+r.height/2)}})(${identityButton})`,
    );
    if (
      await read(chat, "matchMedia('(hover:hover) and (pointer:fine)').matches")
    ) {
      const shownIcon = `(e=>[getComputedStyle(e.firstElementChild).opacity,getComputedStyle(e.nextElementSibling).display])(${identityButton})`;
      chat.webContents.sendInputEvent({ type: "mouseMove", ...iconPoint });
      await until(
        async () => (await read(chat, shownIcon)).join() === "1,none",
      );
      chat.webContents.sendInputEvent({ type: "mouseMove", x: 1, y: 1 });
      await until(
        async () => (await read(chat, shownIcon)).join() === "0,grid",
      );
    }
    const openInbox = async () => {
      if (
        !(await read(chat, "!!document.querySelector('[aria-label=通知]')"))
      ) {
        await read(
          chat,
          "document.querySelector('[aria-label=展开侧栏]').click()",
        );
        await until(() =>
          read(chat, "!!document.querySelector('[aria-label=通知]')"),
        );
      }
      await read(chat, "document.querySelector('[aria-label=通知]').click()");
    };
    await until(() =>
      read(chat, "!!document.querySelector('[aria-label=通知]')"),
    );
    assert.equal(
      await read(
        chat,
        "getComputedStyle(document.querySelector('[aria-label=通知]')).userSelect",
      ),
      "none",
    );
    assert.equal(
      await read(
        chat,
        "getComputedStyle(document.querySelector('textarea')).userSelect",
      ),
      "text",
    );
    await openInbox();
    await until(() =>
      read(
        chat,
        "document.querySelector('[role=dialog]')?.textContent.includes('暂无通知')",
      ),
    );
    await read(
      chat,
      "document.querySelector('[data-slot=dialog-close]').click()",
    );
    await until(() => read(chat, "!document.querySelector('[role=dialog]')"));
    assert.equal(
      await read(chat, "typeof require + ':' + typeof window.settings"),
      "undefined:undefined",
    );
    assert.equal(
      await read(
        chat,
        "document.querySelectorAll('[role=heading][aria-level=\"1\"]').length",
      ),
      1,
    );
    await read(chat, "document.querySelector('[aria-label=收起侧栏]').click()");
    await until(() =>
      read(chat, "!!document.querySelector('[aria-label=展开侧栏]')"),
    );
    await read(chat, "document.querySelector('[aria-label=展开侧栏]').click()");
    await read(
      chat,
      "document.querySelector('[aria-label=添加上下文]').click()",
    );
    await until(() =>
      read(chat, "!!document.querySelector('[role=menuitem]')"),
    );
    assert.equal(
      await read(
        chat,
        "document.querySelector('[role=menuitem]').closest('[data-slot=dropdown-menu-content]').classList.contains('w-44')",
      ),
      true,
    );
    assert.equal(
      await read(
        chat,
        "document.querySelector('textarea').closest('[data-slot=input-group]').classList.contains('rounded-2xl')",
      ),
      true,
    );
    await read(
      chat,
      "document.querySelector('[role=menuitem]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))",
    );
    await until(() => read(chat, "!document.querySelector('[role=menuitem]')"));
    const { dialog } = require("electron");
    const showOpenDialog = dialog.showOpenDialog;
    try {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [require("node:path").join(home, "测试.txt")],
      });
      await read(
        chat,
        "document.querySelector('[aria-label=添加上下文]').click()",
      );
      await until(() =>
        read(chat, "!!document.querySelector('[role=menuitem]')"),
      );
      await read(chat, "document.querySelector('[role=menuitem]').click()");
      await until(() =>
        read(chat, "!!document.querySelector('[data-slot=attachment-action]')"),
      );
      await read(
        chat,
        "document.querySelector('[data-slot=attachment-action]').click()",
      );
      await until(() =>
        read(chat, "!document.querySelector('[data-slot=attachment]')"),
      );
    } finally {
      dialog.showOpenDialog = showOpenDialog;
    }
    await read(
      chat,
      "[...document.querySelectorAll('[data-slot=input-group-addon] button')].find(b => b.textContent.includes('配置模型')).click()",
    );
    const w = getSettings();
    async function startAdding(win){
      await until(()=>read(win,"!!document.querySelector('#add-provider')"));
      assert.equal(await read(win,"!!document.querySelector('#secret')"),false);
      await read(win,"document.querySelector('#add-provider').click()");
      await until(()=>read(win,"!!document.querySelector('#secret')"));
    }
    await startAdding(w);
    const modelFixture=require("node:http").createServer((req,res)=>{
      req.resume();res.end(JSON.stringify({data:[{id:"fixture"},{id:"second"}]}));
    });
    await new Promise(resolve=>modelFixture.listen(0,"127.0.0.1",resolve));
    try{
      const original=await read(w,"document.querySelector('#url').value");
      const change=async(id,value)=>read(w,`(e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event("input",{bubbles:true}))})(document.getElementById("${id}"))`);
      const local="http://127.0.0.1:"+modelFixture.address().port;
      await change("url",local);await change("secret","fixture");
      await read(w,"[...document.querySelectorAll('form button')].find(b=>b.textContent.includes('获取列表')).click()");
      await until(()=>read(w,"!!document.querySelector('[role=dialog] [role=option]')"));
      await read(w,"[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent==='全选').click()");
      await until(()=>read(w,"document.querySelectorAll('[role=option][data-checked=true]').length===2"));
      const imageSwitch="document.querySelector('[role=dialog] [data-slot=toggle]')";
      const before=await read(w,imageSwitch+".ariaPressed");
      await read(w,imageSwitch+".click()");
      await until(()=>read(w,imageSwitch+".ariaPressed!=="+JSON.stringify(before)));
      assert.equal(await read(w,"document.querySelectorAll('[role=option][data-checked=true]').length"),2);
      await read(w,"[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent==='取消').click()");
      await until(()=>read(w,"!document.querySelector('[role=dialog]') && document.querySelector('#model').offsetHeight>0"));
      assert.equal(await read(w,"document.querySelector('#url').value"),local);
      await change("url",original);await change("secret","");
    }finally{modelFixture.close()}

    await read(w,"document.querySelector('form').requestSubmit()");
    await until(()=>read(w,"!!document.querySelector('#model-error') && !!document.querySelector('#secret-error') && document.querySelector('form').noValidate"));
    const category = async (name) =>
      read(
        w,
        `[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='${name}').click()`,
      );
    const floating =
      "!!document.querySelector('[data-slot=sidebar][data-variant=floating] [data-slot=sidebar-inner]')";
    for (const win of [chat, w]) assert.ok(await read(win, floating));
    for (const state of ["collapsed", "expanded"]) {
      await read(w, "document.querySelector('[aria-label=设置分类]').click()");
      await until(() =>
        read(
          w,
          `!!document.querySelector('[data-slot=sidebar][data-state=${state}]')`,
        ),
      );
    }
    await category("技能");
    await until(()=>read(w,"document.body.innerText.includes('暂无已安装的技能')"));
    await read(w,"document.getElementById('add-skill').click()");
    await until(()=>read(w,"!!document.getElementById('skill-source')"));
    await read(w,"document.getElementById('skill-source').click()");
    await until(()=>read(w,"[...document.querySelectorAll('[role=option]')].some(e=>e.textContent.includes('Git'))"));
    await read(w,"[...document.querySelectorAll('[role=option]')].find(e=>e.textContent.includes('Git')).click()");
    await until(()=>read(w,"!!document.getElementById('skillRepo')"));
    await category("取消");
    await until(()=>read(w,"!!document.getElementById('add-skill')"));
    await category("MCP 服务");
    await until(()=>read(w,"document.body.innerText.includes('暂无 MCP 服务')"));
    await read(w,"document.querySelector('#add-mcp').click()");
    const fillService=async(key,v)=>read(w,`(e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(v)});e.dispatchEvent(new Event('input',{bubbles:true}))})(document.getElementById('${key}'))`);
    const waitEditor=()=>until(()=>read(w,"!!document.getElementById('service-name')"));
    const submitService=()=>read(w,"document.getElementById('service-url').form.requestSubmit()");
    await waitEditor();
    await fillService("service-name","Fixture MCP");
    await fillService("service-url","https://example.invalid/mcp");
    await submitService();
    await until(()=>read(w,"document.body.innerText.includes('Fixture MCP')"));
    await category("编辑");
    await waitEditor();
    await fillService("service-name","Edited MCP");
    await submitService();
    await until(()=>read(w,"document.body.innerText.includes('Edited MCP')"));
    await category("删除");
    await until(()=>read(w,"!!document.querySelector('[role=alertdialog]')"));
    await read(w,"[...document.querySelectorAll('[role=alertdialog] button')].find(b=>b.textContent.trim()==='删除').click()");
    await until(()=>read(w,"document.body.innerText.includes('暂无 MCP 服务')"));
    await category("记忆");
    await until(()=>read(w,"document.body.innerText.includes('暂无固定记忆')"));
    await category("添加记忆");
    await until(()=>read(w,"!!document.querySelector('#fact')"));
    await until(()=>read(w,"document.querySelector('#new-scope')?.textContent.includes('全局')"));
    await read(w,"(e=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Use metric units');e.dispatchEvent(new Event('input',{bubbles:true}))})(document.querySelector('#fact'))");
    await until(()=>read(w,"!!document.querySelector('[role=dialog] button[type=submit]:enabled')"));
    await read(w,"document.querySelector('[role=dialog] button[type=submit]').click()");
    await until(()=>read(w,"!document.querySelector('#fact') && document.body.innerText.includes('Use metric units')"));
    const chooseMemory=async name=>{
      await until(()=>read(w,"!!document.querySelector('#memory-view:enabled')"));
      await read(w,"document.querySelector('#memory-view').click()");
      await until(()=>read(w,`[...document.querySelectorAll('[role=menuitemradio]')].some(x=>x.textContent.trim()==='${name}')`));
      await read(w,`[...document.querySelectorAll('[role=menuitemradio]')].find(x=>x.textContent.trim()==='${name}').click()`);
      await until(()=>read(w,`document.getElementById('memory-view')?.textContent.trim()==='${name}'`));
    };
    await chooseMemory("共享记忆");
    await until(()=>read(w,"document.body.innerText.includes('暂无记录')&&!document.body.innerText.includes('Use metric units')"));
    await chooseMemory("固定记忆");
    await until(()=>read(w,"document.body.innerText.includes('Use metric units')"));
    await until(()=>read(w,"[...document.querySelectorAll('button:enabled')].some(b=>b.textContent.trim()==='查看')"));
    await category("查看");

    await until(()=>read(w,"document.body.innerText.includes('记忆详情')"));
    await category("返回");
    await chooseMemory("维护与导出");
    await until(()=>read(w,"document.body.innerText.includes('重建索引')"));
    await category("浏览器");
    await until(()=>read(w,"!!document.querySelector('#engine')"));
    await read(w,"document.querySelector('#engine').click()");
    await until(()=>read(w,"document.querySelectorAll('[role=option]').length===4"));
    await read(w,"[...document.querySelectorAll('[role=option]')].find(b=>b.textContent.trim()==='百度').click()");
    await until(()=>read(w,"document.querySelector('#engine').textContent.includes('百度')"));
    await category("通用");
    const settingsSize = w.getContentSize();
    for (const width of [420, 1040, 1380]) {
      w.setContentSize(width, 740);
      await until(() =>
        read(
          w,
          `innerWidth===${width} && !!document.querySelector('#theme:enabled')`,
        ),
      );
      await until(() =>
        read(
          w,
          `(()=>{
        const select=document.querySelector('#language'), row=select.closest('[data-slot=field]'), main=select.closest('main').getBoundingClientRect(),box=row.getBoundingClientRect(), control=select.getBoundingClientRect(), theme=document.querySelector('#theme').getBoundingClientRect();
        return Math.abs(box.left+box.right-main.left-main.right)<2 && Math.abs(theme.left-control.left)<1 && control.right<=box.right+1 && (innerWidth===420 ? Math.abs(control.width-box.width)<1 : control.width<box.width/2);
      })()`,
        ),
      );
    }
    w.setContentSize(...settingsSize);
    console.log("设置表单居中及响应式控件通过");
    async function popupClosed(id) {
      await until(() =>
        read(
          w,
          `document.getElementById('${id}').getAttribute('aria-expanded')==='false' && [...document.querySelectorAll('[data-slot=select-content]')].every(e=>e.hasAttribute('data-closed')&&getComputedStyle(e).pointerEvents==='none')`,
        ),
      );
    }
    for (const [lang, label, heading] of [
      ["en", "English", "anything, anytime, anywhere and anymore"],
      ["zh-CN", "简体中文", "无论何事，随时随地，更多可能"],
    ]) {
      await until(() =>
        read(w, "!!document.querySelector('#language:enabled')"),
      );
      await read(w, "document.querySelector('#language').click()");
      await until(() =>
        read(w, "document.querySelectorAll('[role=option]').length===3"),
      );
      await read(
        w,
        `[...document.querySelectorAll('[role=option]')].find(e=>e.textContent.trim()==='${label}').click()`,
      );
      await until(() =>
        read(
          chat,
          `document.documentElement.lang==='${lang}' && document.querySelector('[data-slot=empty-title]')?.textContent==='${heading}'`,
        ),
      );
      await until(() =>
        read(
          w,
          `document.documentElement.lang==='${lang}' && document.body.textContent.includes('${lang === "en" ? "Appearance" : "外观"}')`,
        ),
      );
      await popupClosed("language");
    }
    console.log("跨窗口语言切换通过");
    const theme = async (label, value) => {
      await until(() => read(w, "!!document.querySelector('#theme:enabled')"));
      await read(w, "document.querySelector('#theme').click()");
      await until(() =>
        read(w, "document.querySelectorAll('[role=option]').length===7"),
      );
      await read(
        w,
        `[...document.querySelectorAll('[role=option]')].find(e=>e.textContent.trim()==='${label}').click()`,
      );
      await until(
        async () => (await read(w, "window.settings.theme()")) === value,
      );
      const dark = require("electron").nativeTheme.shouldUseDarkColors;
      for (const win of [chat, w])
        await until(
          async () =>
            (await read(
              win,
              "document.documentElement.classList.contains('dark')",
            )) === dark,
        );
      const tokens = `["background","foreground","primary","muted-foreground","sidebar","sidebar-accent","sidebar-border","input","ring"].map(k=>getComputedStyle(document.documentElement).getPropertyValue("--"+k).trim())`;
      const palette = await read(chat, tokens);
      assert.ok(palette.every(Boolean));
      assert.deepEqual(await read(w, tokens), palette);
      assert.equal(
        JSON.parse(
          await require("node:fs/promises").readFile(
            require("node:path").join(home, "theme.json"),
            "utf8",
          ),
        ),
        value,
      );
      await popupClosed("theme");
    };
    await theme("棱光浅色", "light");
    assert.equal(require("electron").nativeTheme.shouldUseDarkColors, false);
    await theme("跟随系统", "system");
    await theme("棱光深色", "dark");
    assert.equal(require("electron").nativeTheme.shouldUseDarkColors, true);
    await assert.rejects(read(w, "window.settings.setTheme('invalid')"));
    await category("模型");
    w.setContentSize(420, 480);
    await until(() =>
      read(
        w,
        "innerWidth<=420 && !!document.querySelector('main [data-slot=scroll-area-viewport] form')",
      ),
    );
    assert.ok(
      await read(
        w,
        "document.documentElement.scrollWidth<=innerWidth && document.documentElement.scrollHeight<=innerHeight",
      ),
    );
    assert.equal(await read(w, "typeof window.chat"), "undefined");
    await read(
      w,
      `(()=>{for(const [id,value] of [["model","draft-one"],["secret","draft-test"]]){
    const input=document.getElementById(id);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,value);
    input.dispatchEvent(new Event("input",{bubbles:true}));
    }})()`,
    );
    const originalProvider=await read(w,"document.querySelector('#provider').textContent.trim()");
    async function chooseProvider(index) {
      await read(w, "document.querySelector('#provider').click()");
      await delay(300);
      await until(() =>
        read(w, "document.querySelectorAll('[role=option]').length>1"),
      );
      await read(
        w,
        `[...document.querySelectorAll('[role=option]')].find(o=>(o.textContent.trim()===${JSON.stringify(originalProvider)})===${index===0}).click()`,
      );
      await popupClosed("provider");
    }
    await chooseProvider(1);
    assert.notEqual(
      await read(w, "document.querySelector('#model').value"),
      "draft-one",
    );
    assert.equal(
      await read(w, "document.querySelector('#secret')?.value??''"),
      "",
    );
    await chooseProvider(0);
    assert.ok(
      await read(
        w,
        "document.querySelector('#model').value==='draft-one' && document.querySelector('#secret').value==='draft-test'",
      ),
    );
    assert.ok(
      await read(
        w,
        "document.querySelector('main').scrollWidth<=innerWidth && document.querySelector('button[type=submit]').disabled===false",
      ),
    );

    await read(chat, "window.chat.settings()");
    assert.equal(w, getSettings());
    await read(chat, "window.chat.browser()");
    await until(() => read(w, "!!document.querySelector('#address')"));
    assert.equal(await read(w,"document.querySelector('#engine-menu').textContent.trim()"),"百度");
    await read(w,"document.querySelector('#engine-menu').click()");
    await until(()=>read(w,"document.querySelectorAll('[role=menuitemradio]').length===4"));
    await read(w,"document.querySelectorAll('[role=menuitemradio]')[1].click()");
    await until(()=>read(w,"document.querySelector('#engine-menu').textContent.includes('谷歌')"));
    await until(()=>read(w,"!document.querySelector('[role=menuitemradio]')"));
    await read(w,"document.querySelector('[aria-label=新建工作区标签]').click()");
    await until(()=>read(w,"document.querySelectorAll('[role=menuitem]').length>=3"));
    await read(w,"document.querySelector('[role=menuitem]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");
    await until(()=>read(w,"!document.querySelector('[role=menu]')"));
    await until(() =>
      read(
        w,
        "!!document.querySelector('[data-slot=empty-icon] canvas') && document.querySelector('[data-slot=empty-title]')?.textContent==='无论何事，随时随地，更多可能'",
      ),
    );
    assert.equal(getSettings(), w);
    assert.equal(
      await read(w, "document.querySelectorAll('[role=tab]').length"),
      2,
    );
    const server = require("node:http").createServer((_req, res) => {
      res.setHeader("Content-Type", "text/html");
      res.end("<title>Workspace test</title>ok");
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const local = "http://127.0.0.1:" + server.address().port + "/";
      await read(
        w,
        `(()=>{const input=document.querySelector('#address'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'${local}');input.dispatchEvent(new Event("input",{bubbles:true}));input.form.requestSubmit()})()`,
      );
      await until(
        () =>
          w.contentView.children.length === 1 &&
          w.contentView.children[0].webContents.getTitle() === "Workspace test",
      );
      const view = w.contentView.children[0],
        pageContents = view.webContents;
      assert.equal(
        await view.webContents.executeJavaScript(
          "typeof window.settings+':'+typeof window.chat+':'+typeof require",
        ),
        "undefined:undefined:undefined",
      );
      assert.ok(view.getBounds().height > 0);
      await read(
        w,
        "document.querySelector('[aria-label=网页标签][data-sidebar=trigger]').click()",
      );
      await until(() => !view.getVisible());
      await until(() =>
        read(
          w,
          "!!document.querySelector('[aria-label=网页标签] [data-sidebar=menu-button]')",
        ),
      );
      await read(
        w,
        "document.querySelector('[aria-label=网页标签] [data-sidebar=menu-button]').click()",
      );
      await until(() => w.contentView.children[0] === view && view.getVisible());
      w.setContentSize(1040, 740);
      await until(() => view.getBounds().x > 0);
      assert.ok(view.getBounds().width + view.getBounds().x <= 1040);
      await read(w, "document.querySelector('#engine-menu').click()");
      await until(()=>!view.getVisible());
      await read(w,"document.querySelector('[role=menuitemradio]').click()");
      await until(()=>view.getVisible());
      await read(w, "document.querySelector('[aria-label=新标签页]').click()");
      await until(() =>
        read(
          w,
          "document.querySelectorAll('[role=tab]').length===2&&document.querySelectorAll('[aria-label=网页标签] [data-sidebar=menu-button]').length===2",
        ),
      );
      assert.equal(w.contentView.children.length, 0);
      await read(
        w,
        "document.querySelector('[aria-label=网页标签] [data-sidebar=menu-button]').click()",
      );
      await until(() => w.contentView.children[0] === view);
      await read(chat, "window.chat.settings()");
      await until(() =>
        read(w, "document.querySelector('#model')?.offsetWidth>0"),
      );
      assert.equal(w.contentView.children.length, 0);
      assert.equal(
        await read(w, "document.querySelector('#model').value"),
        "draft-one",
      );
      await read(w, "window.settings.command('close','web-1')");
      await until(() => pageContents.isDestroyed());
    } finally {
      server.closeAllConnections();
      server.close();
    }
    const geometry = `(()=>{const h=document.querySelector(".title-region").getBoundingClientRect();const native=navigator.windowControlsOverlay?.getTitlebarAreaRect()?.height;return [h.height, native || h.height]})()`;
    const [chatHeight, chatNative] = await read(chat, geometry);
    const [workspaceHeight, workspaceNative] = await read(w, geometry);
    await until(() =>
      read(
        w,
        `(()=>{const grip=document.querySelector('.title-region > .drag-region');return !!grip && grip.offsetWidth>0&&getComputedStyle(grip).getPropertyValue('-webkit-app-region')==='drag'&&getComputedStyle(document.querySelector('.tab-viewport')).getPropertyValue('-webkit-app-region')==='no-drag'})()`,
      ),
    );
    assert.equal(chatHeight, workspaceHeight);
    for (const [win, selector] of [
      [chat, "[aria-label=收起侧栏]"],
      [w, "[aria-label=新建工作区标签]"],
    ]) {
      const offset = await read(
        win,
        `(()=>{const r=document.querySelector("${selector}").getBoundingClientRect();return r.top+r.height/2})()`,
      );
      assert.ok(
        Math.abs(offset - chatHeight / 2) <= 1,
        JSON.stringify({ selector, offset, chatHeight }),
      );
    }
    assert.ok(
      Math.abs(chatNative - chatHeight) <= 2 &&
        Math.abs(workspaceNative - workspaceHeight) <= 2,
      JSON.stringify({
        chatHeight,
        chatNative,
        workspaceHeight,
        workspaceNative,
      }),
    );
    w.setContentSize(680, 520);
    for (let i = 0; i < 9; i++) await read(w, "window.settings.command('new')");
    await until(() =>
      read(w, "document.querySelectorAll('[role=tab]').length===2"),
    );
    await read(
      w,
      "document.querySelector('[aria-label=网页标签][data-sidebar=trigger]').click()",
    );
    await until(() =>
      read(
        w,
        "document.querySelectorAll('[aria-label=网页标签] [data-sidebar=menu-button]').length===10",
      ),
    );
    await read(
      w,
      "document.querySelector('[aria-label=网页标签] [data-sidebar=menu-button]').click()",
    );
    await until(() => read(w, "!document.querySelector('[role=dialog]')"));
    const contents = w.webContents;
    w.close();
    await until(() => !getSettings());
    assert.ok(contents.isDestroyed());
    assert.ok(!chat.isDestroyed());
    await read(
      chat,
      "window.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,key:'k'}))",
    );
    await until(() => read(chat, "!!document.querySelector('[cmdk-input]')"));
    await read(
      chat,
      "document.querySelector('[cmdk-input]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))",
    );
    await until(() => read(chat, "!document.querySelector('[cmdk-input]')"));
    await read(
      chat,
      "window.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,key:'n'}))",
    );
    await until(() =>
      read(chat, "document.activeElement.tagName==='TEXTAREA'"),
    );
    assert.equal(
      await read(chat, "window.chat.history().then(r=>r.rows.length)"),
      0,
    );
    await read(chat, "window.chat.settings()");
    await startAdding(getSettings());
    assert.notEqual(getSettings(), w);
    assert.equal(
      await read(getSettings(), "document.querySelector('#secret').value"),
      "",
    );
    getSettings().close();
    await until(() => !getSettings());
    await read(
      chat,
      "[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='终端').click()",
    );
    const shell = getSettings();
    assert.ok(shell && shell !== chat);
    await until(() =>
      read(shell, "!!document.querySelector('.xterm-helper-textarea')"),
    );
    await read(
      shell,
      "document.querySelector('.xterm-helper-textarea').focus()",
    );
    await shell.webContents.insertText("echo LYRA_KEY_551");
    for (const type of ["keyDown", "keyUp"])
      shell.webContents.sendInputEvent({ type, keyCode: "Enter" });
    await until(() =>
      read(
        shell,
        "document.querySelector('.xterm-rows').textContent.split('LYRA_KEY_551').length>=3",
      ),
    );
    const action = (label) =>
      read(shell, `document.querySelector('[aria-label="${label}"]').click()`);
    const count = (n) =>
      until(() =>
        read(shell, `document.querySelectorAll(".xterm").length===${n}`),
      );
    await action("左右分屏");
    await count(2);
    await until(() =>
      read(
        shell,
        "document.querySelectorAll('.xterm')[1].getBoundingClientRect().left>document.querySelector('.xterm').getBoundingClientRect().left",
      ),
    );
    await action("上下分屏");
    await count(3);
    await until(() =>
      read(
        shell,
        "document.querySelectorAll('.xterm')[2].getBoundingClientRect().top>document.querySelectorAll('.xterm')[1].getBoundingClientRect().top",
      ),
    );
    await until(() =>
      read(
        shell,
        "document.querySelectorAll('.xterm')[2].contains(document.activeElement)",
      ),
    );
    await shell.webContents.insertText("echo SPLIT_339");
    for (const type of ["keyDown", "keyUp"])
      shell.webContents.sendInputEvent({ type, keyCode: "Enter" });
    await until(() =>
      read(
        shell,
        "document.querySelectorAll('.xterm-rows')[2].textContent.split('SPLIT_339').length>=3",
      ),
    );
    assert.equal(
      await read(
        shell,
        "document.querySelector('.xterm-rows').textContent.includes('SPLIT_339')",
      ),
      false,
    );
    await action("关闭当前面板");
    await count(2);
    const chooseMenu = async (label) => {
      const find = `[...document.querySelectorAll('[role=menuitem]')].find(b=>b.textContent.trim()===${JSON.stringify(label)})`;
      await until(() => read(shell, "!!" + find));
      await read(shell, find + ".click()");
    };
    const original = await read(
      shell,
      "window.settings.command('state').then(s=>s.tabs[0].groups[0])",
    );
    assert.ok(original.shellName);
    assert.equal(original.shellName, original.title);
    await action("新建终端");
    await chooseMenu("CMD");
    await count(3);
    const terminalState = () => read(shell, "window.settings.command('state')");
    const afterNew = await terminalState();
    assert.equal(afterNew.tabs.length, 1);
    assert.equal(afterNew.tabs[0].groups.length, 2);
    assert.equal(afterNew.tabs[0].selected, afterNew.tabs[0].groups[1].id);
    assert.ok(
      await read(shell, "!!document.querySelector('[data-variant=floating]')"),
    );
    await read(chat, "window.chat.terminal()");
    assert.equal((await terminalState()).tabs[0].groups.length, 2);
    const pick = (name) =>
      read(
        shell,
        `[...document.querySelectorAll('[data-sidebar=menu-button]')].find(b=>b.textContent===${JSON.stringify(name)}).click()`,
      );
    await until(() =>
      read(
        shell,
        "window.settings.command('state').then(s=>s.tabs[0].groups[1].shellName==='CMD')",
      ),
    );
    await read(shell,`document.querySelector('[aria-label="操作 CMD"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,button:2,clientX:80,clientY:120}))`);
    await chooseMenu("重命名");
    await until(() =>
      read(shell, "!!document.querySelector('#terminal-name')"),
    );
    await read(
      shell,
      `(()=>{const el=document.querySelector('#terminal-name');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'构建任务');el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
    await read(
      shell,
      "document.querySelector('#terminal-name').form.requestSubmit()",
    );
    await until(() =>
      read(
        shell,
        "window.settings.command('state').then(s=>s.tabs[0].groups[1].title==='构建任务')",
      ),
    );
    await pick(original.title);
    await until(() =>
      read(
        shell,
        "[...document.querySelectorAll('.xterm')].filter(e=>e.clientWidth).length===2",
      ),
    );
    await pick("构建任务");
    await until(() =>
      read(
        shell,
        "[...document.querySelectorAll('.xterm')].filter(e=>e.clientWidth).length===1",
      ),
    );
    await until(() =>
      read(
        shell,
        "[...document.querySelectorAll('[data-slot=breadcrumb-page]')].some(e=>e.clientWidth&&e.textContent==='构建任务')",
      ),
    );
    await read(shell,`document.querySelector('[aria-label="操作 构建任务"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,button:2,clientX:80,clientY:120}))`);
    await chooseMenu("关闭终端");
    await count(2);
    await read(
      shell,
      "document.querySelectorAll('.xterm-helper-textarea')[1].focus()",
    );
    await action("关闭当前面板");
    await count(1);
    assert.ok(
      await read(
        shell,
        "document.querySelector('.xterm-rows').textContent.includes('LYRA_KEY_551')",
      ),
    );
    await read(
      shell,
      "document.querySelector('[aria-label=\"关闭 终端\"]').click()",
    );
    await until(() => !getSettings());
    await read(
      chat,
      "[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='浏览器').click()",
    );
    const standalone = getSettings();
    await until(() => read(standalone, "!!document.querySelector('#address')"));
    assert.equal(standalone.contentView.children.length, 0);
    await assert.rejects(read(standalone, "window.settings.read()"));
    await read(
      chat,
      "[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='终端').click()",
    );
    await until(() =>
      read(standalone, "!!document.querySelector('.xterm-helper-textarea')"),
    );
    const tid = await read(
      standalone,
      "window.settings.command('state').then(s=>s.active)",
    );
    assert.match(tid, /^term-/);
    const writeTerm = (text) =>
      read(
        standalone,
        `window.settings.command('write',${JSON.stringify(tid)},${JSON.stringify(text)})`,
      );
    const output = "document.querySelector('.xterm-rows').textContent";
    await writeTerm("echo LYRA_TERMINAL_441\r");
    await until(() =>
      read(standalone, output + ".split('LYRA_TERMINAL_441').length>=3"),
    );
    standalone.setSize(850, 620);
    await read(standalone, "window.settings.command('select','web-1')");
    assert.equal(await writeTerm("echo LYRA_HIDDEN_773\r"),"inactive");
    await read(standalone, `window.settings.command('select','${tid}')`);
    await until(() =>
      read(standalone, output + ".includes('LYRA_TERMINAL_441')"),
    );
    assert.equal(await read(standalone,output+".includes('LYRA_HIDDEN_773')"),false);
    await read(standalone, `window.settings.command('close','${tid}')`);
    await until(() =>
      read(
        standalone,
        "!document.querySelector('.xterm') && !!document.querySelector('#address')",
      ),
    );
    assert.ok(
      await read(
        standalone,
        "!document.querySelector('[aria-label=打开设置]')",
      ),
    );
    await read(chat, "window.chat.settings()");
    await startAdding(standalone);
    await read(
      standalone,
      `document.querySelector('[aria-label="关闭 设置"]').click()`,
    );
    await until(() =>
      read(
        standalone,
        "!!document.querySelector('#address')&&!document.querySelector('#secret')",
      ),
    );
    await read(
      standalone,
      `document.querySelector('[aria-label="关闭 新标签页"]').click()`,
    );
    await until(() => !getSettings());
    // Exercise keyboard navigation against a real, isolated runtime history.
    const first = await call("agent.session.create", {
      title: "中文甲",
      workingDir: home,
    });
    const second = await call("agent.session.create", {
      title: "中文乙",
      workingDir: home,
    });
    await read(
      chat,
      "window.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,key:'k'}))",
    );
    await until(() =>
      read(chat, "document.querySelectorAll('[cmdk-item]').length===2"),
    );
    await read(
      chat,
      "document.querySelector('[cmdk-input]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))",
    );
    await until(() =>
      read(
        chat,
        "document.querySelector('[cmdk-item][aria-selected=true]')?.textContent.includes('中文甲')",
      ),
    );
    await read(
      chat,
      "document.querySelector('[cmdk-input]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))",
    );
    await until(() => read(chat, "!!document.querySelector('[role=log]')"));
    assert.equal(
      await read(chat, "window.chat.history('中文甲').then(r=>r.rows[0].id)"),
      first.id,
    );
    assert.notEqual(first.id, second.id);
    // Feed incremental events into the isolated renderer, without a network request.
    const update = (data) =>
      chat.webContents.send("update", { sessionId: first.id, ...data });
    const part = "**重点**\n\n- 示例\n\n```js\nconst answer = 42";
    update({ running: true, turnId: "markdown-test" });
    update({ message: { id: "ui-test-user", role: "user", text: "执行测试 https://github.com/msitarzewski/agency-agents这是什么项目" } });
    await until(() =>
      read(
        chat,
        "!!document.querySelector('[data-align=end] [data-slot=bubble-content]')",
      ),
    );
    await read(
      chat,
      "document.querySelector('[data-align=end]').closest('[data-slot=message-scroller-item]').dataset.anchorTest='same'",
    );
    assert.ok(await read(chat,`(()=>{const b=document.querySelector('[data-align=end] [data-slot=bubble-content]');return b.textContent.includes('https://github.com/msitarzewski/agency-agents这是什么项目')&&b.querySelector('button')?.getAttribute('aria-label')==='https://github.com/msitarzewski/agency-agents'})()`));
    for (const [id, title] of [
      ["tool-1", "Ran shell command"],
      ["tool-2", "Read file"],
    ]) {
      update({
        messageId: id,
        step: {
          id,
          title,
          status: "completed",
          command: "",
          detail: "ok",
          paths: [],
        },
      });
    }
    update({ messageId: "markdown", reasoningDelta: "分析过程" });
    await until(() =>
      read(
        chat,
        "[...document.querySelectorAll('[data-slot=trace-collapsible-trigger]')].some(t=>t.textContent.includes('分析过程')&&t.getAttribute('aria-expanded')==='false')",
      ),
    );
    update({
      messageId: "markdown",
      step: {
        id: "a",
        title: "测试命令",
        status: "running",
        command: "echo ok",
        detail: "",
        paths: [],
      },
    });
    update({
      step: {
        id: "a",
        title: "测试命令",
        status: "completed",
        command: "echo ok",
        detail: "ok",
        paths: ["src/a.ts", "src/b.ts"],
      },
    });
    await until(() =>
      read(
        chat,
        "[...document.querySelectorAll('[data-slot=trace-title]')].filter(t=>t.textContent.includes('测试命令')).length===1 && document.body.textContent.includes('已执行')",
      ),
    );
    await until(() =>
      read(
        chat,
        `(()=>{
       const lines=[...document.querySelectorAll('[data-slot=trace-title]')].filter(t=>/运行命令|读取文件|思考过程|测试命令/.test(t.textContent));
       const trace=lines[0]?.closest('[data-slot=trace]');
       const item=trace?.closest('[data-slot=message-scroller-item]');
       if(!item||getComputedStyle(item.parentElement).rowGap!==getComputedStyle(trace).rowGap||getComputedStyle(trace.parentElement).rowGap!==getComputedStyle(trace).rowGap)return false;
       return lines.length===4 && new Set(lines.map(t=>t.closest('[data-slot=trace]'))).size===1 && lines.every(t=>t.closest('[data-slot=trace]')!==null);
    })()`,
      ),
    );
    await read(
      chat,
      "[...document.querySelectorAll('[data-slot=trace-collapsible-trigger]')].find(t=>t.textContent.includes('测试命令')).click()",
    );
    await until(() =>
      read(
        chat,
        "document.querySelector('[data-slot=code-block]')?.textContent.includes('echo ok') && document.body.textContent.includes('a.ts')",
      ),
    );
    update({
      messageId: "markdown",
      step: {
        id: "broken",
        title: "执行失败",
        status: "failed",
        paths: [],
        command: "",
        detail:
          "Error: example\n    at work (src/test.ts:42:3)\n    at run (node:internal/test:3:1)",
      },
    });
    await until(()=>read(chat,"[...document.querySelectorAll('[data-slot=trace-collapsible-trigger]')].some(t=>t.textContent.includes('执行失败'))"));
    await read(chat,"[...document.querySelectorAll('[data-slot=trace-collapsible-trigger]')].find(t=>t.textContent.includes('执行失败')).click()");
    await until(()=>read(chat,"!document.querySelector('[data-tool-detail] [data-slot=code-block]')"));
    const remaining="(v=>v.scrollHeight-v.clientHeight-v.scrollTop)(document.querySelector('[data-slot=message-scroller-viewport]'))";
    if(await read(chat,remaining+">3")){
      await read(chat,"document.querySelector('[data-slot=message-scroller-viewport]').dispatchEvent(new WheelEvent('wheel',{deltaY:-60,bubbles:true}))");
      await until(()=>read(chat,"!!document.querySelector('[aria-label=回到底部]') || "+remaining+"<=3"));
      await read(chat,"document.querySelector('[aria-label=回到底部]')?.click()");
    }
    await until(()=>read(chat,remaining+"<=3"));
    await until(() =>
      read(
        chat,
        "document.body.textContent.includes('work in src/test.ts:42') && document.body.textContent.includes('1 个框架调用帧')",
      ),
    );
    update({ messageId: "markdown", delta: part });
    await until(() =>
      read(
        chat,
        "document.querySelector('[role=log] [data-streamdown=strong]')?.textContent === '重点'",
      ),
    );
    update({
      message: {
        role: "assistant",
        id: "markdown",
        sources: [
          {
            url: "https://www.deepseek.com/",
            title: "测试标题",
            description: "测试摘要".repeat(200),
          },
        ],
        text:
          part +
          ";\n```\n\n**结束**\n\n官网是 **https://www.deepseek.com**（中文页面：[中文入口](https://www.deepseek.com/zh)）\n\n[资料说明](https://www.deepseek.com/)\n\n|用途|地址|\n|---|---|\n|首页|[官网](https://www.deepseek.com/)|\n|下载|https://www.deepseek.com/download/|\n\n`https://example.com`\n\n`src/main.ts` [README](README.md) C:/test/test.rs 圆点/点阵拼成画面",
      },
    });
    await until(() =>
      read(
        chat,
        "document.querySelectorAll('[role=log] [data-streamdown=strong]').length >= 2 && !!document.querySelector('[role=log] li') && !!document.querySelector('[role=log] [data-streamdown=code-block-body]')",
      ),
    );
    assert.equal(
      await read(
        chat,
        "getComputedStyle(document.querySelector('[data-streamdown=unordered-list]')).listStyleType",
      ),
      "disc",
    );
    assert.equal(
      await read(
        chat,
        "getComputedStyle(document.documentElement).colorScheme",
      ),
      "dark",
    );
    await assert.rejects(read(chat, "window.chat.switchModel('foreign')"));
    await until(() =>
      read(
        chat,
        "document.querySelectorAll('[role=log] [data-slot=hover-card-trigger]').length===5",
      ),
    );
    for(const name of ["src/main.ts","README.md","C:/test/test.rs"])
      await until(()=>read(chat,"!!document.querySelector('[role=log] button[aria-label=\""+name+"\"]')"));
    assert.ok(await read(chat,"!document.querySelector('[role=log] button[aria-label*=点阵]') && document.querySelector('[role=log]').textContent.includes('圆点/点阵拼成画面')"));
    const homeUrl = "https://www.deepseek.com/";
    assert.deepEqual(
      await read(
        chat,
        `Array.from(document.querySelectorAll('[role=log] [data-slot=hover-card-trigger]'),e=>e.getAttribute('aria-label'))`,
      ),
      [homeUrl, homeUrl + "zh", homeUrl, homeUrl, homeUrl + "download/"],
    );
    assert.ok(
      await read(
        chat,
        `!document.querySelector('[role=log] a[data-streamdown=link]') && document.querySelectorAll('[role=log] table [data-slot=hover-card-trigger]').length===2 && document.querySelector('[role=log] table').textContent.includes('官网')`,
      ),
    );
    assert.ok(
      await read(chat, "!!document.querySelector('[data-anchor-test=same]')"),
    );
    // Before inspecting sources the initial stream must follow unaided.
    await until(() =>
      read(
        chat,
        "(e=>e.scrollHeight-e.scrollTop-e.clientHeight<3)(document.querySelector('[data-slot=message-scroller-viewport]'))",
      ),
    );
    await delay(600);
    for (const [url, summary] of [
      [homeUrl, "测试标题测试摘要"],
      [homeUrl + "zh", homeUrl + "zh"],
    ]) {
      const citation = `document.querySelector('[role=log] [data-slot=hover-card-trigger][aria-label="${url}"]')`;
      await until(() => read(chat, "!!" + citation));
      chat.webContents.sendInputEvent({ type: "mouseMove", x: 1, y: 1 });
      await read(chat, `${citation}.scrollIntoView({block:'center'})`);
      let point;
      await until(async () => {
        const current = await read(
          chat,
          `(()=>{const e=${citation},r=e.getBoundingClientRect(),x=Math.floor(r.x+r.width/2),y=Math.floor(r.y+r.height/2);return e.contains(document.elementFromPoint(x,y))?{x,y}:null})()`,
        );
        const stable =
          current && point?.x === current.x && point?.y === current.y;
        point = current;
        return stable;
      });
      chat.webContents.sendInputEvent({
        type: "mouseMove",
        x: point.x - 2,
        y: point.y,
      });
      await delay(80);
      chat.webContents.sendInputEvent({ type: "mouseMove", ...point });
      await until(() =>
        read(
          chat,
          `document.querySelector('[data-slot=hover-card-content]')?.textContent.includes('${summary}') && document.querySelector('[data-slot=hover-card-content] a')?.href==='${url}'`,
        ),
      );
      assert.ok(await read(chat,"document.querySelector('[data-slot=hover-card-content]').getBoundingClientRect().height <= Math.min(225,innerHeight*.45+1)"));
      chat.webContents.sendInputEvent({ type: "mouseMove", x: 1, y: 1 });
      await until(() =>
        read(chat, "!document.querySelector('[data-slot=hover-card-content]')"),
      );
    }
    assert.ok(
      await read(
        chat,
        "!document.querySelector('[role=log]').textContent.includes('[blocked]') && document.querySelector('[role=log]').textContent.includes('中文入口')",
      ),
    );
    await assert.rejects(
      read(chat, "window.chat.openLink('file:///C:/invalid')"),
    );
    await assert.rejects(
      read(chat, "window.chat.openLink('https://bad@example.com')"),
    );
    const model = "test-openai-" + "long-name-".repeat(6);
    await call("agent.provider.profile.save", {
      routeId: "openai",
      profileName: "openai",
      apiKeyRef: { desktopId },
      baseUrl: "http://127.0.0.1:1",
      models: [
        { id: model, supportsReasoningEffort: true, contextWindow: 32000 },
      ],
      defaultModel: model,
      setDefault: true,
    });
    assert.equal(
      (await read(chat, "window.chat.switchModel('openai')")).current,
      "openai",
    );
    chat.webContents.send("update", { model });
    await until(() =>
      read(chat, "!!document.querySelector('[aria-label=切换模型]')"),
    );
    assert.equal(
      await read(
        chat,
        "!!document.querySelector('[data-slot=message-scroller-viewport] [data-slot=message]')",
      ),
      true,
    );
    assert.ok(
      await read(
        chat,
        "document.querySelector('[aria-label=切换模型]').disabled",
      ),
    );
    // Hover tests explicitly scroll the earlier citation into view. Resume via the real control.
    const followControl = "document.querySelector('[aria-label=回到底部]')";
    const distance =
      "(e=>e.scrollHeight-e.scrollTop-e.clientHeight)(document.querySelector('[data-slot=message-scroller-viewport]'))";
    // Only a user scroll disengages follow mode.
    if(await read(chat,distance+">=3")){
      await read(chat,"(v=>{v.dispatchEvent(new WheelEvent('wheel',{deltaY:-60,bubbles:true}));v.scrollTop=0})(document.querySelector('[data-slot=message-scroller-viewport]'))");
      await until(()=>read(chat,followControl+"?.getAttribute('aria-pressed')==='false'"));
      await read(chat,followControl+".click()");
    }
    await until(()=>read(chat,distance+"<3"));
    chat.setContentSize(420, 480);
    await until(() => read(chat, "innerWidth <= 420"));
    const vp =
      "document.querySelector('[data-slot=message-scroller-viewport]')";
    const checkWidths = async () => {
      const bad = await read(
        chat,
        `[document.documentElement,document.body,...document.querySelectorAll("main,form,[role=log],[data-slot=message-scroller-viewport],[data-slot=input-group],[data-slot=input-group-addon],[data-slot=scroll-area-viewport]")].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>[e.dataset.slot||e.tagName,e.scrollWidth,e.clientWidth])`,
      );
      assert.deepEqual(bad, []);
      const native = await read(
        chat,
        `[...document.querySelectorAll('[data-slot=message-scroller-viewport],[data-slot=scroll-area-viewport]')].filter(e=>e.offsetWidth>e.clientWidth || e.offsetHeight>e.clientHeight).map(e=>[e.dataset.slot,getComputedStyle(e).scrollbarWidth,e.offsetWidth-e.clientWidth])`,
      );
      assert.deepEqual(native, []);
    };
    await checkWidths();
    const atBottom = () =>
      read(
        chat,
        `(e=>e.clientHeight>0 && e.scrollHeight>e.clientHeight && e.scrollHeight-e.scrollTop-e.clientHeight<3)(${vp})`,
      );
    update({ messageId: "markdown", delta: "\n\n" + "longword".repeat(300) });
    await until(atBottom).catch(async (error) => {
      console.error(
        "流式视口",
        await read(
          chat,
          `(e=>[e.clientHeight,e.scrollHeight,e.scrollTop,e.dataset.scrollable,e.parentElement.clientHeight,e.textContent.includes("longword")])(${vp})`,
        ),
      );
      throw error;
    });
    await checkWidths();
    await until(() =>
      read(
        chat,
        "!!document.querySelector('[role=log] [data-slot=scroll-area-thumb]')",
      ),
    );
    const chatWheel = await read(chat,`(v=>{const b=v.getBoundingClientRect();return {x:Math.round(b.left+8),y:Math.round(b.top+b.height/2),region:getComputedStyle(v).getPropertyValue("-webkit-app-region")}})(${vp})`)
    assert.equal(chatWheel.region,"no-drag")
    const debugWheel=chat.webContents.debugger
    const attachWheel=!debugWheel.isAttached()
    if(attachWheel)debugWheel.attach("1.3")
    try {
      await debugWheel.sendCommand("Input.dispatchMouseEvent",{type:"mouseWheel",x:chatWheel.x,y:chatWheel.y,deltaY:-100000,deltaX:0})
    } finally {if(attachWheel)debugWheel.detach()}
    await until(() =>
      read(
        chat,
        `document.querySelector('[aria-label=回到底部]')?.getAttribute('aria-pressed')==='false' && ${vp}.scrollTop===0`,
      ),
    );
    update({ messageId: "markdown", delta: "\n\n新增段落" });
    await until(() => read(chat, `${vp}.textContent.includes('新增段落')`));
    assert.equal(await read(chat, `${vp}.scrollTop`), 0);
    await read(chat, "document.querySelector('[aria-label=回到底部]').click()");
    await until(atBottom);
    const beforeGrowth = await read(chat, `${vp}.scrollHeight`);
    for (let n = 0; n < 32; n++)
      update({ messageId: "markdown", delta: "\n\n流式文本" + n });
    await until(() =>
      read(
        chat,
        `${vp}.scrollHeight>${beforeGrowth} && ${vp}.textContent.includes('流式文本31')`,
      ),
    );
    await until(atBottom);
    update({ running: false, status: "completed", turnId: "markdown-test" });
    await until(() =>
      read(chat, "!!document.querySelector('[aria-label=切换模型]:enabled')"),
    );
    await read(chat, "document.querySelector('[aria-label=切换模型]').click()");
    await until(() =>
      read(
        chat,
        "!!document.querySelector('[data-slot=dropdown-menu-sub-trigger]') || !!document.querySelector('[role=menuitemradio][aria-checked=true]')",
      ),
    );
    assert.equal(
      await read(
        chat,
        "!!document.querySelector('[data-slot=dropdown-menu-sub-trigger]')?.textContent.includes('test-openai')",
      ),
      true,
    );
    // DOM .click() bypasses the hit test and can pass through an overlay.
    async function singleClick(label, previous) {
      const selector = (name) =>
        "document.querySelector('[aria-label=" + name + "]')";
      const point = await read(
        chat,
        `(() => {
        const target = ${selector(label)};
        const rect = target.getBoundingClientRect();
        const x = Math.floor(rect.x + rect.width/2), y = Math.floor(rect.y + rect.height/2);
        const hit = document.elementFromPoint(x,y);
        return { x, y, blocked: target.contains(hit) ? null : hit?.outerHTML.slice(0,160) ?? "outside" };
      })()`,
      );
      assert.equal(
        point.blocked,
        null,
        previous + " → " + label + " 被遮挡 " + point.blocked,
      );
      const { x, y } = point;
      for (const type of ["mouseMove", "mouseDown", "mouseUp"])
        chat.webContents.sendInputEvent({
          type,
          x,
          y,
          button: "left",
          clickCount: 1,
        });
      await until(() =>
        read(
          chat,
          `${selector(label)}.getAttribute("aria-expanded")==="true" && ${selector(previous)}.getAttribute("aria-expanded")!=="true"`,
        ),
      );
    }
    assert.equal(
      await read(chat, "!!document.querySelector('[aria-label=推理强度]')"),
      false,
      "推理强度应改为模型悬停二级菜单，不再单独占用按钮",
    );
    const subPt = await read(
      chat,
      `(() => {
        const el = document.querySelector('[data-slot=dropdown-menu-sub-trigger]');
        const rect = el.getBoundingClientRect();
        return { x: Math.floor(rect.x + rect.width / 2), y: Math.floor(rect.y + rect.height / 2) };
      })()`,
    );
    chat.webContents.sendInputEvent({ type: "mouseMove", x: subPt.x, y: subPt.y });
    await until(() =>
      read(
        chat,
        "!!document.querySelector('[data-slot=dropdown-menu-sub-content] [role=menuitemradio]')",
      ),
    );
    await singleClick("添加上下文", "切换模型");
    await singleClick("切换模型", "添加上下文");
    for (const type of ["keyDown", "keyUp"])
      chat.webContents.sendInputEvent({ type, keyCode: "Escape" });
    await until(() =>
      read(
        chat,
        "document.activeElement === document.querySelector('[aria-label=切换模型]') && !document.querySelector('[role=menu]')",
      ),
    );
    await checkWidths();
    const links = require("node:http").createServer((_req, res) =>
      res.end("ok"),
    );
    await new Promise((resolve) => links.listen(0, "127.0.0.1", resolve));
    try {
      const origin = "http://127.0.0.1:" + links.address().port;
      update({
        message: {
          role: "user",
          id: "url-user",
          text: origin + "/user?a=1#part",
        },
      });
      update({
        message: {
          role: "assistant",
          id: "url-assistant",
          text: "|地址|\n|---|\n|[示例](" + origin + "/table)|",
        },
      });
      const clickLink = async (path, count) => {
        await until(()=>read(chat,"!document.querySelector('[role=menuitem]')"));
        const target = origin + path;
        const button = `document.querySelector('button[aria-label="${target}"]')`;
        await until(() => read(chat, "!!" + button));
        await read(chat, button + ".click()");
        await until(()=>read(chat,"!!document.querySelector('[role=menuitem]')"));
        await read(chat,"document.querySelector('[role=menuitem]').click()");
        await until(
          () =>
            getSettings()?.contentView.children[0]?.webContents.getURL() ===
            target,
        );
        assert.equal(
          await read(
            getSettings(),
            "document.querySelectorAll('[aria-label=网页标签] [data-sidebar=menu-button]').length",
          ),
          count,
        );
      };
      await clickLink("/user?a=1#part", 1);
      const firstWindow = getSettings();
      await clickLink("/table", 2);
      await clickLink("/table", 3);
      assert.equal(firstWindow, getSettings());
      firstWindow.close();
      await until(() => !getSettings());
    } finally {
      links.closeAllConnections();
      links.close();
    }
    await read(
      chat,
      `(()=>{const t=document.querySelector("textarea");Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(t,"一行文字".repeat(1000)); t.dispatchEvent(new Event("input",{bubbles:true}))})()`,
    );
    await until(() =>
      read(chat, "document.querySelector('textarea').offsetHeight>innerHeight"),
    );
    await checkWidths();
    await until(() =>
      read(
        chat,
        "!!document.querySelector('textarea').closest('[data-slot=scroll-area]').querySelector('[data-slot=scroll-area-thumb]')",
      ),
    );
    assert.ok(
      await read(
        chat,
        "document.documentElement.scrollHeight<=innerHeight && document.querySelector('[aria-label=切换模型]').getBoundingClientRect().bottom<=innerHeight",
      ),
    );
    await read(
      chat,
      "window.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,key:'n'}))",
    );
    await until(() =>
      read(
        chat,
        "!document.querySelector('[role=log]') && !!document.querySelector('[aria-label=切换模型]')",
      ),
    );
    await checkWidths();
    await assert.rejects(
      read(chat, "window.chat.send(null,undefined,'x',['untrusted'])"),
    );
    const sent = await read(
      chat,
      "window.chat.send(null,undefined,'回退功能测试',[])",
    );
    await until(
      async () =>
        !(await call("agent.session.readWindow", { sessionId: sent.id }))
          .activeTurnId,
    );
    await read(
      chat,
      "window.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,key:'k'}))",
    );
    await until(() =>
      read(
        chat,
        "[...document.querySelectorAll('[cmdk-item]')].some(e=>e.textContent.includes('回退功能测试'))",
      ),
    );
    await read(
      chat,
      "[...document.querySelectorAll('[cmdk-item]')].find(e=>e.textContent.includes('回退功能测试')).click()",
    );
    const checkpoint =
      "document.querySelector('[aria-label=恢复到本轮开始前]')";
    await until(() => read(chat, checkpoint + "?.disabled===false"));
    await until(() =>
      read(chat, "window.chat.notifications().then(r=>r.unread>0)"),
    );
    assert.equal(
      await read(
        chat,
        "getComputedStyle(document.querySelector('[data-copyable]')).userSelect",
      ),
      "text",
    );
    await openInbox();
    await until(() =>
      read(chat, "!!document.querySelector('[role=dialog] [data-copyable]')"),
    );
    assert.ok(
      await read(
        chat,
        `(()=>{const b=document.querySelector('[role=dialog] [data-slot=badge]'),t=b?.previousElementSibling;if(!t)return false;const x=t.getBoundingClientRect(),y=b.getBoundingClientRect();return getComputedStyle(b.parentElement).alignItems==='center'&&(y.left>x.right||y.top>=x.bottom)})()`,
      ),
    );
    await read(
      chat,
      "[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent==='全部已读').click()",
    );
    await until(() =>
      read(chat, "window.chat.notifications().then(r=>!r.unread)"),
    );
    await read(
      chat,
      "[...document.querySelectorAll('[role=dialog] button')].find(b=>b.textContent.includes('查看')).click()",
    );
    await until(() => read(chat, "!document.querySelector('[role=dialog]')"));
    const editBtn = "document.querySelector('[aria-label=编辑消息]')";
    const composerText = "document.querySelector('textarea[aria-label=消息]')";
    const typeDraft = (text) =>
      read(
        chat,
        `(()=>{const e=${composerText};Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,${JSON.stringify(text)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`,
      );
    await until(() => read(chat, editBtn + "?.disabled===false"));
    const beforeRetry = await call("agent.session.readWindow", {
      sessionId: sent.id,
    });
    const retryButton = "document.querySelector('[aria-label=重新生成]')";
    await until(() => read(chat, retryButton + "?.disabled===false"));
    await read(chat, retryButton + ".click()");
    await until(async () => {
      const after = await call("agent.session.readWindow", {
        sessionId: sent.id,
      });
      return (
        !after.activeTurnId &&
        after.messages[0]?.id !== beforeRetry.messages[0].id &&
        after.messages.filter((m) => m.role === "user").length === 1
      );
    });
    await until(() => read(chat, editBtn + "?.disabled===false"));
    await typeDraft("保留草稿");
    await read(chat, editBtn + ".click()");
    await until(() => read(chat, composerText + ".value==='回退功能测试'"));
    await read(chat, "document.querySelector('[aria-label=取消编辑]').click()");
    await until(() => read(chat, composerText + ".value==='保留草稿'"));
    await read(chat, editBtn + ".click()");
    await until(() => read(chat, composerText + ".value==='回退功能测试'"));
    await typeDraft("修改后的问题");
    await checkWidths();
    await read(chat, composerText + ".form.requestSubmit()");
    await until(() =>
      read(chat, "!!document.querySelector('[role=alertdialog]')"),
    );
    await read(
      chat,
      "document.querySelector('[data-slot=alert-dialog-action]').click()",
    );
    await until(() =>
      read(
        chat,
        "document.querySelector('[data-slot=bubble-content]')?.textContent==='修改后的问题'&&" +
          composerText +
          ".value==='保留草稿'",
      ),
    );
    await until(() => read(chat, checkpoint + "?.disabled===false"));
    const snap = await call("agent.session.readWindow", { sessionId: sent.id });
    assert.deepEqual(
      snap.messages.filter((m) => m.role === "user").map((m) => m.text),
      ["修改后的问题"],
    );
    assert.ok(Number.isSafeInteger(snap.tokenEstimate));
    assert.ok(
      await read(
        chat,
        "document.querySelector('header') && [...document.querySelectorAll('header')].some(e=>/上下文|tokens/.test(e.textContent))",
      ),
    );
    await read(chat, checkpoint + ".click()");
    await until(() =>
      read(chat, "!!document.querySelector('[role=alertdialog]')"),
    );
    await read(
      chat,
      "document.querySelector('[data-slot=alert-dialog-cancel]').click()",
    );
    await until(() =>
      read(chat, "!document.querySelector('[role=alertdialog]')"),
    );
    assert.equal(
      (await call("agent.session.readWindow", { sessionId: sent.id })).messages
        .length,
      snap.messages.length,
    );
    await read(chat, checkpoint + ".click()");
    await until(() =>
      read(chat, "!!document.querySelector('[data-slot=alert-dialog-action]')"),
    );
    await read(
      chat,
      "document.querySelector('[data-slot=alert-dialog-action]').click()",
    );
    await until(() => read(chat, "!" + checkpoint));
    assert.equal(
      (await call("agent.session.readWindow", { sessionId: sent.id })).messages
        .length,
      0,
    );
    await until(() =>
      read(
        chat,
        "!!document.querySelector('[role=log] [data-slot=empty-title]')",
      ),
    );
    const fixtureFs = require("node:fs/promises"),
      join = require("node:path").join,
      fixture = join(home, "FilesFixture");
    await fixtureFs.mkdir(join(fixture, "src"), { recursive: true });
    await fixtureFs.writeFile(
      join(fixture, "src", "example.ts"),
      "const fixtureValue = 42;",
    );
    await call("agent.projects.register", { workingDir: fixture });
    await call("agent.session.create", {
      workingDir: fixture,
      title: "目录分组测试",
    });
    chat.setSize(1120, 780);
    const ready = require("node:events").once(
      chat.webContents,
      "did-finish-load",
    );
    chat.reload();
    await ready;
    const findButton = (name) =>
      "[...document.querySelectorAll('button')].find(e=>e.textContent.trim()===" +
      JSON.stringify(name) +
      ")";
    await until(() => read(chat, "!!" + findButton("FilesFixture")));
    await until(() =>
      read(
        chat,
        `!!document.querySelector('[data-sidebar=menu-sub]') && !!${findButton("目录分组测试")}?.closest('[data-sidebar=menu-sub]')`,
      ),
    );
    const projectRow = findButton("FilesFixture");
    await until(() =>
      read(
        chat,
        `[...document.querySelectorAll('[data-sidebar=header] button')].every(e=>e.scrollWidth<=e.clientWidth+1)`,
      ),
    );
    await until(() =>
      read(
        chat,
        `[...document.querySelectorAll('[data-sidebar=menu-sub] [data-sidebar=menu-action]')].every(b=>getComputedStyle(b).opacity==='0'||b.closest('li').matches(':hover,:focus-within'))`,
      ),
    );
    for (const expanded of [false, true]) {
      await read(chat, projectRow + ".querySelector('span').click()");
      await until(() =>
        read(
          chat,
          projectRow + ".getAttribute('aria-expanded')==='" + expanded + "'",
        ),
      );
      await until(() =>
        read(
          chat,
          `Boolean(${findButton("目录分组测试")}?.offsetWidth)===${expanded}`,
        ),
      );
    }
    // Clicking a project retains mouse focus even after the pointer enters a chat.
    const rowPoint = expr => read(chat,`(e=>{const r=e.getBoundingClientRect();return {x:Math.round(r.x+39),y:Math.round(r.y+r.height/2)}})(${expr})`);
    for(const expanded of [false,true]){
      const point=await rowPoint(projectRow);
      for(const type of ["mouseMove","mouseDown","mouseUp"])chat.webContents.sendInputEvent({type,...point,button:"left",clickCount:1});
      await until(()=>read(chat,projectRow+".getAttribute('aria-expanded')==='"+expanded+"'"));
      await new Promise(resolve=>setTimeout(resolve,350));
    }
    chat.webContents.sendInputEvent({type:"mouseMove",...await rowPoint(findButton("目录分组测试"))});
    await until(()=>read(chat,`[...${projectRow}.parentElement.querySelectorAll('[data-sidebar=menu-action]')].every(e=>getComputedStyle(e).opacity==="0") && getComputedStyle(document.querySelector('[aria-label="会话操作 · 目录分组测试"]')).opacity==="1"`));
    async function sessionMenu(label, item) {
      const trigger = `document.querySelector('[aria-label="${label}"]')`;
      await until(() => read(chat, "!!" + trigger));
      await read(chat, trigger + ".dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:120,clientY:240}))");
      const choice = `[...document.querySelectorAll('[role=menuitem]')].find(b=>b.textContent.trim()==='${item}')`;
      await until(() => read(chat, "!!" + choice));
      await read(chat, choice + ".click()");
      await until(() =>
        read(chat, "!document.querySelector('[role=menuitem]')"),
      );
    }
    for (const [item, text] of [
      ["项目设置", "MCP 服务"],
      ["项目任务", "项目中暂无计划"],
    ]) {
      await sessionMenu("项目操作 · FilesFixture", item);
      await until(() =>
        read(
          chat,
          `document.querySelector('[role=dialog]')?.textContent.includes('${text}')`,
        ),
      );
      await read(
        chat,
        "document.querySelector('[role=dialog] [aria-label=关闭]').click()",
      );
      await until(() => read(chat, "!document.querySelector('[role=dialog]')"));
    }
    assert.ok(Array.isArray(await read(chat, "window.chat.projectShells()")));
    await sessionMenu("会话操作 · 目录分组测试", "临时讨论计划");
    await until(() =>
      read(chat, "!!document.querySelector('[aria-label=返回原会话]')"),
    );
    await read(
      chat,
      "document.querySelector('[aria-label=返回原会话]').click()",
    );
    await until(() =>
      read(chat, "!document.querySelector('[aria-label=返回原会话]')"),
    );
    console.log("项目设置、任务与临时讨论返回通过");
    await sessionMenu("会话操作 · 目录分组测试", "重命名");
    await until(() => read(chat, "!!document.querySelector('#chat-name')"));
    await read(
      chat,
      `(()=>{const el=document.querySelector('#chat-name');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Revisit');el.dispatchEvent(new Event('input',{bubbles:true}));el.form.requestSubmit()})()`,
    );
    await until(() =>
      read(
        chat,
        "!!document.querySelector('[aria-label=\"会话操作 · Revisit\"]')",
      ),
    );
    await sessionMenu("会话操作 · Revisit", "收藏会话");
    await until(() =>
      read(
        chat,
        "!!document.querySelector('[data-sidebar=menu-sub] svg.lucide-bookmark')",
      ),
    );
    await read(chat, findButton("已收藏") + ".click()");
    await until(() =>
      read(
        chat,
        `document.querySelectorAll('[aria-label="会话操作 · Revisit"]').length===2`,
      ),
    );
    await read(chat, findButton("已收藏") + ".click()");
    await read(chat, findButton("搜索会话") + ".click()");
    const result =
      "[...document.querySelectorAll('[role=option]')].find(e=>e.textContent.includes('Revisit'))";
    await until(() => read(chat, "!!" + result));
    await read(chat, result + ".click()");
    await until(() =>
      read(
        chat,
        "!document.querySelector('[role=dialog]') && !!document.querySelector('[aria-label=项目文件]')",
      ),
    );
    await sessionMenu("会话操作 · Revisit", "取消收藏会话");
    await until(() =>
      read(
        chat,
        "!document.querySelector('[data-sidebar=menu-sub] svg.lucide-bookmark')",
      ),
    );
    await sessionMenu("会话操作 · Revisit", "归档会话");
    await until(() =>
      read(
        chat,
        "!document.querySelector('[aria-label=\"会话操作 · Revisit\"]')",
      ),
    );
    await read(chat, findButton("已归档") + ".click()");
    await until(() =>
      read(
        chat,
        `!!document.querySelector('[aria-label="恢复并打开 Revisit"]')`,
      ),
    );
    await read(chat, findButton("已归档") + ".click()");
    await read(chat, findButton("搜索会话") + ".click()");
    await until(() =>
      read(chat, result + "?.textContent.includes('恢复并打开')"),
    );
    await read(chat, result + ".click()");
    await until(() =>
      read(
        chat,
        "!!document.querySelector('[aria-label=\"会话操作 · Revisit\"]') && !document.querySelector('[role=dialog]')",
      ),
    );
    console.log("会话重命名、收藏、分类检索、取消收藏、归档和恢复通过");
    await read(
      chat,
      `document.querySelector('[aria-label="在 FilesFixture 中新建会话"]').click()`,
    );
    const fileButton = "document.querySelector('[aria-label=项目文件]')";
    await until(() => read(chat, "!!" + fileButton));
    assert.ok(
      await read(
        chat,
        "!!document.querySelector('.title-region [data-sidebar-identity]') && !!document.querySelector('.title-region [data-sidebar=trigger]')",
      ),
    );
    await read(chat, fileButton + ".click()");
    await until(
      () => getSettings() && read(getSettings(), "!!" + findButton("src")),
    );
    const filesWindow = getSettings();
    assert.ok(
      await read(
        filesWindow,
        "!!document.querySelector('main header [data-sidebar-identity]') && !!document.querySelector('.title-region [aria-label=刷新目录]') && !document.querySelector('[data-slot=sidebar-inner]').textContent.includes('FilesFixture')",
      ),
    );
    await read(filesWindow, findButton("src") + ".click()");
    await until(() => read(filesWindow, "!!" + findButton("example.ts")));
    await read(filesWindow, findButton("example.ts") + ".click()");
    await until(() =>
      read(filesWindow, "document.body.textContent.includes('fixtureValue')"),
    );
    await read(chat, fileButton + ".click()");
    await until(() =>
      read(filesWindow, "document.querySelectorAll('[role=tablist][aria-label=工作区标签] [role=tab]').length===1"),
    );
    assert.equal(filesWindow, getSettings());
    assert.ok(
      await read(
        filesWindow,
        "!!document.querySelector('[data-sidebar=menu-sub] [aria-current=page]') && document.querySelector('[data-slot=breadcrumb-page]').textContent==='example.ts'",
      ),
    );
    assert.ok(
      await read(
        filesWindow,
        "!!document.querySelector('main header [data-sidebar-identity]') && !document.querySelector('[data-slot=code-block-header]')",
      ),
    );
    await fixtureFs.writeFile(
      join(fixture, "src", "example.ts"),
      "const fixtureValue = 99;",
    );
    await read(
      filesWindow,
      "document.querySelector('[aria-label=刷新目录]').click()",
    );
    await until(() =>
      read(
        filesWindow,
        "document.querySelector('.cm-content[aria-label=\"src/example.ts\"]')?.textContent.includes('99') && !!document.querySelector('[data-sidebar=menu-sub] [aria-current=page]')",
      ),
    );
    const toggleFiles =
      "document.querySelector('[aria-label=项目文件列表]').click()";
    await read(filesWindow, toggleFiles);
    await until(() =>
      read(
        filesWindow,
        "!!document.querySelector('[data-variant=floating][data-state=collapsed]')",
      ),
    );
    await read(filesWindow, toggleFiles);
    await until(() =>
      read(
        filesWindow,
        "!!document.querySelector('[data-variant=floating][data-state=expanded] [aria-current=page]')",
      ),
    );
    // Two mounted pages must not respond to one sidebar shortcut.
    const projectTab = await read(
      filesWindow,
      "window.settings.command('state').then(s=>s.active)",
    );
    await read(chat, "window.chat.settings()");
    const visiblePage =
      "[...document.querySelectorAll('[data-slot=breadcrumb-page]')].find(e=>e.getClientRects().length)?.textContent";
    await until(() => read(filesWindow, visiblePage + "==='模型'"));
    const sidebarKey =
      "document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'b',ctrlKey:true,bubbles:true,cancelable:true}))";
    await read(filesWindow, sidebarKey);
    await until(() =>
      read(
        filesWindow,
        "document.querySelectorAll('[data-variant=floating][data-state=collapsed]').length===1",
      ),
    );
    assert.ok(
      await read(
        filesWindow,
        "!!document.querySelector('[data-state=expanded] [data-sidebar=menu-sub] [aria-current=page]')",
      ),
    );
    await read(filesWindow, sidebarKey);
    await read(
      filesWindow,
      "window.settings.command('select'," + JSON.stringify(projectTab) + ")",
    );
    await until(() => read(filesWindow, visiblePage + "==='example.ts'"));
    await read(filesWindow, "window.settings.command('close','settings')");
    filesWindow.setSize(540, 620);
    await until(() =>
      read(
        filesWindow,
        "matchMedia('(max-width: 767px)').matches && !document.querySelector('[data-variant=floating]')",
      ),
    );
    await read(filesWindow, toggleFiles);
    await until(() =>
      read(
        filesWindow,
        "!!document.querySelector('[role=dialog]') && !!" + findButton("src"),
      ),
    );
    await read(filesWindow, findButton("src") + ".click()");
    await until(() => read(filesWindow, "!!" + "[...document.querySelectorAll('[role=dialog] button')].find(e=>e.textContent.trim()==='example.ts')"));
    await read(filesWindow, "[...document.querySelectorAll('[role=dialog] button')].find(e=>e.textContent.trim()==='example.ts')" + ".click()");
    await until(() =>
      read(
        filesWindow,
        "!document.querySelector('[role=dialog]') && document.body.textContent.includes('fixtureValue')",
      ),
    );
    await read(chat, findButton("文件管理") + ".click()");
    const manageReady =
      "!!document.querySelector('[aria-label=目录操作]:not(:disabled)')";
    await until(() => read(filesWindow, manageReady));
    const columns =
      "(()=>{const g=document.querySelector('[data-slot=item-group].grid');return g?getComputedStyle(g).gridTemplateColumns.split(' ').filter(x=>x!=='0px').length:0})()";
    await until(() => read(filesWindow, columns + "===1"));
    filesWindow.setContentSize(1380, 740);
    await until(() => read(filesWindow, columns + ">=3"));
    await until(() =>
      read(
        filesWindow,
        "!!document.querySelector('[data-slot=tabs-list][aria-label=工作区标签]') && [...document.querySelectorAll('[data-slot=sidebar-inner]')].some(e=>e.offsetWidth && e.getBoundingClientRect().left>=0)",
      ),
    );
    const spacing = await read(
      filesWindow,
      `(()=>{const s=[...document.querySelectorAll('[data-slot=sidebar-inner]')].find(e=>e.offsetWidth).getBoundingClientRect(),t=document.querySelector('[data-slot=tabs-list][aria-label=工作区标签]').getBoundingClientRect();return [s.top-t.bottom,s.left,innerHeight-s.bottom]})()`,
    );
    console.log(
      "文件网格列数和侧栏上左下间距",
      await read(filesWindow, columns),
      spacing,
    );
    assert.ok(
      Math.max(...spacing) - Math.min(...spacing) <= 1,
      JSON.stringify(spacing),
    );
    const state = await read(filesWindow, "window.settings.command('state')");
    assert.equal(state.tabs.find((t) => t.id === state.active).kind, "manager");
    await read(chat, "window.chat.browser()");
    const browserId = await read(
      filesWindow,
      "window.settings.command('state').then(s=>s.active)",
    );
    const selectWorkspace = async (tab) => {
      await read(
        filesWindow,
        "window.settings.command('select'," + JSON.stringify(tab) + ")",
      );
      await delay(160);
    };
    const errors = [];
    filesWindow.webContents.on("console-message", (e) => {
      if (/Panel constraints|Uncaught Error|Layout not found/i.test(e.message))
        errors.push(e.message);
    });
    for (const tab of [state.active, projectTab, browserId, state.active]) {
      await selectWorkspace(tab);
      for (const width of [540, 767, 830, 1040, 768, 640, 900]) {
        filesWindow.setSize(width, 740);
        await delay(90);
        assert.ok(
          await read(
            filesWindow,
            "!!document.querySelector('[role=tab][aria-selected=true]') && !document.body.textContent.includes('标签页加载失败')",
          ),
        );
      }
      if (tab === projectTab)
        await until(() => read(filesWindow, visiblePage + "==='example.ts'"));
    }
    assert.deepEqual(errors, []);
    await until(() => read(filesWindow, manageReady));
    console.log("后台分屏跨断点、切换与预览保留通过");
    await read(
      filesWindow,
      "document.querySelector('[aria-label=新建]').click()",
    );
    await until(() =>
      read(filesWindow, "!!document.querySelector('[role=menuitem]')"),
    );
    await read(
      filesWindow,
      "document.querySelector('[role=menuitem]').click()",
    );
    await until(() =>
      read(filesWindow, "!!document.querySelector('[role=dialog] input')"),
    );
    await read(
      filesWindow,
      "document.querySelector('[role=dialog] [data-slot=dialog-close]').click()",
    );
    await read(
      filesWindow,
      "window.settings.command('close'," + JSON.stringify(state.active) + ")",
    );
    await until(() =>
      read(filesWindow, "!document.querySelector('[aria-label=目录操作]')"),
    );
    console.log("文件管理标签、新建入口、取消及关闭通过");
    console.log("项目文件树、代码预览和标签复用通过");
    console.log(
      "窗口生命周期、搜索、官方消息组合、流式渲染、模型菜单和附件边界通过",
    );
    app.quit();
  } catch (error) {
    console.error(error);
    getSettings()?.destroy();
    chat.destroy();
    app.exit(1);
  }
};
