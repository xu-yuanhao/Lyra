import { useRef, type PointerEvent } from "react";
import type { ImageViewerAppState, ImageViewerModel } from "./types";

export const useImagePan = (state: ImageViewerAppState | null, setViewport: ImageViewerModel["setViewport"]) => {
  const start = useRef<{ x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  return {
    onPointerDown(event: PointerEvent<HTMLDivElement>) {
      if (state === null || event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      start.current = {
        x: event.clientX, y: event.clientY,
        offsetX: state.view.offsetX, offsetY: state.view.offsetY
      };
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      if (state === null || start.current === null) return;
      event.preventDefault();
      setViewport(state.instanceId, {
        offsetX: start.current.offsetX + event.clientX - start.current.x,
        offsetY: start.current.offsetY + event.clientY - start.current.y
      });
    },
    onPointerEnd() {
      start.current = null;
    }
  };
};
