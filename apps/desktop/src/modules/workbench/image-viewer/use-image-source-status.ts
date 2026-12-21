import { useCallback, useMemo, useState } from "react";
import { formatBytes } from "@workbench/i18n";
import type { ImageViewerOpenResult } from "../../../shared/image-viewer";
import { filePreviewUrl, previewKindFromPath } from "../file-preview/kinds";
import { isBrowserImageSourcePath } from "./path-utils";

const SOURCE_RENDER_FORMATS = new Set(["avif", "bmp", "gif", "ico", "jpeg", "jpg", "png", "svg", "webp"]);

export const useImageSourceStatus = (
  filePath: string | undefined,
  openResult: ImageViewerOpenResult | null
) => {
  const sourceId = openResult?.sessionId ?? (filePath ? `file:${filePath}` : null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [size, setSize] = useState<{ sourceId: string; width: number; height: number } | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  const markLoaded = useCallback((width: number, height: number) => {
    if (sourceId === null) return;
    setLoadedId(sourceId);
    setFailedId((current) => current === sourceId ? null : current);
    if (width <= 0 || height <= 0) return;
    setSize((current) => current?.sourceId === sourceId && current.width === width && current.height === height
      ? current : { sourceId, width, height });
  }, [sourceId]);
  const markFailed = useCallback(() => {
    if (sourceId !== null) setFailedId(sourceId);
  }, [sourceId]);
  const reset = () => {
    setFailedId(null);
    setLoadedId(null);
  };
  const measuredSize = size?.sourceId === sourceId ? size : null;
  const useNativeTiles = openResult !== null && openResult.nativeTileSupported
    && !SOURCE_RENDER_FORMATS.has(openResult.format.toLowerCase());
  const showSourceStatus = openResult !== null && !useNativeTiles;
  const isVector = filePath !== undefined && previewKindFromPath(filePath) === "svg";
  const localUrl = filePath === undefined ? undefined
    : filePreviewUrl(filePath, isVector ? "image/svg+xml" : undefined);
  const browserRenderable = filePath !== undefined && isBrowserImageSourcePath(filePath);
  const metadata = useMemo(() => {
    if (openResult === null) return "";
    const format = openResult.format.toUpperCase();
    const dimensions = openResult.width > 0 && openResult.height > 0
      ? `${openResult.width}x${openResult.height}` : format;
    return `${dimensions} | ${format} | ${formatBytes(openResult.sizeBytes)} | ${openResult.kernel}`;
  }, [openResult]);
  return {
    isVector,
    metadata,
    sourceId,
    sourceUrl: openResult?.sourceUrl || localUrl,
    pendingSourceUrl: browserRenderable ? localUrl ?? "" : "",
    canShowOriginal: browserRenderable || Boolean(openResult?.sourceUrl),
    useNativeTiles,
    sourceImagePending: showSourceStatus && loadedId !== sourceId && failedId !== sourceId,
    sourceImageFailed: showSourceStatus && failedId === sourceId,
    width: openResult && openResult.width > 0 ? openResult.width : measuredSize?.width ?? 0,
    height: openResult && openResult.height > 0 ? openResult.height : measuredSize?.height ?? 0,
    markLoaded, markFailed, reset
  };
};
