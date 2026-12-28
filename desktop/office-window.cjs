const fs = require("node:fs/promises"),
  path = require("node:path"),
  assert = require("node:assert/strict"),
  delay = require("node:timers/promises").setTimeout;
const mod = require("./workspace.cjs"),
  create = mod.workspace;
let workspace;
mod.workspace = (...args) => (workspace = create(...args));
require.cache[require.resolve("./window-test.cjs")] = {
  exports: async ({ chat, getSettings, app, home }) => {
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

      const root = path.join(home, "docs");
      await fs.mkdir(root);
      const samples = require("./office/dist/office.test-fixtures.cjs");
      const files = {
        "test.docx": samples.helloDocx,
        "test.xlsx": samples.helloSheet,
        "test.pptx": samples.helloDeck,
      };
      for (const [name, build] of Object.entries(files))
        await fs.writeFile(path.join(root, name), build());
      const input = (s) => chat.webContents.executeJavaScript(s);
      await until(() => input("!!document.querySelector('textarea')"), "input");
      await input(
        "(()=>{const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFAAH/VscvDQAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0))],'test.png',{type:'image/png'}));document.querySelector('textarea').dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))})()",
      );
      await until(
        () =>
          input(
            "document.body.innerText.includes('.png')||!!document.querySelector('[aria-label*=png]')",
          ),
        "paste",
      );
      await input("(()=>{const dt=new DataTransfer();dt.setData('text/plain','sample text');document.querySelector('form [contenteditable=true]').dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))})()");
      await until(()=>input("document.querySelector('form [contenteditable=true]').textContent.includes('sample text')"),"text paste");
      console.log("PNG and text pasted");
      await input("window.chat.settings()");
      await until(
        () => getSettings() && !getSettings().webContents.isLoading(),
        "window",
      );
      getSettings().webContents.on("console-message", (_, e) =>
        console.log(e.message),
      );
      workspace.open("files", root);
      for (const name of Object.keys(files)) {
        await click(name);
        await until(()=>read("document.querySelector('[role=tab][aria-selected=true]')?.textContent.includes("+JSON.stringify(name)+")"),name+" selected");
        await until(
          () =>
            read(
              "!![...document.querySelectorAll('main canvas')].some(e=>e.offsetWidth) && !document.querySelector('[data-slot=spinner]')",
            ),
          name,
        );
        assert.equal(
          await read("document.body.innerText.includes('无法预览')"),
          false,
        );
        console.log("canvas", name);
        await click("编辑文件");
        await until(
          () => read("!!document.querySelector('#office-value')"),
          name + " edit",
        );
        await read(
          "(()=>{let el=document.querySelector('#office-value');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Updated');el.dispatchEvent(new Event('input',{bubbles:true}))})()",
        );
        await click("保存");
        await until(
          () =>
            read(
              "!document.querySelector('#office-value') && !![...document.querySelectorAll('main canvas')].some(e=>e.offsetWidth)",
            ),
          "save",
        );
        const ext = name.split(".")[1],
          type = ext[0].toUpperCase() + ext.slice(1);
        const doc = await require("./office/dist/" + ext + ".cjs")[
          "read" + type + "File"
        ](path.join(root, name));
        assert.ok(JSON.stringify(doc).includes("Updated"));
        console.log("saved", name);
      }
      app.exit(0);
    } catch (e) {
      console.error(
        e,
        getSettings() &&
          (await getSettings().webContents.executeJavaScript(
            "document.body.innerText.slice(-200)",
          )),
      );
      app.exit(1);
    }
  },
};
process.argv.push("--self-test");
require("./main.cjs");
