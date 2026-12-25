const assert = require("node:assert/strict");
const electron = require("electron");
require.cache[require.resolve("./window-test.cjs")] = {
  exports: async ({ app, home, getSettings, chat }) => {
    const timer=setTimeout(()=>app.exit(1),30000);
    const dialogs=electron.dialog;
    const prompt=dialogs.showMessageBox;
    try {
      const store=require("./protected-values.cjs").create(home,electron.safeStorage);
      const [entry]=await store.manage({action:"save",label:"Test",value:"test-only-secret"});
      const s=electron.session.fromPartition("persist:lyra-browsing");
      s.protocol.handle("https",()=>new Response('<input type="password" autofocus>',{headers:{"Content-Type":"text/html"}}));
      await chat.webContents.executeJavaScript("window.chat.browser()");
      const win=getSettings();
      while(win.webContents.isLoading())await new Promise(r=>setTimeout(r,50));
      const cmd=(action,value)=>win.webContents.executeJavaScript(`(async()=>{const a=window.settings;const {active}=await a.command("state");return a.command(${JSON.stringify(action)},active,${JSON.stringify(value)})})()`);
      const url="https://lyra-test.invalid/";
      await cmd("navigate",url);
      const wc=win.contentView.children[0].webContents;
      while(wc.isLoading()||wc.getURL()!==url)await new Promise(r=>setTimeout(r,50));
      await cmd("manual-start",url);
      const [item]=await cmd("site-values",{url});
      assert.equal(item.id,entry.id);
      assert.equal(item.value,undefined);
      await wc.executeJavaScript('document.querySelector("input").focus();void 0');
      const read=()=>wc.executeJavaScript('document.querySelector("input").value.length');
      dialogs.showMessageBox=async()=>({response:0});
      await cmd("site-fill",{id:item.id,url});
      assert.equal(await read(),0);
      dialogs.showMessageBox=async options=>{assert.ok(options.detail.includes("https://lyra-test.invalid"));return {response:1}};
      await cmd("site-fill",{id:item.id,url});
      assert.equal(await read(),16);
      await cmd("manual-end",url);
      await assert.rejects(cmd("site-fill",{id:item.id,url}));
      console.log("Isolated HTTPS page: cancel, confirm, password fill, post-handoff rejection passed");
      app.quit();
    }catch(e){console.error(e);app.exit(1)}
    finally{clearTimeout(timer);dialogs.showMessageBox=prompt}
  },
};
process.argv.push("--self-test");
require("./main.cjs");
