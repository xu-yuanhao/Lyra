// Public document rendering has no access to workspace cookies, browser tabs or preload.
const { lookup } = require("node:dns/promises");
const { BlockList } = require("node:net");
const available = [];
let next = 0;
const denied = new BlockList();
for (const range of [
  "0.0.0.0/8","10.0.0.0/8","100.64.0.0/10","127.0.0.0/8","169.254.0.0/16",
  "172.16.0.0/12","192.0.0.0/24","192.0.2.0/24","192.88.99.0/24","192.168.0.0/16",
  "198.18.0.0/15","198.51.100.0/24","203.0.113.0/24","224.0.0.0/3",
  "2001::/23","2001:db8::/32","2002::/16","3fff::/20"
]) {
  const [ip, bits] = range.split("/");
  denied.addSubnet(ip, Number(bits), ip.includes(":") ? "ipv6" : "ipv4");
}
function publicIP({address, family}) {
  if (family === 6 && !/^[23]/.test(address)) return false;
  return !denied.check(address, family === 6 ? "ipv6" : "ipv4");
}
function check(raw) {
  const url = new URL(raw);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.port)
    throw Error("Only standard public web URLs can be rendered.");
  return url;
}
async function load(url, signal, budget) {
  const records = await lookup(url.hostname.replace(/^\[|\]$/g,""), {all:true});
  if (!records.length || !records.every(publicIP)) throw Error("Private network blocked.");
  const record = records.find(a => a.family === 4) || records[0];
  const transport = url.protocol === "https:" ? require("node:https") : require("node:http");
  return new Promise((resolve,reject) => {
    const req = transport.get(url, {
      signal, agent:false, family:record.family, autoSelectFamily:false,
      lookup:(_, opts, done) => opts.all ? done(null,[record]) : done(null,record.address,record.family),
      headers:{"Accept-Encoding":"identity","User-Agent":"Lyra Reader"},
    }, res => {
      const parts = [];
      res.on("error",reject);
      res.on("data", chunk => {
        budget.bytes -= chunk.length;
        if (budget.bytes < 0) res.destroy(Error("Reader size limit exceeded."));
        else parts.push(chunk);
      });
      res.on("end", () => {
        try {
          const headers = new Headers();
          for (const key of ["content-type","location","content-security-policy","x-content-type-options","access-control-allow-origin"])
            if (res.headers[key]) headers.set(key,res.headers[key]);
          resolve(new Response([204,205,304].includes(res.statusCode) ? null : Buffer.concat(parts),
            {status:res.statusCode,headers}));
        } catch (e) { reject(e); }
      });
    });
    req.on("error",reject);
  });
}
// Public oEmbed metadata. Send only the canonical media ID, never tracking or access parameters.
async function mediaSummary(url,fetchPage,signal,budget){
  let endpoint,canonical;
  if(["youtube.com","www.youtube.com","m.youtube.com","youtu.be"].includes(url.hostname)){
    const id=url.hostname==="youtu.be"?url.pathname.slice(1):url.pathname==="/watch"?url.searchParams.get("v"):url.pathname.match(/^\/(?:shorts|embed)\/([\w-]+)$/)?.[1];
    if(!id||!/^[-\w]{11}$/.test(id))return;
    canonical="https://www.youtube.com/watch?v="+id;
    endpoint="https://www.youtube.com/oembed";
  }else if(["vimeo.com","www.vimeo.com"].includes(url.hostname)&&/^\/\d+$/.test(url.pathname)){
    canonical="https://vimeo.com"+url.pathname;
    endpoint="https://vimeo.com/api/oembed.json";
  }else return;
  if(--budget.requests<0)return;
  const response=await fetchPage(check(endpoint+"?format=json&url="+encodeURIComponent(canonical)),signal,budget);
  if(!response.ok)return;
  const data=await response.json();
  if(data.type!=="video"||typeof data.title!=="string"||!data.title.trim())return;
  const title=data.title.trim().slice(0,512);
  const author=typeof data.author_name==="string"?data.author_name.slice(0,256):"";
  const bodyText="Video metadata only (oEmbed). No transcript or playback verified. Title: "+title+"\nPublisher: "+author;
  const html="<p>"+bodyText.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")+"</p>";
  return {title,bodyText,html,ok:true,finalUrl:url.href};
}
async function render(p, fetchPage = load) {
  const { session, WebContentsView } = require("electron");
  const { setTimeout: delay } = require("node:timers/promises");
  const url = check(p.url);
  if (p.tabId || p.browserMode === "activeTab")
    throw Error("Use browser_read for an existing workspace tab.");
  const timeout = Math.min(120000,Math.max(250, Number(p.timeoutMs) || 15000));
  const budget = {bytes: 12*1024*1024, requests: 100};
  if (!available.length && next >= 4) throw Error("All reader slots are busy.");
  const slot = available.pop() ?? ++next;
  const ses = session.fromPartition("lyra-reader-"+slot, {cache:false});
  const stop = new AbortController();
  let view, timer;
  try {
    ses.setPermissionRequestHandler((_,__,answer)=>answer(false));
    ses.setPermissionCheckHandler(()=>false);
    ses.on("will-download",e=>e.preventDefault());
    ses.webRequest.onBeforeRequest((d,done)=>done({cancel:
      !["mainFrame","script","stylesheet","xhr","fetch"].includes(d.resourceType) ||
      d.method !== "GET" || !/^https?:/.test(d.url)}));
    for (const scheme of ["https","http"]) ses.protocol.handle(scheme, async req => {
      try {
        if (req.method !== "GET" || --budget.requests < 0) return Response.error();
        return await fetchPage(check(req.url),stop.signal,budget);
      } catch { return Response.error(); }
    });
    view = new WebContentsView({webPreferences:{session:ses, sandbox:true, contextIsolation:true,
      nodeIntegration:false, webSecurity:true, backgroundThrottling:false}});
    const w = view.webContents;
    if (p.includeDesignReference) view.setBounds({x:0,y:0,width:1280,height:800});
    w.setAudioMuted(true);
    w.setWindowOpenHandler(()=>({action:"deny"}));
    const read = async () => {
      if(!p.waitText&&!p.waitForSelector&&!p.targetSelector&&!p.includeDesignReference){
        const summary=await mediaSummary(url,fetchPage,AbortSignal.any([stop.signal,AbortSignal.timeout(Math.min(4000,Math.floor(timeout/3)))]),budget).catch(()=>null);
        if(summary)return summary;
      }
      // A usable DOM can precede load by many seconds on media-heavy sites.
      await new Promise((resolve,reject)=>{
        w.once("dom-ready",resolve);
        w.loadURL(url.href).then(resolve,reject);
      });
      const args = JSON.stringify([p.waitForSelector||p.targetSelector||"",p.waitText||"",p.targetSelector||""]);
      let last="",stable=0;
      const started=Date.now();
      const allowSummary=!p.waitText&&!p.targetSelector&&!p.waitForSelector&&!p.includeDesignReference;
      for (;;) {
        const state = await w.executeJavaScriptInIsolatedWorld(1001,[{code:
          "(([wait,text,target])=>{const root=target?document.querySelector(target):document.body;"+
          "const s=root?.innerText||'';return (wait&&!document.querySelector(wait))||!s.includes(text)?null:s.length})("+args+")"}]);
        if(!state && allowSummary && Date.now()-started>=Math.min(3500,timeout*0.55)){
          const summary=await w.executeJavaScriptInIsolatedWorld(1001,[{code:`(()=>{
            const meta=k=>document.querySelector('meta[property="'+k+'"],meta[name="'+k+'"]')?.content?.trim();
            const title=(meta("og:title")||document.title||"").slice(0,512);
            const description=(meta("og:description")||meta("description")||"").slice(0,4096);
            if(!title||!description||description===title||!meta("og:title"))return null;
            const bodyText="Page metadata only (body unavailable): "+title+" — "+description;
            const el=document.createElement("p");el.textContent=bodyText;
            return {title,bodyText,html:el.outerHTML};
          })()`}]);
          if(summary)return {...summary,finalUrl:check(w.getURL()).href,ok:true};
        }
        if (state && state===last) stable++; else stable=0;
        if (stable>=2 && (state>180 || stable>=8) || (state && Date.now()-started>=Math.min(5000,timeout*0.7))) break;
        last=state;
        await delay(120,undefined,{signal:stop.signal});
      }
      const page = await w.executeJavaScriptInIsolatedWorld(1001,[{code:
        "((s)=>{const root=s?document.querySelector(s):document.body;return {title:document.title.slice(0,512),bodyText:root.innerText.slice(0,180000),html:root.outerHTML.slice(0,500000)}})("+JSON.stringify(p.targetSelector||"")+")"}]);
      if (p.includeDesignReference) {
        const limit = Math.min(3000, Math.max(50, Number(p.maxDesignElements) || 1200));
        const args = JSON.stringify([p.targetSelector || "", limit]);
        page.designReference = await w.executeJavaScriptInIsolatedWorld(1001, [{
          code: "(" + sampleDesign.toString() + ")(..." + args + ")"
        }]);
      }
      return {...page,finalUrl:check(w.getURL()).href,ok:true};
    };
    return await Promise.race([read(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error("Rendered document timed out.")),timeout);
    })]);
  } finally {
    clearTimeout(timer);
    stop.abort();
    if (view && !view.webContents.isDestroyed()) view.webContents.close();
    for (const scheme of ["https","http"]) ses.protocol.unhandle(scheme);
    ses.webRequest.onBeforeRequest(null);
    ses.removeAllListeners("will-download");
    await ses.clearStorageData();
    available.push(slot);
  }
}
module.exports = {render,publicIP};
// Serialized into the isolated reader world. No page scripts or host APIs needed.
function sampleDesign(selector, limit) {
  const root = selector ? document.querySelector(selector) : document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  const frequencies = new Map();
  const sections = [], assets = { images: [] };
  const components = { buttons: [], inputs: [], navItems: [], cards: [] };
  function count(key, value) {
    if (!value || value === "none" || value === "rgba(0, 0, 0, 0)") return;
    if (!frequencies.has(key)) frequencies.set(key, new Map());
    const map = frequencies.get(key);
    value = value.slice(0, 128);
    map.set(value, (map.get(value) || 0) + 1);
  }
  let element = root;
  for (let i = 0; element && i < limit; i++, element = walker.nextNode()) {
    const {x,y,width,height} = element.getBoundingClientRect();
    if (!width || !height) continue;
    const s = getComputedStyle(element);
    if (s.visibility !== "visible" || s.opacity === "0") continue;
    count("colors", s.color);
    count("colors", s.backgroundColor);
    count("fontSizes", s.fontSize);
    count("fontFamilies", s.fontFamily);
    count("fontWeights", s.fontWeight);
    count("radius", s.borderRadius);
    count("shadow", s.boxShadow);
    for (const v of [s.paddingTop,s.paddingLeft,s.rowGap,s.columnGap])
      if (v !== "0px" && v !== "normal") count("spacing", v);
    const tag = element.localName;
    const bounds = {x,y,width,height};
    if (tag === "img" && assets.images.length < 6 && /^https?:/.test(element.src)) {
      const url = new URL(element.src);
      assets.images.push({url:(url.origin + url.pathname).slice(0,256), bounds,
        alt:element.alt.slice(0,80),naturalWidth:element.naturalWidth,naturalHeight:element.naturalHeight});
    }
    const group = element.matches("button,[role=button]") ? components.buttons :
      element.matches("input,select,textarea") ? components.inputs :
      element.matches("nav a") ? components.navItems :
      element.matches("article") ? components.cards : null;
    const section = element === root || element.matches("main,section,header,footer,nav,aside");
    if (!section && !group) continue;
    const sample = {tag, selector:element.id ? "#" + CSS.escape(element.id).slice(0,100) : tag,
      bounds, text:(element.getAttribute("aria-label") || element.firstChild?.nodeValue || "").trim().slice(0,80)};
    if (section && sections.length < 8) sections.push({...sample,areaRatio:width*height/Math.max(1,innerWidth*innerHeight)});
    if (group && group.length < 4) group.push({...sample,style:{
      backgroundColor:s.backgroundColor,color:s.color,fontSize:s.fontSize,fontWeight:s.fontWeight,
      borderRadius:{topLeft:s.borderTopLeftRadius},
      padding:{top:s.paddingTop,right:s.paddingRight,bottom:s.paddingBottom,left:s.paddingLeft}}});
  }
  const tokens = Object.fromEntries(Array.from(frequencies, ([key,map]) =>
    [key,Array.from(map, ([value,count])=>({value,count})).sort((a,b)=>b.count-a.count).slice(0,10)]));
  return {status:sections.length ? "ok" : "degraded", viewport:{width:innerWidth,height:innerHeight,deviceScaleFactor:devicePixelRatio},
    tokens,sections,components,assets};
}
