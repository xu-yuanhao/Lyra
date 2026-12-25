"use strict";
const {randomUUID}=require("node:crypto");
const id=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pid=s=>typeof s==="string"&&s.startsWith("project-")&&id.test(s.slice(8));
const sources={
 claude:{skills:[".claude/skills"],mcp:[".mcp.json"]},cursor:{skills:[".cursor/skills"],mcp:[".cursor/mcp.json"]},
 codex:{skills:[".agents/skills"],mcp:[".codex/config.toml"]},opencode:{skills:[".opencode/skill",".opencode/skills"],mcp:["opencode.json","opencode.jsonc"]},
 zed:{skills:[".agents/skills"],mcp:[".zed/settings.json"]}
};
const owns=(o,k)=>Object.hasOwn(o,k);
const denied=()=>({kind:"error"});
function row(value,source){
 if(!value||typeof value.id!=="string"||!id.test(value.id)||!["ready","saved","conflict"].includes(value.status)||typeof value.label!=="string")throw Error();
 const conf=sources[source];
 if(value.kind==="skill"){
   const parts=value.label.split("/"),leaf=parts.pop(),slug=parts.pop();
   if(leaf!=="SKILL.md"||!slug||!/^[a-z][a-z0-9_-]{0,47}$/.test(slug)||!conf.skills.includes(parts.join("/")))throw Error();
 }else if(value.kind!=="mcpFile"||!conf.mcp.includes(value.label))throw Error();
 return {id:value.id,kind:value.kind,label:value.label,status:value.status};
}
function createDotImportsHandler({call}){
 const byOwner=new WeakMap();
 const current=c=>c?.owner&&typeof c.isCurrent==="function"&&c.isCurrent();
 return async (req,c)=>{
   try{
     if(!current(c)||!req||Array.isArray(req)||typeof req!=="object")return denied();
     const keys={status:["action"],preview:["action","projectId","sourceId"],cancel:["action","ticket"],commit:["action","ticket","itemIds"]};
     if(!owns(keys,req.action)||Object.keys(req).length!==keys[req.action].length||!keys[req.action].every(k=>owns(req,k)))return denied();
     if(req.action==="status"){
       const cap=await call("agent.import.scopedReviewStatus",{}).catch(()=>null);
       if(!current(c))return denied();if(cap?.scopedReviewVersion!==1)return {kind:"unavailable"};
       const result=await call("agent.projects.list",{});
       if(!current(c)||!Array.isArray(result.projects))return denied();
       return {kind:"status",projects:result.projects.filter(x=>x.available===true&&pid(x.id)&&typeof x.name==="string"&&x.name.length>0&&x.name.length<=256)
         .map(({id,name})=>({id,name:name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"")}))};
     }
     if(req.action==="preview"){
       if(!pid(req.projectId)||!owns(sources,req.sourceId)||typeof c.projectDirectory!=="function")return denied();
       const state={}; byOwner.set(c.owner,state);
       const here=()=>current(c)&&byOwner.get(c.owner)===state;
       const cap=await call("agent.import.scopedReviewStatus",{}).catch(()=>null);
       if(!here())return denied();if(cap?.scopedReviewVersion!==1)return {kind:"unavailable"};
       const canonical=await c.projectDirectory(req.projectId);if(!here()||typeof canonical!=="string"||!canonical)return denied();
       const result=await call("agent.import.previewScoped",{projectId:req.projectId,sourceId:req.sourceId});
       if(!here()||typeof result?.previewId!=="string"||!id.test(result.previewId)||!Array.isArray(result.items)||result.items.length>128)return denied();
       const items=result.items.map(x=>row(x,req.sourceId));
       if(new Set(items.map(x=>x.id)).size!==items.length)return denied();
       Object.assign(state,{ticket:randomUUID(),expires:Date.now()+295000,projectId:req.projectId,sourceId:req.sourceId,previewId:result.previewId,canonical,choices:new Set(items.filter(x=>x.status==="ready").map(x=>x.id))});
       return {kind:"preview",ticket:state.ticket,items};
     }
     const st=byOwner.get(c.owner);
     if(!st?.ticket||st.ticket!==req.ticket||Date.now()>st.expires)return denied();
     if(req.action==="cancel"){byOwner.delete(c.owner);return {kind:"cancelled"}}
     if(!Array.isArray(req.itemIds)||!req.itemIds.length||req.itemIds.length>128||new Set(req.itemIds).size!==req.itemIds.length||!req.itemIds.every(x=>st.choices.has(x)))return denied();
     // Bind the snapshot to the same settings owner and canonical project, and consume before I/O.
     st.ticket=null;const dir=await c.projectDirectory(st.projectId);
     if(!current(c)||byOwner.get(c.owner)!==st||st.canonical!==dir)return denied();
     byOwner.delete(c.owner);
     const r=await call("agent.import.commitSelected",{projectId:st.projectId,sourceId:st.sourceId,previewId:st.previewId,itemIds:req.itemIds});
     if(!current(c)||r?.saved!==req.itemIds.length)return denied();return {kind:"saved",count:r.saved};
   }catch{return denied()}
 };
}
module.exports={createDotImportsHandler};
