import { useEffect, useRef, useState } from "react";
import { renderOfficeFile } from "@lyra/office-render";

import type { LyraDesktopApi } from "../../../shared/desktop-bridge";

export const useOfficePreview = (desktopApi: LyraDesktopApi | null, filePath: string) => {
  const office = desktopApi?.office;
  const hostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !office) {
      setStatus("error");
      setMessage("Office preview is unavailable.");
      return;
    }
    let cancelled = false;
    let teardown: (() => void) | undefined;
    setStatus("loading");
    setMessage(null);
    setDetail(null);
    void (async () => {
      try {
        const preview = await office.preview({ path: filePath });
        if (cancelled) return;
        const handle = await renderOfficeFile(host, preview, () => cancelled, (next) => {
          if (!cancelled) setDetail(next);
        });
        if (!handle) return;
        if (cancelled) {
          handle.destroy();
          return;
        }
        teardown = () => handle.destroy();
        setStatus("ready");
      } catch (error) {
        if (!cancelled) {
          setStatus("error");
          setMessage(error instanceof Error ? error.message : String(error));
        }
      }
    })();
    return () => {
      cancelled = true;
      teardown?.();
      host.replaceChildren();
    };
  }, [office, filePath]);

  return { hostRef, status, message, detail };
};
