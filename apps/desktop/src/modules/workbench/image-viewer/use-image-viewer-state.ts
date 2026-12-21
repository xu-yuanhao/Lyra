import { useSyncExternalStore } from "react";
import { useFilePreviewLayout } from "../file-preview/layout-store";
import type { ImageViewerAppState, ImageViewerModel } from "./types";

export const imageImportProgressLabel = (progress: number | undefined) =>
  progress === undefined ? undefined : `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;

export const useImageViewerState = (initialState: ImageViewerAppState | null, model: ImageViewerModel) => {
  const instanceId = initialState?.instanceId ?? null;
  const getSnapshot = () => instanceId === null ? null : model.getState(instanceId);
  const state = useSyncExternalStore(model.subscribe, getSnapshot, getSnapshot) ?? initialState;
  const previewLayout = useFilePreviewLayout(state?.filePath ?? "");
  const openResult = state?.openResult ?? null;
  const progressLabel = imageImportProgressLabel(state?.importProgress ?? openResult?.importProgress);
  const body = state?.status === "loading" || state?.status === "idle"
    ? { kind: "loading" } as const
    : state?.status === "error" || state?.status === "unsupported" || openResult === null
      ? { kind: "error", message: state?.message } as const
      : { kind: "ready", openResult } as const;
  return {
    instanceId,
    state,
    previewLayout,
    canGoAdjacent: (state?.siblingPaths.length ?? 0) > 1,
    openResult,
    body,
    openSessionId: openResult?.sessionId ?? null,
    progressLabel,
    importMeterWidth: openResult?.cacheState === "importing" ? progressLabel ?? "0%" : null,
    tileProgressLabel: imageImportProgressLabel(state?.importProgress)
  };
};
