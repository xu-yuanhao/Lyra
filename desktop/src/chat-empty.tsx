import { msg, useLocale } from "./locale";
import { useEffect, useRef } from "react";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyMedia,
} from "@/components/ui/empty";

// Keep the static poster until the first drag. No render loop while idle.
export function BrandMark() {
  useLocale();
  const surface = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = surface.current!;
    const mark=canvas.previousElementSibling as HTMLImageElement;
    let pointer:number|undefined,velocity=0,previous=0,moved=false,start=0,origin=0,angle=0,raf=0;
    let atlas:HTMLImageElement|undefined;
    const draw=()=>{
      if(!atlas?.naturalWidth)return;
      const frame=((Math.round(angle)%120)+120)%120;
      const ctx=canvas.getContext("2d");
      if(!ctx)return;
      ctx.clearRect(0,0,canvas.width,canvas.height);
      mark.hidden=frame!==0;
      if(frame)ctx.drawImage(atlas,(frame%12)*192,Math.floor(frame/12)*192,192,192,0,0,192,192);
    };
    function down(e: PointerEvent) {
      if (e.button !== 0 || pointer !== undefined) return;
      cancelAnimationFrame(raf);
      raf = 0;
      mark.style.transform=canvas.style.transform="";
      canvas.dataset.moving="true";
      pointer = e.pointerId;
      start = e.clientX;
      previous = e.timeStamp;
      velocity = 0;
      moved = false;
      origin = angle;
      canvas.setPointerCapture(pointer);

    }
    function move(e: PointerEvent) {
      if (e.pointerId !== pointer) return;
      if (!moved && Math.abs(e.clientX - start) < 3) return;
      if(!atlas){
        atlas=new Image();
        atlas.onload=draw;
        atlas.src=import.meta.env.BASE_URL + "lyra-turn.webp";
      }
      moved = true;
      const next = origin + ((e.clientX - start) * 60) / canvas.clientWidth;
      const dt = Math.max(8, e.timeStamp - previous);
      velocity = velocity * 0.35 + (0.65 * (next - angle)) / dt;
      previous = e.timeStamp;
      angle = next;
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          draw();
        });
    }
    function release(e: PointerEvent) {
      if (pointer !== e.pointerId) return;
      pointer = undefined;
      cancelAnimationFrame(raf);
      const spin = !moved && e.type === "pointerup";
      const speed = spin
        ? 0
        : Math.max(
            -0.36,
            Math.min(
              0.36,
              velocity * Math.exp(-Math.max(0, e.timeStamp - previous) / 80),
            ),
          );
      if(spin){angle=0;draw()}
      const from = angle;
      const target = Math.round((from+speed*150)/120)*120;
      const duration = spin ? 920 : Math.min(1150,620+Math.abs(speed)*1200);
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      let time = 0;
      function settle(now: number) {
        if (!time) time=now-16;
        const t=reduced?1:Math.min(1,(now-time)/duration);
        if(spin){
          // A click rotates around the visible centre, independent of the drag axis.
          const turn=360*(1-(1-t)**4*(1+4*t));
          mark.style.transform=t===1?"":"rotate("+turn+"deg)";
        }else{
          const elapsed=t*duration;
          const displacement=from-target;
          const damping=8/duration;
          angle=t===1?0:target+(displacement+(speed+damping*displacement)*elapsed)*Math.exp(-damping*elapsed);
          draw();
        }
        if(t===1)delete canvas.dataset.moving;
        raf=t<1?requestAnimationFrame(settle):0;
      }
      raf=requestAnimationFrame(settle);
    }
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("lostpointercapture", release);
    return () => {
      cancelAnimationFrame(raf);
      if(atlas)atlas.onload=null;
      canvas.removeEventListener("pointerup", release);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("lostpointercapture", release);
    };
  }, []);
  return (
    <EmptyMedia className="relative size-24">
      <img
        alt="Lyra"
        draggable={false}
        src={import.meta.env.BASE_URL + "lyra-satin.webp"}
        className="size-full"
      />
      <canvas
        ref={surface}
        width={192}
        height={192}
        aria-hidden="true"
        className="absolute inset-0 size-full touch-none cursor-grab active:cursor-grabbing"
      />
    </EmptyMedia>
  );
}
import { installGlass } from "./glass";
export function ChatEmpty({animate = false}: {animate?:boolean}) {
  useEffect(() => {
    if (animate) return installGlass();
  }, [animate]);
  useLocale();
  return (
    <Empty className="flex-none p-0">
      <EmptyHeader className="max-w-full">
        <BrandMark />
        <EmptyTitle
          role="heading"
          aria-level={1}
          className="text-balance text-2xl font-semibold tracking-tight"
        >
          {msg("slogan")}
        </EmptyTitle>
      </EmptyHeader>
    </Empty>
  );
}
