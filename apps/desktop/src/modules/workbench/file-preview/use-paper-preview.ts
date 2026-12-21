import { useEffect, useState } from "react";
import { fileExists, type FilePreviewHost } from "./detect-html-preview";
import { filePreviewUrl } from "./kinds";

const siblingWithExtension = (filePath: string, extension: string): string => {
  const slash = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
  const dot = filePath.lastIndexOf(".");
  if (dot <= slash) {
    return `${filePath}.${extension}`;
  }
  return `${filePath.slice(0, dot)}.${extension}`;
};

export const usePaperPreview = (filePath: string, host?: FilePreviewHost) => {
  const isPdf = filePath.toLowerCase().endsWith(".pdf");
  const [result, setResult] = useState<{ source: string; pdfPath: string | null } | null>(null);

  useEffect(() => {
    setResult(null);
    if (isPdf) return;
    let cancelled = false;
    const candidate = siblingWithExtension(filePath, "pdf");
    void fileExists(candidate, host).then((exists) => {
      if (cancelled) {
        return;
      }
      setResult({ source: filePath, pdfPath: exists ? candidate : null });
    });
    return () => {
      cancelled = true;
    };
  }, [filePath, host, isPdf]);

  if (isPdf) return { kind: "pdf", url: filePreviewUrl(filePath) } as const;
  if (result?.source !== filePath) return { kind: "loading" } as const;
  return result.pdfPath === null
    ? { kind: "markdown" } as const
    : { kind: "pdf", url: filePreviewUrl(result.pdfPath) } as const;
};
