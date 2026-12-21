import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import type { FilePreviewLayout } from "./kinds";

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const usePreviewSplitResize = (layout: FilePreviewLayout) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [ratio, setRatio] = useState(0.5);
  const stopResizeRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopResizeRef.current?.(), [layout]);
  const split = layout === "split-horizontal" || layout === "split-vertical";
  const orientation = layout === "split-vertical" ? "vertical" : "horizontal";

  const onResizeMouseDown = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if (split === false) {
      return;
    }
    event.preventDefault();
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    stopResizeRef.current?.();
    const rect = host.getBoundingClientRect();
    const start = orientation === "vertical" ? event.clientX : event.clientY;
    const size = orientation === "vertical" ? rect.width : rect.height;
    const origin = ratio;
    const onMove = (moveEvent: MouseEvent): void => {
      const delta = orientation === "vertical"
        ? moveEvent.clientX - start
        : moveEvent.clientY - start;
      setRatio(clamp(origin + delta / Math.max(size, 1), 0.18, 0.82));
    };
    const onUp = (): void => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      stopResizeRef.current = null;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    stopResizeRef.current = onUp;
  };

  return { hostRef, ratio, split, orientation, onResizeMouseDown } as const;
};
