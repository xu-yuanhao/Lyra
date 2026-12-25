import { useState } from "react";
import { ArrowUpRight, Bell, BellDot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Item, ItemContent, ItemTitle, ItemDescription, ItemActions, ItemMedia } from "@/components/ui/item";

export type DotProactiveRequest = {action:"list"} | {action:"open"|"dismiss";id:string};
export type DotProactiveAPI = (request:DotProactiveRequest)=>Promise<{ok:true;sessionId?:string}>;
export type DotProactiveKey = `dotProactive.${"open"|"dismiss"|"upgrade"|"unavailable"|"expired"|"missingSession"|"unread"|"conflictTitle"|"conflictReason"}`;
export type DotProactiveRow = {proactiveId:string;title:string;label:string;time:number;read:boolean;openReady?:boolean};
export function DotProactive({row,api,t,open,onError,onDismiss}:{
  row:DotProactiveRow;api:DotProactiveAPI;t:(key:DotProactiveKey)=>string;
  open:(sessionId:string)=>void;onError:(message:string)=>void;onDismiss?:()=>void;
}){
  const [busy,setBusy]=useState(false);
  async function act(action:"open"|"dismiss"){
    if(busy)return;
    setBusy(true);
    try{
      const result=await api({action,id:row.proactiveId});
      if(!result.ok || (action==="open"&&!result.sessionId))throw Error(t("dotProactive.unavailable"));
      onError("");
      if(action==="open" && result.sessionId)open(result.sessionId);
      else onDismiss?.();
    }catch(e){onError(e instanceof Error?e.message:t("dotProactive.unavailable"));}
    finally{setBusy(false);}
  }
  return <Item variant="outline" size="sm">
    <ItemMedia variant="icon">{row.read?<Bell/>:<BellDot/>}</ItemMedia>
    <ItemContent data-copyable="" className="min-w-0 wrap-anywhere">
      <div className="flex flex-wrap items-center gap-2">
        <ItemTitle className="min-w-0 line-clamp-none wrap-anywhere">{row.title==="Memory conflict needs review"?t("dotProactive.conflictTitle"):row.title}</ItemTitle>
        {!row.read&&<Badge variant="secondary">{t("dotProactive.unread")}</Badge>}
      </div>
      <ItemDescription>{row.label==="A newly extracted memory conflicts with an existing durable memory."?t("dotProactive.conflictReason"):row.label} · {new Date(row.time).toLocaleString(document.documentElement.lang)}</ItemDescription>
      {!row.openReady&&<ItemDescription>{t("dotProactive.upgrade")}</ItemDescription>}
    </ItemContent>
    <ItemActions className="flex-wrap">
      <Button variant="outline" size="sm" disabled={busy||!row.openReady} onClick={()=>void act("open")}>{t("dotProactive.open")}<ArrowUpRight data-icon="inline-end"/></Button>
      <Button variant="ghost" size="sm" disabled={busy} onClick={()=>void act("dismiss")}>{t("dotProactive.dismiss")}</Button>
    </ItemActions>
  </Item>;
}