import { useSyncExternalStore } from "react";

import {
  defaultPreviewLayout,
  previewKindFromPath,
  type FilePreviewLayout
} from "./kinds";

const layouts = new Map<string, FilePreviewLayout>();
const listeners = new Set<() => void>();

const emit = (): void => {
  for (const listener of listeners) {
    listener();
  }
};

export const getFilePreviewLayout = (
  filePath: string,
  fallback: FilePreviewLayout
): FilePreviewLayout => layouts.get(filePath) ?? fallback;

export const setFilePreviewLayout = (
  filePath: string,
  layout: FilePreviewLayout
): void => {
  if (filePath.length === 0) {
    return;
  }
  if (layouts.get(filePath) === layout) {
    return;
  }
  layouts.set(filePath, layout);
  emit();
};

const subscribe = (onStoreChange: () => void) => {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
};

const useLayoutSnapshot = (filePath: string, fallback: FilePreviewLayout): FilePreviewLayout =>
  useSyncExternalStore(
    subscribe,
    () => getFilePreviewLayout(filePath, fallback),
    () => getFilePreviewLayout(filePath, fallback)
  );

export const useFilePreviewLayout = (filePath: string): FilePreviewLayout =>
  useLayoutSnapshot(filePath, defaultPreviewLayout(previewKindFromPath(filePath)));

export const useFilePreviewMode = (filePath: string | null) => {
  const kind = filePath === null ? null : previewKindFromPath(filePath);
  const layout = useLayoutSnapshot(filePath ?? "", defaultPreviewLayout(kind));
  return filePath === null || kind === null ? null : {
    isPaper: kind === "paper",
    kind,
    layout,
    onSelectLayout: (next: FilePreviewLayout) => setFilePreviewLayout(filePath, next)
  };
};
