import { useCallback, type MouseEvent } from "react";
import { useData } from "../../data/DataProvider";
import { classifyActionTarget, imageAttachmentFromDataUrl, isFileOpenTarget } from "./ActionTargets";

// ---- Hook: shared click handler ----

function useRichTextClickHandler(
  rootContains: (el: Element | null) => boolean
) {
  const {
    openUrlInWorkbench,
    openFileInWorkbench,
    revealPathInWorkbench,
    openImageInWorkbench,
    canOpenImageInWorkbench
  } = useData();

  return useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target === null) return;

      // Image click: open in workbench image viewer
      const image = target.closest("img");
      if (
        image instanceof HTMLImageElement &&
        rootContains(image)
      ) {
        const src = image.getAttribute("src") ?? image.currentSrc;
        const alt = image.getAttribute("alt") ?? null;
        const attachment = imageAttachmentFromDataUrl(src, alt) ?? {
          id: `markdown-image-${src}`,
          mediaType: "image/png",
          data: "",
          label: alt,
          source: src
        };
        if (canOpenImageInWorkbench(attachment)) {
          event.preventDefault();
          void openImageInWorkbench(attachment);
        }
        return;
      }

      // Link click: classify and route
      const anchor = target.closest("a");
      if (anchor instanceof HTMLAnchorElement && rootContains(anchor)) {
        const href = anchor.getAttribute("href") ?? "";
        const classified = classifyActionTarget(href);
        if (classified !== null) {
          event.preventDefault();
          if (classified.kind === "url") {
            void openUrlInWorkbench(classified.value, anchor.textContent ?? classified.label);
          } else if (isFileOpenTarget(classified)) {
            void openFileInWorkbench(classified.value);
          } else {
            void revealPathInWorkbench(classified.value);
          }
        }
        return;
      }

      // Inline code click: classify file paths / URLs
      const code = target.closest("code");
      if (
        code instanceof HTMLElement &&
        rootContains(code) &&
        code.closest("pre") === null
      ) {
        const classified = classifyActionTarget(code.textContent ?? "");
        if (classified === null) return;
        event.preventDefault();
        if (classified.kind === "url") {
          void openUrlInWorkbench(classified.value, classified.label);
        } else if (isFileOpenTarget(classified)) {
          void openFileInWorkbench(classified.value);
        } else {
          void revealPathInWorkbench(classified.value);
        }
      }
    },
    [
      canOpenImageInWorkbench,
      openFileInWorkbench,
      openImageInWorkbench,
      openUrlInWorkbench,
      revealPathInWorkbench,
      rootContains
    ]
  );
}

// ---- Exported hook for the root container ----

export function useLyraRichTextClickHandler(
  rootRef: { current: HTMLElement | null }
) {
  const rootContains = useCallback(
    (el: Element | null) => rootRef.current?.contains(el) === true,
    [rootRef]
  );
  return useRichTextClickHandler(rootContains);
}

