const {app} = require("electron");
const {render,publicIP}=require("./reader-host.cjs");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const home=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"lyra-reader-test-"));
app.setPath("userData",home);
process.on("exit",()=>{try {fs.rmSync(home,{recursive:true,force:true})} catch {}});
app.whenReady().then(async()=>{
  if(process.env.LYRA_READER_REPLAY){
    await Promise.all(["youtube.com","www.youtube.com"].map(async host=>{
      const start=Date.now();
      try{
        const r=await render({url:"https://"+host+"/watch?v=lIAGa9Igvu0",timeoutMs:15000});
        console.log(host,Date.now()-start,r.title,r.bodyText.slice(0,110));
        assert.match(r.title,/Intelligence Age/i);
      }catch(e){console.log(host,Date.now()-start,e.message);throw e}
    }));
  }
  const {WebContentsView,session}=require("electron");
  const ses=session.fromPartition("fixture-ref");
  ses.protocol.handle("https",()=>new Response("<main><h1>Document marker</h1><button>Example</button></main>",{headers:{"content-type":"text/html"}}));
  const view=new WebContentsView({webPreferences:{session:ses,sandbox:true}});
  view.setBounds({x:0,y:0,width:800,height:600});
  const tab={id:"web-4",kind:"browser",view,url:"https://fixture.invalid/"};
  const agent=require("./workspace-agent.cjs").attach({tabs:new Map([[tab.id,tab]]),active:()=>tab.id,disposed:()=>false,pending:()=>false});
  try{
    await view.webContents.loadURL(tab.url);
    const tabId=agent.citationId(tab);
    for(const op of ["map","read"]){
      const result=await agent.operate("lyraLumen."+op,{tabId});
      assert.notEqual(result.ok,false,JSON.stringify(result).slice(0,240));
      assert.match(JSON.stringify(result),/Example|Document marker/);
    }
    console.log("Citation map and read passed");
  }finally{view.webContents.close();ses.protocol.unhandle("https")}
  for(const address of ["127.0.0.1","192.168.0.2","169.254.169.254","::1","::ffff:127.0.0.1"])
    assert.equal(publicIP({address,family:require("node:net").isIP(address)}),false);
  await assert.rejects(render({url:"file:///test"}));
  await assert.rejects(render({url:"http://127.0.0.1/",timeoutMs:2000}));
  const test=await render({url:"https://fixture.invalid/",waitText:"ready",timeoutMs:6000},
    async()=>new Response('<body><script>setTimeout(()=>document.body.innerText="ready "+typeof require,200)</script></body>',
      {headers:{"content-type":"text/html"}}));
  assert.equal(test.bodyText,"ready undefined");
  await assert.rejects(render({url:"http://127.0.0.1/",timeoutMs:2000}));
  assert.equal(test.designReference, undefined);
  const sample = await render({url:"https://fixture.invalid/",includeDesignReference:true,targetSelector:"main"},
    async()=>new Response('<button>Outside</button><main><button style="color:rgb(1,2,3)">Save</button></main>',
      {headers:{"content-type":"text/html"}}));
  assert.equal(sample.designReference.status,"ok");
  assert.deepEqual(sample.designReference.components.buttons.map(b=>b.text),["Save"]);
  assert.ok(sample.designReference.tokens.colors.some(t=>t.value==="rgb(1, 2, 3)"));
  console.log("Isolated JS rendering, no Node, local network and file denial passed.");
}).then(()=>app.exit(0),err=>{console.error(err);app.exit(1)});
