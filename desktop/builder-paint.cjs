// LeiBox Multi Cursor Builder e6e8389, sprite, nameTag, drawC and selBox.
// Copyright (c) 2026 David Haz. See LeiBox-LICENSE.md. Demo timeline omitted.
module.exports = function paint(ctx,DPR){
const PAL=['#0d99ff','#9747ff','#ff24bd','#14ae5c','#ffa629','#f24822','#00b5ce'];
const SPR={};
function sprite(col,tool,down){const key=col+tool+(down?1:0);if(SPR[key])return SPR[key];const S=Math.ceil(44*DPR),c=document.createElement('canvas');c.width=c.height=S;const x=c.getContext('2d');x.scale(DPR,DPR);x.translate(10,8);
  x.shadowColor='rgba(0,0,0,.28)';x.shadowBlur=down?2:4;x.shadowOffsetY=down?.5:1.5;x.lineJoin='round';
  if(tool==='arrow'){if(down)x.scale(.92,.92);x.beginPath();x.moveTo(0,0);x.lineTo(0,18.2);x.lineTo(5.1,13.4);x.lineTo(12.9,13.4);x.closePath();x.fillStyle=col;x.fill();x.shadowColor='transparent';x.lineWidth=1.4;x.strokeStyle='#fff';x.stroke()}
  else if(tool==='cross'){for(const[w,cc]of[[4,'#fff'],[1.6,'#111']]){x.lineWidth=w;x.strokeStyle=cc;x.lineCap='round';x.beginPath();x.moveTo(0,-9);x.lineTo(0,9);x.moveTo(-9,0);x.lineTo(9,0);x.stroke();x.shadowColor='transparent'}}
  else{for(const[w,cc]of[[4,'#fff'],[1.6,'#111']]){x.lineWidth=w;x.strokeStyle=cc;x.lineCap='round';x.beginPath();x.moveTo(-4,-10);x.quadraticCurveTo(0,-10,0,-7);x.quadraticCurveTo(0,-10,4,-10);x.moveTo(0,-7);x.lineTo(0,7);x.moveTo(-4,10);x.quadraticCurveTo(0,10,0,7);x.quadraticCurveTo(0,10,4,10);x.stroke();x.shadowColor='transparent'}}
  return SPR[key]=c}
const NT={};
function nameTag(col,name){const k=col+name;if(NT[k])return NT[k];const cv=document.createElement('canvas'),x=cv.getContext('2d');x.font='600 11px LeiBoxBuilderInter,sans-serif';const w=Math.ceil(x.measureText(name).width+12);cv.width=w*DPR;cv.height=19*DPR;x.scale(DPR,DPR);x.font='600 11px LeiBoxBuilderInter,sans-serif';x.beginPath();x.roundRect(0,0,w,19,4);x.fillStyle=col;x.fill();x.fillStyle='#fff';x.fillText(name,6,13.2);return NT[k]={cv,w}}
function drawC(c){if(c.a<.02)return;ctx.globalAlpha=c.a;const s=sprite(c.col,c.tool,c.down),S=s.width/DPR*c.sc;
  if(c.rot){ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.rot);ctx.drawImage(s,-10*c.sc,-8*c.sc,S,S);ctx.restore()}else ctx.drawImage(s,c.x-10*c.sc,c.y-8*c.sc,S,S);
  if(c.name&&c.nm>.03){const t=nameTag(c.col,c.name);ctx.globalAlpha=c.a*c.nm;const ox=c.tool==='arrow'?9:11,oy=c.tool==='arrow'?16:11;ctx.drawImage(t.cv,c.x+ox,c.y+oy,t.w,19)}ctx.globalAlpha=1}
const BLUE='#0d99ff',RED='#f24822';
function pillT(t,x,y,col,a=1,anchor='c'){ctx.globalAlpha=a;ctx.font='500 10.5px LeiBoxBuilderInter,sans-serif';const w=ctx.measureText(t).width+10;const lx=anchor==='c'?x-w/2:x;ctx.beginPath();ctx.roundRect(lx,y,w,17,3);ctx.fillStyle=col;ctx.fill();ctx.fillStyle='#fff';ctx.fillText(t,lx+5,y+12.2);ctx.globalAlpha=1}
function selBox(x,y,w,h,a,label,size){if(w<1||h<1)return;ctx.globalAlpha=a;ctx.strokeStyle=BLUE;ctx.lineWidth=1;ctx.strokeRect(Math.round(x)+.5,Math.round(y)+.5,Math.round(w),Math.round(h));
  ctx.fillStyle='#fff';for(const[p,q]of[[x,y],[x+w,y],[x,y+h],[x+w,y+h]]){ctx.fillRect(Math.round(p)-3,Math.round(q)-3,7,7);ctx.strokeRect(Math.round(p)-3+.5,Math.round(q)-3+.5,6,6)}
  if(label){ctx.font='500 11px LeiBoxBuilderInter,sans-serif';ctx.fillStyle=BLUE;ctx.fillText(label,x,y-7)}ctx.globalAlpha=1;if(size)pillT(size,x+w/2,y+h+8,BLUE,a)}
return {drawC,selBox,PAL}
}
