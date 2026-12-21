import { useEffect, useRef } from "react";
import type { AgentSessionHistoryCategory, AgentSessionHistorySurfaceProps } from "./types";

export const useSessionHistoryLocate = (
  request: AgentSessionHistorySurfaceProps["locateRequest"],
  selectCategory: (category: AgentSessionHistoryCategory) => void,
  previewSession: (id: string) => unknown,
  selectBrowserEntry: (id: string) => void
): void => {
  const handledKey = useRef(0);
  useEffect(() => {
    if (request == null || request.requestKey === handledKey.current) return;
    handledKey.current = request.requestKey;
    const { target } = request;
    if (target.kind === "session") {
      selectCategory((target.category as string) === "project-sessions" ? "sessions" : target.category);
      void previewSession(target.sessionId);
    } else {
      selectCategory("browser-history");
      selectBrowserEntry(target.entryId);
    }
  }, [request, selectCategory, previewSession, selectBrowserEntry]);
};
