import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { ImageViewerModel } from "./types";

export const useImageFit = (
  hostRef: RefObject<HTMLDivElement | null>,
  sourceId: string | null,
  instanceId: string | null,
  imageWidth: number,
  imageHeight: number,
  model: ImageViewerModel
) => {
  const fittedSource = useRef<string | null>(null);
  const fitToViewport = useCallback(() => {
    if (instanceId === null || imageWidth <= 0 || imageHeight <= 0) return false;
    const host = hostRef.current;
    if (host === null || host.clientWidth <= 0 || host.clientHeight <= 0) return false;
    const zoom = Math.min(host.clientWidth / imageWidth, host.clientHeight / imageHeight) * 0.92;
    model.setViewport(instanceId, { zoom, offsetX: 0, offsetY: 0 });
    return true;
  }, [hostRef, instanceId, imageHeight, imageWidth, model]);

  useEffect(() => {
    if (sourceId !== null && fittedSource.current !== sourceId && fitToViewport()) {
      fittedSource.current = sourceId;
    }
  }, [fitToViewport, sourceId]);
  return fitToViewport;
};
