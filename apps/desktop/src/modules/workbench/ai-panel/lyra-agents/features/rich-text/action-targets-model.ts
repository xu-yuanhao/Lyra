import type { AgentImageAttachment, ToolActionTarget } from "../../core/types";
import { parseWorkbenchPathTarget } from "../../../lyra-agent-data-provider-runtime";

export type ActionTarget = ToolActionTarget;

export type TextSegment =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "target"; readonly target: ActionTarget };

const URL_PATTERN = "(?:https?:\\/\\/|www\\.|localhost(?::\\d+)?(?:\\/|(?=[\\s),.;!?，。；！？]|$)))[^\\s<>\"'`]*";
const FILE_URL_PATTERN = "file:\\/\\/[^\\s<>\"'`]+";
const ABSOLUTE_PATH_PATTERN = "\\/(?:Users|Volumes|tmp|var|private|opt|etc|home|Applications)\\/[^\\s<>\"'`]+";
const HOME_PATH_PATTERN = "~\\/[^\\s<>\"'`]+";
const PROJECT_PATH_PATTERN = "(?:(?:\\.{1,2}\\/)|(?:apps|crates|web|scripts|packages|vendor|docs|target|参考)\\/)[^\\s<>\"'`]+";
const BARE_FILE_PATTERN = "(?:README\\.md|Cargo\\.toml|package\\.json|pnpm-lock\\.yaml|tsconfig\\.json|vite\\.config\\.[cm]?[jt]s|[A-Za-z0-9_.-]+\\.(?:ts|tsx|js|jsx|json|rs|md|mdx|css|scss|html|png|jpe?g|gif|webp|svg|avif|heic|toml|yaml|yml|lock))(?:[:#][^\\s<>\"'`]+)?";

const ACTION_TOKEN_PATTERN = new RegExp(
  [URL_PATTERN, FILE_URL_PATTERN, ABSOLUTE_PATH_PATTERN, HOME_PATH_PATTERN, PROJECT_PATH_PATTERN, BARE_FILE_PATTERN].join("|"),
  "giu"
);

const IMAGE_DATA_URL_PATTERN = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/iu;
const IMAGE_EXTENSION_PATTERN = /\.(?:png|jpe?g|gif|webp|bmp|ico|tiff?|svg|avif|heic|heif|jxl|exr|hdr|dpx|dds|tga|psd|psb|fits?|dcm|dicom|cr2|nef|arw|dng|orf|raf|rw2)(?=$|[:#?])/iu;
const CONFIG_BASENAME_PATTERN = /^(?:README\.md|Cargo\.toml|package\.json|pnpm-lock\.yaml|tsconfig\.json|vite\.config\.[cm]?[jt]s)$/iu;
const FILE_EXTENSION_PATTERN = /\.[A-Za-z0-9]{1,12}(?=$|[:#?])/u;

const stripOuterPunctuation = (value: string): string => {
  let result = value.trim();
  while (/^[([{"'“‘]/u.test(result)) {
    result = result.slice(1);
  }
  while (/[)\].,;:!?，。；：！？、"'”’}]$/u.test(result)) {
    result = result.slice(0, -1);
  }
  return result;
};

const normalizeUrl = (value: string): string => {
  if (/^www\./iu.test(value)) {
    return `https://${value}`;
  }
  if (/^localhost(?::\d+)?(?:\/|$)/iu.test(value)) {
    return `http://${value}`;
  }
  return value;
};

const pathWithoutLocation = (value: string): string =>
  value
    .replace(/#L\d+(?:-L\d+)?$/iu, "")
    .replace(/:\d+(?::\d+)?$/u, "");

const pathBasename = (value: string): string => {
  const normalized = pathWithoutLocation(value.trim()).replace(/\\/g, "/").replace(/\/+$/u, "");
  const separatorIndex = normalized.lastIndexOf("/");
  return separatorIndex >= 0 ? normalized.slice(separatorIndex + 1) : normalized;
};

export const isFileOpenTarget = (target: ActionTarget): boolean => {
  if (target.kind !== "file") {
    return false;
  }
  const basename = pathBasename(target.value);
  return CONFIG_BASENAME_PATTERN.test(basename) || FILE_EXTENSION_PATTERN.test(basename);
};

export const isProbablyTruncatedFileReference = (value: string): boolean => {
  const candidate = stripOuterPunctuation(value);
  return (
    candidate.startsWith(".../")
    || candidate.startsWith("…/")
    || candidate.includes("/.../")
    || candidate.includes("/…/")
  );
};

export const isLocalFileReference = (value: string): boolean => {
  const candidate = stripOuterPunctuation(value);
  if (candidate.length === 0) {
    return false;
  }
  if (isProbablyTruncatedFileReference(candidate)) {
    return false;
  }
  if (/^https?:\/\//iu.test(candidate) || /^www\./iu.test(candidate)) {
    return false;
  }
  if (/^file:\/\//iu.test(candidate)) {
    return true;
  }
  if (/^(?:\/|~\/|\.{1,2}\/|[A-Za-z]:[\\/])/u.test(candidate)) {
    return true;
  }
  if (/^(?:apps|crates|web|scripts|packages|vendor|docs|target|参考)\//u.test(candidate)) {
    return true;
  }
  const withoutLocation = pathWithoutLocation(candidate);
  if (CONFIG_BASENAME_PATTERN.test(withoutLocation)) {
    return true;
  }
  return withoutLocation.includes("/") && FILE_EXTENSION_PATTERN.test(withoutLocation);
};

export const classifyActionTarget = (value: string): ActionTarget | null => {
  const label = stripOuterPunctuation(value);
  if (label.length === 0) {
    return null;
  }
  if (/^(?:https?:\/\/|www\.|localhost(?::\d+)?(?:\/|$))/iu.test(label)) {
    return {
      kind: "url",
      label,
      value: normalizeUrl(label)
    };
  }
  if (isLocalFileReference(label)) {
    return {
      kind: "file",
      label,
      value: label
    };
  }
  return null;
};

const isMatchInsideEllipsisPath = (
  source: string,
  matchIndex: number,
  raw: string
): boolean =>
  raw.startsWith("../")
  && matchIndex > 0
  && source[matchIndex - 1] === ".";

const isRemoteOrDataImageSrc = (value: string): boolean =>
  /^(?:https?:\/\/|www\.|localhost(?::\d+)?(?:\/|$)|data:)/iu.test(value)
  || (/^[a-z][a-z0-9+.-]*:/iu.test(value)
    && !/^file:/iu.test(value)
    && !/^[A-Za-z]:[\\/]/u.test(value));

const isAbsoluteFsPath = (value: string): boolean =>
  value.startsWith("/") || /^[A-Za-z]:[\\/]/u.test(value);

export const isImageFileReference = (value: string): boolean => {
  const candidate = stripOuterPunctuation(value);
  if (candidate.length === 0 || isRemoteOrDataImageSrc(candidate)) {
    return false;
  }
  return IMAGE_EXTENSION_PATTERN.test(pathWithoutLocation(candidate));
};

export const imageAttachmentFromDataUrl = (
  src: string,
  label?: string | null
): AgentImageAttachment | null => {
  const match = IMAGE_DATA_URL_PATTERN.exec(src.trim());
  if (match === null) {
    return null;
  }
  const data = (match[2] ?? "").trim();
  if (data.length === 0) {
    return null;
  }
  return {
    id: `inline-image-${Date.now().toString(36)}`,
    mediaType: match[1] ?? "image/png",
    data,
    label: label ?? null,
    source: "inline-data-url"
  };
};

export const imageAttachmentFromActionTarget = (
  target: ActionTarget | null,
  label?: string | null
): AgentImageAttachment | null => {
  if (target === null) {
    return null;
  }
  if (target.kind === "file" && !IMAGE_EXTENSION_PATTERN.test(pathWithoutLocation(target.value))) {
    return null;
  }
  return {
    id: `image-source-${target.value}`,
    mediaType: "image/png",
    data: "",
    label: label ?? target.label,
    source: target.value
  };
};

const filePathFromPreviewSource = (source: string): string => {
  const trimmed = source.trim();
  if (!/^file:\/\//iu.test(trimmed)) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    const host = url.hostname.length > 0 && url.hostname !== "localhost"
      ? `/${url.hostname}`
      : "";
    const pathname = decodeURIComponent(url.pathname);
    const filePath = `${host}${pathname}`;
    return filePath.replace(/^\/([A-Za-z]:[\\/])/u, "$1");
  } catch {
    return trimmed;
  }
};

export const localImagePreviewSource = (
  source: string,
  mediaType = "image/png",
  workingDir?: string | null
): string | undefined => {
  const trimmed = source.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  if (/^lyra-file:\/\//iu.test(trimmed)) {
    return trimmed;
  }
  if (!isImageFileReference(trimmed)) {
    return undefined;
  }
  const filePath = filePathFromPreviewSource(trimmed);
  const resolved = parseWorkbenchPathTarget(filePath, workingDir)?.path ?? filePath;
  if (!isAbsoluteFsPath(resolved)) {
    return undefined;
  }
  const contentType = mediaType.trim().toLowerCase().startsWith("image/")
    ? mediaType
    : "image/png";
  return `lyra-file://preview?path=${encodeURIComponent(resolved)}&contentType=${encodeURIComponent(contentType)}`;
};

export const imagePreviewSourceFromSource = (
  source: string,
  mediaType = "image/png",
  workingDir?: string | null
): string | undefined => {
  const trimmed = source.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  if (IMAGE_DATA_URL_PATTERN.test(trimmed)) {
    return trimmed;
  }
  const localPreview = localImagePreviewSource(trimmed, mediaType, workingDir);
  if (localPreview !== undefined) {
    return localPreview;
  }
  if (/^www\./iu.test(trimmed)) {
    return `https://${trimmed}`;
  }
  if (/^localhost(?::\d+)?(?:\/|$)/iu.test(trimmed)) {
    return `http://${trimmed}`;
  }
  if (/^https?:\/\//iu.test(trimmed)) {
    return trimmed;
  }
  return undefined;
};

export const imagePreviewSource = (
  image: AgentImageAttachment,
  workingDir?: string | null
): string | undefined => {
  const mediaType = image.mediaType.trim().toLowerCase();
  if (mediaType.startsWith("image/") && (image.data ?? "").trim().length > 0) {
    return `data:${image.mediaType};base64,${image.data}`;
  }
  const source = image.source?.trim() ?? "";
  return imagePreviewSourceFromSource(source, image.mediaType, workingDir);
};

export const splitActionText = (text: string): readonly TextSegment[] => {
  const segments: TextSegment[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(ACTION_TOKEN_PATTERN)) {
    const raw = match[0] ?? "";
    const index = match.index ?? 0;
    if (index > lastIndex) {
      segments.push({ kind: "text", text: text.slice(lastIndex, index) });
    }
    const target = isMatchInsideEllipsisPath(text, index, raw)
      ? null
      : classifyActionTarget(raw);
    if (target === null) {
      segments.push({ kind: "text", text: raw });
    } else {
      segments.push({ kind: "target", target });
    }
    lastIndex = index + raw.length;
  }
  if (lastIndex < text.length) {
    segments.push({ kind: "text", text: text.slice(lastIndex) });
  }
  return segments;
};
