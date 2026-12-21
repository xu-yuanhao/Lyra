import { useEffect, useRef, type RefObject } from "react";
import type { ImageViewerAppState, ImageViewerModel } from "./types";

export const useImageWheelZoom = (
  bodyRef: RefObject<HTMLDivElement | null>,
  state: ImageViewerAppState | null,
  openSessionId: string | null,
  model: ImageViewerModel
): void => {
  const latestStateRef = useRef(state);
  latestStateRef.current = state;
  useEffect(() => {
    const stage = bodyRef.current;
    if (stage === null || state === null) {
      return undefined;
    }
    if (state.status !== "ready" && state.status !== "idle" && state.status !== "loading") {
      return undefined;
    }
    const handleWheel = (event: WheelEvent): void => {
      const currentState = latestStateRef.current;
      if (currentState === null) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const nextZoom = Math.max(
        0.02,
        Math.min(64, currentState.view.zoom * Math.exp(Math.max(-120, Math.min(120, -event.deltaY)) * 0.002))
      );
      const factor = nextZoom / currentState.view.zoom;
      const rect = stage.getBoundingClientRect();
      const anchorX = event.clientX - rect.left - rect.width / 2;
      const anchorY = event.clientY - rect.top - rect.height / 2;
      model.setViewport(currentState.instanceId, {
        zoom: nextZoom,
        offsetX: anchorX - (anchorX - currentState.view.offsetX) * factor,
        offsetY: anchorY - (anchorY - currentState.view.offsetY) * factor
      });
    };
    stage.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      stage.removeEventListener("wheel", handleWheel);
    };
  }, [bodyRef, model, state?.status, openSessionId]);
};
