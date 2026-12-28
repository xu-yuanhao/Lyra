"use client";
import { useRef } from "react";
import { camera } from "@/lib/camera";
import { gsap, useGSAP } from "./motion";
import type { SiteCopy, SiteLocale } from "@/lib/i18n";

export default function SessionStage({
  locale,
  c,
}: {
  locale: SiteLocale;
  c: SiteCopy;
}) {
  const scene = useRef<HTMLElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  useGSAP(
    () => {
      const root = scene.current!,
        win = frame.current!,
        stage = root.firstElementChild as HTMLElement;
      let width = 0,
        height = 0,
        side = 256;
      let sidebar: HTMLElement | null = null;
      const progress = { value: 0 };
      const transform = gsap.quickSetter(win, "css");
      function paint() {
        const { left, top, scale, p } = camera(
          width,
          height,
          side,
          progress.value,
        );
        transform({ x: left, y: top, scale, force3D: true });
        root.style.setProperty("--progress", String(p));
        if (sidebar) sidebar.inert = left + side * scale <= 1;
      }
      function size() {
        width = stage.clientWidth;
        height = stage.clientHeight;
        const box = camera(width, height, side, 0);
        win.style.width = box.frameWidth + "px";
        win.style.height = box.frameHeight + "px";
        paint();
      }
      size();
      const media = gsap.matchMedia();
      media.add(
        {
          motion: "(prefers-reduced-motion:no-preference)",
          reduced: "(prefers-reduced-motion:reduce)",
        },
        (ctx) => {
          progress.value = ctx.conditions?.reduced ? 1 : 0;
          paint();
          if (ctx.conditions?.motion)
            gsap.to(progress, {
              value: 1,
              ease: "none",
              onUpdate: paint,
              scrollTrigger: {
                trigger: root,
                start: "top top",
                end: () =>
                  "+=" +
                  Math.max(1, (root.offsetHeight - stage.clientHeight) * 0.83),
                scrub: 0.2,
                onRefresh: paint,
              },
            });
        },
      );
      const resize = new ResizeObserver(size);
      resize.observe(stage);
      const inset = new ResizeObserver(([entry]) => {
        const next = (entry.target as HTMLElement).offsetLeft;
        if (Math.abs(next - side) > 1 && (next === 0 || next >= 180)) {
          side = next;
          size();
        }
      });
      const mutation = new MutationObserver(ready);
      function ready() {
        const doc = win.contentDocument;
        if (!doc) return;
        mutation.disconnect();
        const body = doc.querySelector<HTMLElement>(
          "[data-slot=sidebar-inset]",
        );
        if (!body) {
          mutation.observe(doc, { childList: true, subtree: true });
          return;
        }
        sidebar = doc.querySelector("[data-slot=sidebar]");
        inset.disconnect();
        inset.observe(body);
        paint();
      }
      win.addEventListener("load", ready);
      ready();
      return () => {
        media.revert();
        resize.disconnect();
        inset.disconnect();
        mutation.disconnect();
        win.removeEventListener("load", ready);
      };
    },
    { scope: scene },
  );
  return (
    <section className="scene" ref={scene} id="session" aria-label={c.title}>
      <div className="stage">
        {/* Browser extensions may assign an iframe ID before hydration. */}
        <iframe
          suppressHydrationWarning
          ref={frame}
          className="session"
          title={c.title}
          src={"/session/index.html?lang=" + locale}
          referrerPolicy="no-referrer"
        />
      </div>
    </section>
  );
}
