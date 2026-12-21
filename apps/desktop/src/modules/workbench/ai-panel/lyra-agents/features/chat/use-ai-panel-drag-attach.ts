import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type DragEvent as ReactDragEvent
} from "react";

import { clearTerminalTabDragPayload } from "../../../../terminal-dock/drag-transfer";
import { clearWorkspaceTabDragPayload } from "../../../../browser-tabs/workspace-drag-transfer";
import { clearFileManagerEntryDragPayload } from "../../../../file-manager/drag-transfer";
import {
  consumeActivePageDragCitation
} from "../../../../browser-tabs/page-drag-transfer";
import {
  isPageDragCitationSessionActive,
  subscribePageDragCitationSession
} from "../../../../browser-tabs/page-drag-citation-session";

import { useData } from "../../data/DataProvider";
import { isAiPanelAttachDrag, resolveAiPanelDropEffect } from "./ai-panel-drag-attach";

export const useAiPanelDragAttach = (onDismissScreenshotPreview?: () => void) => {
  const { attachDragPayloadToComposer } = useData();
  const [dragActive, setDragActive] = useState(false);
  const dragDepthRef = useRef(0);
  const dragActiveRef = useRef(false);
  const pageDragDropHandledRef = useRef(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const pageDragSessionActive = useSyncExternalStore(
    subscribePageDragCitationSession,
    isPageDragCitationSessionActive,
    () => false
  );

  const resetDragVisualState = useCallback(() => {
    dragDepthRef.current = 0;
    dragActiveRef.current = false;
    setDragActive(false);
  }, []);

  const clearNonPageDragPayloads = useCallback(() => {
    clearWorkspaceTabDragPayload();
    clearTerminalTabDragPayload();
    clearFileManagerEntryDragPayload();
  }, []);

  const clearAllDragPayloads = useCallback(() => {
    clearNonPageDragPayloads();
    consumeActivePageDragCitation();
  }, [clearNonPageDragPayloads]);

  const activateIfSupported = useCallback((dataTransfer: DataTransfer) => {
    if (!isAiPanelAttachDrag(dataTransfer)) {
      return false;
    }
    dragActiveRef.current = true;
    setDragActive(true);
    return true;
  }, []);

  const handleDragEnter = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    if (!activateIfSupported(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    dragDepthRef.current += 1;
  }, [activateIfSupported]);

  const handleDragOver = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    if (!isAiPanelAttachDrag(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = resolveAiPanelDropEffect(event.dataTransfer);
    if (!dragActiveRef.current) {
      activateIfSupported(event.dataTransfer);
    }
  }, [activateIfSupported]);

  const handleDragLeave = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    if (!dragActiveRef.current) {
      return;
    }
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) {
      return;
    }
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      resetDragVisualState();
    }
  }, [resetDragVisualState]);

  const handleDrop = useCallback((event: ReactDragEvent<HTMLDivElement>) => {
    if (!isAiPanelAttachDrag(event.dataTransfer)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    pageDragDropHandledRef.current = true;
    resetDragVisualState();
    const dataTransfer = event.dataTransfer;
    void attachDragPayloadToComposer(dataTransfer)
      .then((attached) => {
        if (attached) {
          onDismissScreenshotPreview?.();
        }
      })
      .finally(() => {
        clearAllDragPayloads();
      });
  }, [attachDragPayloadToComposer, clearAllDragPayloads, onDismissScreenshotPreview, resetDragVisualState]);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }

    const isWithinHost = (target: EventTarget | null): boolean =>
      target instanceof Node && host.contains(target);

    const handleCaptureDragOver = (event: globalThis.DragEvent) => {
      const dataTransfer = event.dataTransfer;
      if (dataTransfer === null || !isAiPanelAttachDrag(dataTransfer)) {
        return;
      }
      if (!isWithinHost(event.target)) {
        return;
      }
      event.preventDefault();
      dataTransfer.dropEffect = resolveAiPanelDropEffect(dataTransfer);
      dragActiveRef.current = true;
      setDragActive(true);
    };

    const handleCaptureDrop = (event: globalThis.DragEvent) => {
      const dataTransfer = event.dataTransfer;
      if (dataTransfer === null || !isAiPanelAttachDrag(dataTransfer)) {
        return;
      }
      if (!isWithinHost(event.target)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      pageDragDropHandledRef.current = true;
      resetDragVisualState();
      void attachDragPayloadToComposer(dataTransfer)
        .then((attached) => {
          if (attached) {
            onDismissScreenshotPreview?.();
          }
        })
        .finally(() => {
          clearAllDragPayloads();
        });
    };

    document.addEventListener("dragover", handleCaptureDragOver, true);
    document.addEventListener("drop", handleCaptureDrop, true);
    return () => {
      document.removeEventListener("dragover", handleCaptureDragOver, true);
      document.removeEventListener("drop", handleCaptureDrop, true);
    };
  }, [attachDragPayloadToComposer, clearAllDragPayloads, onDismissScreenshotPreview, resetDragVisualState]);

  useEffect(() => {
    const handleDragEnd = () => {
      resetDragVisualState();
      clearNonPageDragPayloads();
      window.requestAnimationFrame(() => {
        if (pageDragDropHandledRef.current) {
          pageDragDropHandledRef.current = false;
          return;
        }
        if (isPageDragCitationSessionActive()) {
          consumeActivePageDragCitation();
        }
      });
    };
    document.addEventListener("dragend", handleDragEnd);
    return () => {
      document.removeEventListener("dragend", handleDragEnd);
    };
  }, [clearNonPageDragPayloads, resetDragVisualState]);

  return { hostRef, dragActive, pageDragSessionActive, handleDragEnter, handleDragOver, handleDragLeave, handleDrop };
};
