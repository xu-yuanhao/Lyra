import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type SyntheticEvent
} from "react";

import type { AgentImageAttachment } from "../../core/types";
import { useOptionalData } from "../../data/DataProvider";
import {
  imagePreviewSource,
  imagePreviewSourceFromSource,
  isImageFileReference
} from "../rich-text/action-targets-model";
import {
  applyImageSizes,
  aspectKindFromSize,
  canFillWidth,
  groupMediaCardRuns,
  isBannerImage,
  isCompactIntrinsicImage,
  mediaTypeFromSrc,
  resolveMediaLayout,
  type MediaImage,
  type MediaToken
} from "./layout";

const ASPECT_CLASS: Record<string, string> = {
  ultraWide: "is-ultra-wide",
  landscape: "is-landscape",
  squareLike: "is-square",
  portrait: "is-portrait",
  ultraTall: "is-ultra-tall"
};

export const displaySrcForMediaImage = (
  image: MediaImage,
  workingDir?: string | null
): string | undefined => {
  if (image.attachment !== undefined) {
    return imagePreviewSource(image.attachment, workingDir)
      ?? imagePreviewSourceFromSource(image.src, image.attachment.mediaType, workingDir);
  }
  const fromSource = imagePreviewSourceFromSource(image.src, mediaTypeFromSrc(image.src), workingDir);
  if (fromSource !== undefined) {
    return fromSource;
  }
  if (image.src.length === 0 || isImageFileReference(image.src)) {
    return undefined;
  }
  return image.src;
};

export const mediaImageFromAttachment = (image: AgentImageAttachment): MediaImage => {
  const src = imagePreviewSource(image) ?? image.source?.trim() ?? "";
  const width = image.width ?? undefined;
  const height = image.height ?? undefined;
  return {
    id: image.id,
    src,
    attachment: image,
    ...(image.label !== undefined && image.label !== null && image.label.length > 0
      ? { alt: image.label }
      : {}),
    ...(width !== undefined && width > 0 ? { intrinsicWidth: width } : {}),
    ...(height !== undefined && height > 0 ? { intrinsicHeight: height } : {})
  };
};

const attachmentsInGroup = (group: readonly MediaImage[]): AgentImageAttachment[] => {
  const attachments: AgentImageAttachment[] = [];
  for (const item of group) {
    if (item.attachment !== undefined) {
      attachments.push(item.attachment);
    }
  }
  return attachments;
};

export const useAdaptiveImageModel = ({
  image,
  group,
  index = 0,
  className,
  presentation = "natural",
  fill = false,
  containerWidth = 720,
  onDimensions
}: {
  readonly image: MediaImage;
  readonly group?: readonly MediaImage[];
  readonly index?: number;
  readonly className?: string;
  readonly presentation?: "frame" | "natural";
  readonly fill?: boolean;
  readonly containerWidth?: number;
  readonly onDimensions?: (id: string, width: number, height: number) => void;
}) => {
  const data = useOptionalData();
  const workingDir = data?.session.workingDir;
  const [loadedSize, setLoadedSize] = useState<{ width: number; height: number } | null>(null);
  const displaySrc = displaySrcForMediaImage(image, workingDir);
  const width = loadedSize?.width ?? image.intrinsicWidth;
  const height = loadedSize?.height ?? image.intrinsicHeight;
  const kind = aspectKindFromSize(width, height);
  const sizedImage = {
    ...image,
    ...(width === undefined ? {} : { intrinsicWidth: width }),
    ...(height === undefined ? {} : { intrinsicHeight: height })
  };
  const banner = isBannerImage(sizedImage);
  const bleed = presentation === "natural" && fill === false && banner && canFillWidth(sizedImage, containerWidth);
  const budget = presentation === "natural" && fill === false && banner && canFillWidth(sizedImage, containerWidth) === false;
  const small = presentation === "natural" && isCompactIntrinsicImage(sizedImage);
  const viewerGroup = group ?? [image];
  const attachment = image.attachment;
  const canOpen = attachment !== undefined
    && data !== null
    && data.canOpenImageInWorkbench(attachment);
  const pending = width === undefined || height === undefined;
  const framed = presentation === "frame";
  const classes = [
    "lyra-agents-action-image-button",
    "lyra-agents-adaptive-image",
    framed ? "is-frame" : "is-natural",
    pending ? "is-pending" : "",
    small ? "is-small" : "",
    budget ? "is-budget" : "",
    fill || bleed ? "is-ultra-wide" : (kind === null ? "" : (ASPECT_CLASS[kind] ?? "")),
    className
  ].filter((value): value is string => typeof value === "string" && value.length > 0).join(" ");

  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const node = event.currentTarget;
    if (node.naturalWidth <= 0 || node.naturalHeight <= 0) {
      return;
    }
    setLoadedSize((current) => {
      if (current?.width === node.naturalWidth && current.height === node.naturalHeight) {
        return current;
      }
      return { width: node.naturalWidth, height: node.naturalHeight };
    });
    onDimensions?.(image.id, node.naturalWidth, node.naturalHeight);
  };

  const open = () => {
    if (data === null || attachment === undefined || !canOpen) {
      return;
    }
    const groupAttachments = attachmentsInGroup(viewerGroup);
    void (groupAttachments.length > 1
      ? data.openImageInWorkbench(attachment, { group: groupAttachments, index })
      : data.openImageInWorkbench(attachment)
    ).catch(() => undefined);
  };

  return {
    displaySrc,
    framed,
    classes,
    canOpen,
    handleLoad,
    open
  };
};

export const useMediaStackModel = (images: readonly MediaImage[]) => {
  const data = useOptionalData();
  const layers = images.slice(0, 3);
  const front = images[0];
  const canOpen = front?.attachment !== undefined
    && data !== null
    && data.canOpenImageInWorkbench(front.attachment);

  const open = () => {
    if (data === null || front?.attachment === undefined || !canOpen) {
      return;
    }
    const groupAttachments = attachmentsInGroup(images);
    void (groupAttachments.length > 0
      ? data.openImageInWorkbench(front.attachment, { group: groupAttachments, index: 0 })
      : data.openImageInWorkbench(front.attachment)
    ).catch(() => undefined);
  };

  const workingDir = data?.session.workingDir;
  const renderedLayers = [...layers].reverse().map((image, reverseIndex) => ({
    id: image.id,
    depth: layers.length - 1 - reverseIndex,
    src: displaySrcForMediaImage(image, workingDir)
  }));

  return { renderedLayers, count: images.length, open };
};

export const useChatMediaLayout = (tokens: readonly MediaToken[]) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(720);
  const [sizes, setSizes] = useState<Record<string, { width: number; height: number }>>({});
  const sizedTokens = useMemo(() => applyImageSizes(tokens, sizes), [sizes, tokens]);
  const segments = useMemo(
    () => resolveMediaLayout(sizedTokens, { containerWidth }),
    [sizedTokens, containerWidth]
  );
  const runs = useMemo(
    () => groupMediaCardRuns(segments, { containerWidth }),
    [segments, containerWidth]
  );
  const onDimensions = useCallback((id: string, width: number, height: number) => {
    setSizes((current) => {
      const existing = current[id];
      if (existing?.width === width && existing.height === height) {
        return current;
      }
      return {
        ...current,
        [id]: { width, height }
      };
    });
  }, []);

  useLayoutEffect(() => {
    const node = rootRef.current;
    if (node === null) {
      return;
    }
    const apply = () => {
      const width = node.clientWidth;
      if (width > 0) {
        setContainerWidth(width);
      }
    };
    apply();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return { rootRef, containerWidth, runs, onDimensions };
};
