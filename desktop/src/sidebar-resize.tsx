import { msg, useLocale } from "./locale";
import { useRef, useEffect } from "react";
import { SidebarRail, useSidebar } from "@/components/ui/sidebar";
// Sidebar widths use the same rem scale as the floating sidebar and sheet.
const min = 12,
  max = 20;
export function SidebarResize() {
  useLocale();
  const { open, isMobile, setOpen } = useSidebar();
  const drag = useRef<{
    owner: HTMLElement;
    left: number;
    rem: number;
    start: number;
    initial: string;
    frame: number;
    value: number;
  } | null>(null);
  function finish(cancel = false) {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(d.frame);

    if (cancel || d.value < min / 2) {
      d.owner.style.setProperty("--sidebar-width", d.initial);
      if (!cancel) setOpen(false);
    } else resize(d.owner, d.value);
    requestAnimationFrame(() => {
      if (!drag.current) delete d.owner.dataset.resizing;
    });
  }
  useEffect(() => () => finish(true), [open, isMobile]);
  function resize(owner: HTMLElement, value: number) {
    owner.style.setProperty(
      "--sidebar-width",
      Math.max(min, Math.min(max, value)) + "rem",
    );
  }
  if (!open || isMobile) return null;
  return (
    <SidebarRail
      title={undefined}
      aria-label={msg("resizeSidebar")}
      className="group-data-[side=left]:right-0! w-2! translate-x-0! touch-none items-center justify-center hover:after:bg-transparent"
      onClick={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        const rail = e.currentTarget,
          owner = rail.closest<HTMLElement>("[data-slot=sidebar-wrapper]"),
          container = rail.closest<HTMLElement>(
            "[data-slot=sidebar-container]",
          );
        if (!owner || !container) return;
        e.preventDefault();
        rail.setPointerCapture(e.pointerId);
        const rem = parseFloat(
          getComputedStyle(document.documentElement).fontSize,
        );
        const start = container.getBoundingClientRect().width / rem;
        owner.dataset.resizing = "";
        drag.current = {
          owner,
          left: e.clientX,
          rem,
          start,
          initial: owner.style.getPropertyValue("--sidebar-width"),
          frame: 0,
          value: start,
        };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        d.value = d.start + (e.clientX - d.left) / d.rem;
        if (!d.frame)
          d.frame = requestAnimationFrame(() => {
            d.frame = 0;
            resize(d.owner, d.value);
          });
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (d) d.value = d.start + (e.clientX - d.left) / d.rem;
        finish();
      }}
      onPointerCancel={() => finish(true)}
      onLostPointerCapture={() => finish(true)}
    >
      <span className="h-6 w-1 shrink-0 rounded-lg bg-border" />
    </SidebarRail>
  );
}
