import { useEffect } from "react";
import type { ImageViewerAppState, ImageViewerModel } from "./types";

export const useImageOpen = (
  instanceId: string | null,
  state: ImageViewerAppState | null,
  model: ImageViewerModel,
  resetSource: () => void
) => {
  const filePath = state?.filePath;
  const status = state?.status;
  useEffect(() => {
    if (instanceId === null || status !== "idle" || !filePath?.trim()) return;
    void model.openImage(instanceId, filePath);
  }, [instanceId, model, filePath, status]);

  const retryOpen = () => {
    if (state !== null) void model.openImage(state.instanceId, state.filePath);
  };
  return {
    retryOpen,
    retrySource: () => {
      resetSource();
      retryOpen();
    }
  };
};
