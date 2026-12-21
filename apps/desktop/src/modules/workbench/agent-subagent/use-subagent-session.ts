import { useEffect, useMemo, useState } from "react";
import type { AgentRuntimeEvent, AgentSessionSnapshot } from "../../../shared/agent";
import {
  agentSessionToChatMessages,
  agentSessionToSessionMeta,
  applyAgentRuntimeEventToSnapshot,
  mergeRunningSessionSnapshot,
  normalizeAgentSessionSnapshot
} from "../agent-session-view-model";
import { createDataProviderValue } from "../ai-panel/lyra-agents";
import type { AgentSubagentSurfaceProps } from "./types";

const eventSessionId = (event: AgentRuntimeEvent): string | null => {
  if (event.kind === "sessionSnapshot") {
    return event.snapshot.id;
  }
  if ("sessionId" in event && typeof event.sessionId === "string") {
    return event.sessionId;
  }
  return null;
};

const adoptSessionSnapshot = (
  current: AgentSessionSnapshot | null,
  incoming: AgentSessionSnapshot
): AgentSessionSnapshot => {
  if (current === null) {
    return incoming;
  }
  const merged = mergeRunningSessionSnapshot(current, incoming);
  if (current.follow.running && incoming.follow.running !== true
    && incoming.messages.length < current.messages.length) {
    return {
      ...merged,
      follow: current.follow,
      turnStatus: current.turnStatus,
      activeTurnId: current.activeTurnId ?? null
    };
  }
  return merged;
};

export const useSubagentSession = (
  desktopApi: AgentSubagentSurfaceProps["desktopApi"], subagentId: string, unavailable: string
) => {
  const agent = desktopApi?.agent;
  const [snapshot, setSnapshot] = useState<AgentSessionSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    if (agent === undefined) {
      setLoading(false);
      setError(unavailable);
      return undefined;
    }
    setLoading(true);
    setError(null);
    let hasLiveSnapshot = false;
    const unsubscribe = agent.onEvent((event: AgentRuntimeEvent) => {
      const sessionId = eventSessionId(event);
      if (sessionId !== subagentId) {
        return;
      }
      hasLiveSnapshot = true;
      setSnapshot((current) => {
        if (event.kind === "sessionSnapshot") {
          return adoptSessionSnapshot(current, normalizeAgentSessionSnapshot(event.snapshot));
        }
        if (current === null) {
          return current;
        }
        return applyAgentRuntimeEventToSnapshot(current, event);
      });
      setLoading(false);
    });
    void agent.readSession({ sessionId: subagentId }).then((next) => {
      if (disposed) {
        return;
      }
      const incoming = normalizeAgentSessionSnapshot(next);
      setSnapshot((current) => adoptSessionSnapshot(current, incoming));
      setLoading(false);
    }).catch((cause: unknown) => {
      if (disposed) {
        return;
      }
      setLoading(false);
      if (hasLiveSnapshot) {
        return;
      }
      setSnapshot(null);
      setError(cause instanceof Error ? cause.message : String(cause));
    });
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [agent, unavailable, subagentId]);

  return { snapshot, loading, error };
};

export const useSubagentViewModel = ({
  labels,
  state,
  desktopApi,
  onOpenFile,
  onOpenUrl,
  onRevealPath,
  onOpenSubagent
}: AgentSubagentSurfaceProps) => {
  const { snapshot, loading, error } = useSubagentSession(desktopApi, state.subagentId, labels.unavailable);
  const messages = useMemo(
    () => agentSessionToChatMessages(snapshot).map((message) => ({
      ...message,
      rollback: null
    })),
    [snapshot]
  );
  const dataValue = useMemo(() => createDataProviderValue({
    session: agentSessionToSessionMeta(snapshot),
    messages,
    isTurnRunning: snapshot?.follow.running === true,
    followActivity: snapshot?.follow.activity ?? null,
    ...(onOpenFile === undefined ? {} : { openFileInWorkbench: async (filePath) => { onOpenFile(filePath); } }),
    ...(onOpenUrl === undefined ? {} : { openUrlInWorkbench: async (url, title) => { onOpenUrl(url, title); } }),
    ...(onRevealPath === undefined ? {} : { revealPathInWorkbench: async (filePath) => { onRevealPath(filePath); } }),
    ...(onOpenSubagent === undefined
      ? {}
      : {
          openSubagent: (subagentId: string) => {
            onOpenSubagent({
              parentSessionId: state.parentSessionId,
              subagentId
            });
          }
        })
  }), [messages, onOpenFile, onOpenUrl, onOpenSubagent, onRevealPath, snapshot, state.parentSessionId]);

  if (loading && snapshot === null) {
    return { status: "loading" as const, title: labels.loading };
  }
  if (snapshot === null) {
    return { status: "empty" as const, title: error ?? labels.unavailable };
  }
  return { status: "ready" as const, messages, dataValue };
};
