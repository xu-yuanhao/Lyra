import {messageType} from "./reference-drag";
import {useLayoutEffect,useRef} from "react";
import {createRoot} from "react-dom/client";
import {EditorView,Decoration,WidgetType,keymap} from "@codemirror/view";
import {defaultKeymap} from "@codemirror/commands";
import {EditorState} from "@codemirror/state";

import {AttachmentTitle,AttachmentAction} from "@/components/ui/attachment";
import {X} from "lucide-react";
import {msg} from "./locale";
import type {FileRef} from "./api";
export const marker=(f:FileRef)=>"⟦"+(f.kind??"file")+":"+f.id+"⟧";
export const pattern=/⟦(?:file|page-cite|cite):([^⟧]+)⟧/g;
export function InlineReference({file,remove}:{file:FileRef;remove?:()=>void}){
 const reference=file.kind==="page-cite"||file.kind==="cite"||file.id.startsWith("ref-");
 return <span data-slot="attachment" className="group/ref mx-0.5 inline-flex max-w-full min-w-0 items-baseline align-baseline" aria-label={file.name}>
   <AttachmentTitle className={reference?"font-normal text-teal-800 dark:text-teal-200/85":"font-normal text-blue-800 dark:text-blue-200/90"}>{file.name}</AttachmentTitle>
   {remove&&<AttachmentAction type="button" className="size-4 shrink-0 self-center text-muted-foreground opacity-0 group-hover/ref:opacity-100 focus-visible:opacity-100 [&_svg]:size-3" aria-label={msg("removeV0",{v0:file.name})} onClick={remove}><X/></AttachmentAction>}
 </span>
}
class Token extends WidgetType{
 constructor(readonly file:FileRef){super()}
 root?:ReturnType<typeof createRoot>;
 eq(other:Token){return this.file.id===other.file.id}
 toDOM(view:EditorView){
  const host=document.createElement("span");
  host.draggable=true;
  host.addEventListener("dragstart",event=>{
    if(!event.dataTransfer)return;
    event.dataTransfer.setData("application/x-lyra-chip",this.file.id);
    event.dataTransfer.effectAllowed="move";
    event.stopPropagation();
  });
  const root=this.root=createRoot(host);
  root.render(<InlineReference file={this.file} remove={()=>{
   const from=view.state.doc.toString().indexOf(marker(this.file));if(from<0)return;
   view.dispatch({changes:{from,to:from+marker(this.file).length},selection:{anchor:from}});
   view.focus();
  }}/>);
  return host;
 }
 destroy(){const root=this.root;queueMicrotask(()=>root?.unmount())}
}
type Props={value:string;files:FileRef[];cursor:React.MutableRefObject<{from:number;to:number}>;change:(value:string)=>void;paste:(data:DataTransfer)=>boolean;cancel:()=>void;locked:boolean}
export function ReferenceEditor(props:Props){
 const host=useRef<HTMLDivElement>(null),editor=useRef<EditorView|null>(null),latest=useRef(props);
 latest.current=props;
 useLayoutEffect(()=>{
  const {value,cursor}=latest.current;
  const ranges=(view:EditorView)=>{
   const refs=new Map(latest.current.files.map(f=>[f.id,f]));
   return Decoration.set([...view.state.doc.toString().matchAll(pattern)].flatMap(match=>{
     const f=refs.get(match[1]);return f?[Decoration.replace({widget:new Token(f)}).range(match.index,match.index+match[0].length)]:[];
   }));
  };
  const view=editor.current=new EditorView({parent:host.current!,doc:value,selection:{anchor:Math.min(cursor.current.from,value.length)},extensions:[
    EditorView.lineWrapping,EditorView.decorations.of(ranges),EditorView.atomicRanges.of(ranges),
    EditorState.changeFilter.of(tr=>!tr.docChanged||(!latest.current.locked&&tr.newDoc.length<=64000)),
    EditorView.contentAttributes.of({"aria-label":msg("message"),"data-slot":"input-group-control"}),
    EditorView.theme({"&.cm-focused":{outline:"none"},".cm-scroller":{font:"inherit",overflow:"visible"},".cm-content":{padding:0},".cm-line":{padding:0}}),
    EditorView.updateListener.of(u=>{
      const {from,to}=u.state.selection.main;cursor.current={from,to};
      if(u.docChanged)latest.current.change(u.state.doc.toString());
    }),
    EditorView.domEventHandlers({
      dragover:e=>{if(e.dataTransfer?.types.includes("application/x-lyra-chip")){e.preventDefault();return true}return false},
      drop:(e,v)=>{
        const id=e.dataTransfer?.getData("application/x-lyra-chip");
        const at=v.posAtCoords({x:e.clientX,y:e.clientY})??v.state.doc.length;
        if(!id){
          if(e.dataTransfer?.types.some(t=>t===messageType||t==="application/x-lyra-reference"||t==="Files")){
            cursor.current={from:at,to:at};return true;
          }
          return false;
        }
        e.preventDefault();
        const f=latest.current.files.find(x=>x.id===id);
        if(!f)return true;
        const token=marker(f),from=v.state.doc.toString().indexOf(token),to=from+token.length;
        if(from>=0&&(at<from||at>to))v.dispatch({changes:[{from,to},{from:at,insert:token}],selection:{anchor:at<from?at+token.length:at}});
        return true;
      },
      paste:e=>!!e.clipboardData&&latest.current.paste(e.clipboardData)}),
    keymap.of([{key:"Enter",run:v=>{if(v.composing)return false;v.dom.closest("form")?.requestSubmit();return true}},{key:"Escape",run:()=>{latest.current.cancel();return true}},{key:"Shift-Enter",run:v=>{v.dispatch(v.state.replaceSelection("\n"));return true}},...defaultKeymap])
  ]});
  view.focus();
  return ()=>{view.destroy();editor.current=null};
 },[]);
 useLayoutEffect(()=>{
  const view=editor.current;
  if(view&&view.state.doc.toString()!==props.value)view.dispatch({changes:{from:0,to:view.state.doc.length,insert:props.value},selection:{anchor:props.cursor.current.from}});
 },[props.value]);
 return <div data-no-drag="" className="min-h-14 min-w-0 px-3 py-2 text-sm" ref={host}/>;
}
