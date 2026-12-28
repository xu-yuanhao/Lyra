import {useEffect,useMemo,useState,createElement} from "react";
import {useHighlightedCode} from "@/hooks/use-highlighted-code";
import {highlightCode} from "@lezer/highlight";
import {StyleModule} from "style-mod";
import type {Language} from "@codemirror/language";
import {sourceTheme} from "./editor-theme";
const native=new Set("ansi bash css diff html javascript json jsx markdown python sql tsx typescript yaml js md py sh shell shellscript ts yml zsh".split(" "));
const mounted=new Set<StyleModule>();
export function useSourceLines(code:string,language:string){
 const name=language.toLowerCase();
 const base=useHighlightedCode(code,native.has(name)?name:"");
 const [loaded,set]=useState<{name:string;lang:Language}>();
 const [dark,theme]=useState(()=>document.documentElement.classList.contains("dark"));
 useEffect(()=>{
   if(!name||native.has(name))return;
   let live=true;
   const observer=new MutationObserver(()=>theme(document.documentElement.classList.contains("dark")));
   observer.observe(document.documentElement,{attributes:true,attributeFilter:["class"]});
   void import("@codemirror/language-data").then(async({languages})=>{
     const info=languages.find(l=>l.name.toLowerCase()===name||l.extensions.includes(name)||l.alias.includes(name));
     if(!info)return;
     const lang=(await info.load()).language;
     if(live)set({name,lang});
   }).catch(()=>{});
   return ()=>{live=false;observer.disconnect()};
 },[name]);
 return useMemo(()=>{
   if(loaded?.name!==name||code.length>250000)return base;
   const syntax=sourceTheme(dark);
   if(syntax.module&&!mounted.has(syntax.module)){StyleModule.mount(document,syntax.module);mounted.add(syntax.module)}
   const text=code.replace(/\n$/,"");
   const rows:React.ReactNode[][]=[[]];
   highlightCode(text,loaded.lang.parser.parse(text),syntax,(part,cls)=>{
     const line=rows[rows.length-1];
     line.push(cls?createElement("span",{className:cls,key:line.length},part):part);
   },()=>rows.push([]));
   return rows;
 },[base,loaded,name,code,dark]);
}
