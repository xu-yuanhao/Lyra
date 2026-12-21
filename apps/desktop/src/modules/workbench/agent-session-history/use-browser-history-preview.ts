import { useEffect } from "react";
import type { BrowserHistoryEntry } from "../browser-history/service";
import type { AgentSessionHistorySurfaceProps } from "./types";

export const useBrowserHistoryPreview = (
  pageId: string | undefined,
  entry: BrowserHistoryEntry | null,
  onChange: AgentSessionHistorySurfaceProps["onBrowserHistoryPreviewChange"]
): void => {
  useEffect(() => () => {
    onChange?.(null);
  }, [onChange]);

  useEffect(() => {
    onChange?.(pageId === undefined || entry === null ? null : {
      tabId: pageId,
      url: entry.url,
      title: entry.title
    });
  }, [pageId, entry, onChange]);
};
