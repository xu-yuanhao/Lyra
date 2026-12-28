import {useEffect,useRef} from "react";
import { Button } from "@/components/ui/button";
import {msg} from "./locale";

// One automatic request per cursor. Retain a keyboard/manual retry on failure.
export function MoreRows({cursor,busy,load}:{cursor:string|number;busy?:boolean;load:()=>unknown}){
  const el=useRef<HTMLDivElement>(null),run=useRef(load),last=useRef<string|number>(undefined);
  run.current=load;
  useEffect(()=>{
    if(busy||!el.current||last.current===cursor)return;
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting)||last.current===cursor)return;
      last.current=cursor;
      observer.disconnect();
      void run.current();
    },{rootMargin:"96px 0px"});
    observer.observe(el.current);
    return ()=>observer.disconnect();
  },[cursor,busy]);
  return <div ref={el}><Button size="sm" variant="ghost" disabled={busy} onClick={()=>{last.current=cursor;void load()}}>{msg("loadMore")}</Button></div>
}
