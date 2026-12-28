import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ScrollArea } from "@base-ui/react/scroll-area";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Hint } from "./hint";
import { RotateCw, X } from "lucide-react";
export type TabRefresh = {
  label: string;
  loading?: boolean;
  disabled?: boolean;
  onRefresh: () => void;
};
export function TabStrip({
  label,
  modules,
  active,
  disabled,
  onClose,
}: {
  label: string;
  modules: {
    id: string;
    title: string;
    icon: ReactNode;
    hint?: string;
    dirty?: string;
    closeLabel: string;
    refresh?: TabRefresh;
  }[];
  active: string;
  disabled?: boolean;
  onClose: (id: string) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const ready = !!active;
  useLayoutEffect(() => {
    const el = strip.current;
    if (!el) return;
    function wheel(e: WheelEvent) {
      if (
        e.ctrlKey ||
        e.metaKey ||
        !e.deltaY ||
        Math.abs(e.deltaX) >= Math.abs(e.deltaY)
      )
        return;
      const target = e.currentTarget as HTMLElement;
      if (target.scrollWidth <= target.clientWidth) return;
      e.preventDefault();
      const scale =
        e.deltaMode === 2
          ? target.clientWidth
          : e.deltaMode === 1
            ? target.clientHeight
            : 1;
      target.scrollLeft += e.deltaY * scale;
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [ready]);
  useLayoutEffect(() => {
    const el = strip.current;
    if (!el) return;
    const reveal = () => {
      const tab = el.querySelector(
        "[role=tab][aria-selected=true]",
      )?.parentElement;
      if (!tab) return;
      // The list's end padding lies outside the first/last tab's own box.
      if (!tab.previousElementSibling) el.scrollLeft = 0;
      else if (!tab.nextElementSibling) el.scrollLeft = el.scrollWidth;
      else tab.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(el);
    return () => observer.disconnect();
  }, [active, modules.length]);
  return (
    <ScrollArea.Root className="relative min-w-0 max-w-full">
      <ScrollArea.Viewport ref={strip} className="tab-viewport rounded-2xl">
        <ScrollArea.Content>
          <TabsList aria-label={label}>
            {modules.map((tab) => (
              <div
                key={tab.id}
                className="group/tab flex max-w-48 shrink-0 items-center"
              >
                {tab.refresh && (
                  <Hint label={tab.refresh.label}>
                    <Button
                      disabled={tab.refresh.disabled}
                      size="icon-xs"
                      variant="ghost"
                      className="shrink-0"
                      aria-label={tab.refresh.label}
                      onClick={tab.refresh.onRefresh}
                    >
                      {tab.refresh.loading ? (
                        <Spinner />
                      ) : (
                        <>
                          <span className="flex items-center justify-center group-hover/tab:hidden group-focus-within/tab:hidden">
                            {tab.icon}
                          </span>
                          <RotateCw className="hidden group-hover/tab:block group-focus-within/tab:block" />
                        </>
                      )}
                    </Button>
                  </Hint>
                )}
                <Hint label={tab.hint ?? tab.title}>
                  <TabsTrigger
                    value={tab.id}
                    className="min-w-0"

                    onAuxClick={(e) => {
                      if (!disabled && e.button === 1) void onClose(tab.id);
                    }}
                  >
                    {!tab.refresh && tab.icon}
                    {tab.dirty && <span aria-label={tab.dirty}>●</span>}
                    <span className="truncate">{tab.title}</span>
                  </TabsTrigger>
                </Hint>
                <Hint label={tab.closeLabel}>
                  <Button
                    disabled={disabled}
                    size="icon-xs"
                    variant="ghost"
                    aria-label={tab.closeLabel}
                    onClick={() => onClose(tab.id)}
                  >
                    <X />
                  </Button>
                </Hint>
              </div>
            ))}
          </TabsList>
        </ScrollArea.Content>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
}
