import { useEffect, useState } from "react";
import { detectHtmlPreviewPlan, startHtmlPreviewCommand, type FilePreviewHost } from "./detect-html-preview";

export const useHtmlPreview = (filePath: string, host?: FilePreviewHost) => {
  const [preview, setPreview] = useState<
    { kind: "loading" | "inline" } | { kind: "frame"; url: string }
  >({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    setPreview({ kind: "loading" });
    void detectHtmlPreviewPlan(filePath, host).then((plan) => {
      if (cancelled) return;
      if (plan.kind === "command") {
        void startHtmlPreviewCommand(plan, host);
        setPreview({ kind: "frame", url: plan.url });
      } else {
        setPreview({ kind: "inline" });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [filePath, host]);

  return preview;
};
