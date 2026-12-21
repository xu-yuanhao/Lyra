import { useCallback, useEffect, useState } from "react";
import type {
  AgentPrivateTerminalSnapshot,
  LyraDesktopApi
} from "../../../../../../shared/desktop-bridge";
import type { SessionMeta } from "../../core/types";

export const useBackgroundTerminals = (session: SessionMeta, desktopApi: LyraDesktopApi | null) => {
  const [privateTerminals, setPrivateTerminals] = useState<readonly AgentPrivateTerminalSnapshot[]>(
    []
  );

  const refresh = useCallback(async () => {
    const sessionId = typeof session.id === "string" ? session.id.trim() : "";
    if (desktopApi?.agent?.listPrivateTerminals == null || sessionId.length === 0) {
      setPrivateTerminals([]);
      return;
    }
    const listed = await desktopApi.agent
      .listPrivateTerminals({
        sessionId
      })
      .catch(() => []);
    setPrivateTerminals(listed);
  }, [desktopApi, session.id]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 3_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [refresh]);

  const closePrivate = useCallback(
    async (terminalSessionId: string) => {
      const sessionId = typeof session.id === "string" ? session.id.trim() : "";
      if (desktopApi?.agent?.closePrivateTerminal == null || sessionId.length === 0) {
        return;
      }
      await desktopApi.agent.closePrivateTerminal({
        sessionId,
        terminalSessionId
      });
      await refresh();
    },
    [desktopApi, refresh, session.id]
  );

  return { privateTerminals, closePrivate };
};
