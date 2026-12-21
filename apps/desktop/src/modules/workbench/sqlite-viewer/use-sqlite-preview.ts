import { useEffect, useState } from "react";

import type { LyraDesktopApi, SqliteInspectResult } from "../../../shared/desktop-bridge";

export const useSqlitePreview = (desktopApi: LyraDesktopApi | null, filePath: string) => {
  const sqlite = desktopApi?.sqlite;
  const [table, setTable] = useState<string | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<SqliteInspectResult | null>(null);
  const [requestKey, setRequestKey] = useState(0);

  useEffect(() => {
    if (sqlite === undefined) {
      setStatus("error");
      setMessage("SQLite preview is unavailable.");
      return;
    }
    let cancelled = false;
    setStatus("loading");
    setMessage(null);
    void sqlite.inspect({ path: filePath, ...(table === null ? {} : { table }) }).then((next) => {
      if (cancelled) return;
      setResult(next);
      setStatus("ready");
    }).catch((error: unknown) => {
      if (cancelled) return;
      setStatus("error");
      setMessage(error instanceof Error ? error.message : String(error));
    });
    return () => { cancelled = true; };
  }, [sqlite, filePath, table, requestKey]);

  return { result, status, message, onSelectTable: setTable, onRetry: () => setRequestKey((value) => value + 1) };
};
