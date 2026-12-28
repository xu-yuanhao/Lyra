export function dragReference(action:string,id:string,value:unknown){
 return {draggable:true,onDragStart:(e:React.DragEvent)=>{
   e.stopPropagation();
   const token=crypto.randomUUID();
   e.dataTransfer.setData("application/x-lyra-reference",token);
   e.dataTransfer.effectAllowed="copy";
   void (globalThis as unknown as {settings:{startReference:(token:string,action:string,id:string,value:unknown)=>Promise<void>}}).settings.startReference(token,action,id,typeof value==="function"?value():value);
 }};
}

export const messageType="application/x-lyra-message";
let dragged:{token:string,id:string,role:string,text:string}|undefined;
export function messageDrag(id:string,role:string,text:string){
 return {draggable:true,onDragStart:(e:React.DragEvent)=>{
   const token=crypto.randomUUID();
   dragged={token,id,role,text};
   e.dataTransfer.setData(messageType,token);
   e.dataTransfer.effectAllowed="copy";
 },onDragEnd:()=>{dragged=undefined}};
}
export function takeMessage(data:DataTransfer){
 if(dragged&&data.getData(messageType)===dragged.token){
   const message=dragged;dragged=undefined;return message;
 }
}
