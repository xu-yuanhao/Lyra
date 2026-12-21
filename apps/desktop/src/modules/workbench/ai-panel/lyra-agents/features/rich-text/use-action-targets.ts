import { useState } from "react";

import type { AgentImageAttachment, ToolActionTarget } from "../../core/types";
import { useData } from "../../data/DataProvider";
import {
  classifyActionTarget,
  imageAttachmentFromActionTarget,
  imageAttachmentFromDataUrl,
  imagePreviewSource,
  isFileOpenTarget,
  isImageFileReference,
  localImagePreviewSource,
  splitActionText,
  type ActionTarget
} from "./action-targets-model";

export const useActionTextSegments = (text: string) => {
  const { openUrlInWorkbench, openFileInWorkbench, revealPathInWorkbench } = useData();
  return splitActionText(text).map((segment) => {
    if (segment.kind === "text") return segment;
    const { target } = segment;
    return {
      ...segment,
      open: () => {
        if (target.kind === "url") {
          void openUrlInWorkbench(target.value, target.label).catch(() => undefined);
        } else if (isFileOpenTarget(target)) {
          void openFileInWorkbench(target.value).catch(() => undefined);
        } else {
          void revealPathInWorkbench(target.value).catch(() => undefined);
        }
      }
    };
  });
};

export const useActionTargetButton = (target: ActionTarget) => {
  const {
    openUrlInWorkbench,
    openFileInWorkbench,
    revealPathInWorkbench,
    revealSensitiveValueToUser
  } = useData();
  const [revealedValue, setRevealedValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const open = () => {
    if (target.kind === "secret") {
      if (target.secretRef === undefined) return;
      setBusy(true);
      void revealSensitiveValueToUser(target.secretRef)
        .then((value) => setRevealedValue(value))
        .finally(() => setBusy(false));
      return;
    }
    if (target.kind === "url") {
      void openUrlInWorkbench(target.value, target.label).catch(() => undefined);
    } else if (isFileOpenTarget(target)) {
      void openFileInWorkbench(target.value).catch(() => undefined);
    } else {
      void revealPathInWorkbench(target.value).catch(() => undefined);
    }
  };
  return {
    open,
    revealedValue: target.kind === "secret" ? revealedValue : null,
    label: busy ? "Loading..." : target.label
  };
};

export const useActionTargetRows = (targets: readonly ToolActionTarget[] | undefined) => {
  const {
    openUrlInWorkbench,
    openFileInWorkbench,
    openImageInWorkbench,
    canOpenImageInWorkbench,
    revealSensitiveValueToUser
  } = useData();
  const openableTargets = (targets ?? []).filter((target) => {
    if (target.kind === "secret") {
      return target.secretRef !== undefined;
    }
    if (target.kind === "url") return target.value.trim().length > 0;
    if ((target.mediaType ?? "").toLowerCase().startsWith("image/")) {
      return canOpenImageInWorkbench({
        id: `tool-target-${target.value}`,
        mediaType: target.mediaType ?? "image/png",
        data: "",
        label: target.label,
        source: target.value,
        width: target.width ?? null,
        height: target.height ?? null
      });
    }
    return target.value.trim().length > 0;
  });
  const rows = openableTargets.map((target) => {
    const open = () => {
      if (target.kind === "secret") return;
      if ((target.mediaType ?? "").toLowerCase().startsWith("image/")) {
        void openImageInWorkbench({
          id: `tool-target-${target.value}`,
          mediaType: target.mediaType ?? "image/png",
          data: "",
          label: target.label,
          source: target.value,
          width: target.width ?? null,
          height: target.height ?? null
        }).catch(() => undefined);
        return;
      }
      if (target.kind === "url") {
        void openUrlInWorkbench(target.value, target.label).catch(() => undefined);
        return;
      }
      void openFileInWorkbench(target.value).catch(() => undefined);
    };
    return { target, open };
  });
  return { rows, revealSensitiveValueToUser };
};

export const useClickableImageModel = (
  src: string | undefined,
  alt: string | null | undefined,
  image: AgentImageAttachment | null | undefined,
  allowTargetFallback: boolean
) => {
  const {
    openFileInWorkbench,
    openImageInWorkbench,
    canOpenImageInWorkbench,
    session
  } = useData();
  const displaySrc = src === undefined
    ? (image === undefined || image === null ? undefined : imagePreviewSource(image, session.workingDir))
    : (localImagePreviewSource(src, image?.mediaType, session.workingDir)
      ?? (isImageFileReference(src) ? undefined : src));
  const dataImage = displaySrc === undefined
    ? null
    : imageAttachmentFromDataUrl(displaySrc, alt ?? null);
  const target = src === undefined || allowTargetFallback === false
    ? null
    : classifyActionTarget(src);
  const targetImage = imageAttachmentFromActionTarget(target, alt ?? null);
  const imageToOpen = image ?? dataImage ?? targetImage;
  const canOpenImage = imageToOpen !== null && canOpenImageInWorkbench(imageToOpen);
  const canOpenTarget = imageToOpen === null && target !== null && target.kind !== "url";
  const canOpen = canOpenImage || canOpenTarget;

  const open = () => {
    if (canOpenImage && imageToOpen !== null) {
      void openImageInWorkbench(imageToOpen).catch(() => undefined);
      return;
    }
    if (target?.kind === "file") {
      void openFileInWorkbench(target.value).catch(() => undefined);
    }
  };

  if (displaySrc === undefined && !canOpenImage) return null;
  return { displaySrc, onOpen: canOpen ? open : null };
};
