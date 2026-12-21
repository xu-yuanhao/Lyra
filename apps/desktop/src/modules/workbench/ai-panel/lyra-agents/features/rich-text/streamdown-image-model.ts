// ---- Image safety + local path rewrite (ported from @lyra/markdown-render) ----

export const isSafeMarkdownImageSrc = (value: string): boolean => {
  const src = value.trim();
  if (src.length === 0 || src.startsWith("//")) {
    return false;
  }
  if (/^data:/iu.test(src)) {
    return /^data:image\/[a-z0-9.+-]+;base64,/iu.test(src);
  }
  const protocolMatch = /^([a-z][a-z0-9+.-]*):/iu.exec(src);
  if (protocolMatch === null) {
    return true;
  }
  return ["http", "https", "file", "lyra-file", "blob"].includes(
    protocolMatch[1]?.toLowerCase() ?? ""
  );
};

export const isLocalFilePath = (src: string): boolean =>
  (src.startsWith("/") && !src.startsWith("//")) ||
  /^[A-Za-z]:[\\/]/.test(src) ||
  /^file:\/\//i.test(src);

export const rewriteLocalImagePath = (src: string): string => {
  if (!isLocalFilePath(src)) return src;
  let filePath = src;
  if (/^file:\/\//i.test(src)) {
    try {
      filePath = decodeURIComponent(new URL(src).pathname);
    } catch {
      return src;
    }
  }
  return `lyra-file://preview?path=${encodeURIComponent(filePath)}`;
};
