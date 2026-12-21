import { createSessionActions } from "./session-actions";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentGitStatusSnapshot, AgentRuntimeEvent, AgentSessionSummary } from "../../../shared/agent";
import { applyAgentRuntimeEventToSnapshot } from "../agent-session-view-model";
import type { AgentSessionHistoryPreviewState, AgentSessionHistoryState, AgentSessionHistorySurfaceProps } from "./types";

const EMPTY_STATE: AgentSessionHistoryState = {
  sessionsDir: null,
  sessions: []
};

export const EMPTY_PREVIEW_STATE: AgentSessionHistoryPreviewState = {
  sessionId: null,
  snapshot: null
};

const runningIdsFromSessions = (sessions: readonly AgentSessionSummary[]): ReadonlySet<string> =>
  new Set(sessions.filter((session) => session.status === "running").map((session) => session.id));

const runtimeEventSessionId = (event: AgentRuntimeEvent): string | null => {
  if (event.kind === "sessionSnapshot") {
    return event.snapshot.id;
  }
  if ("sessionId" in event) {
    return event.sessionId;
  }
  return null;
};

const runtimeEventIsRunning = (event: AgentRuntimeEvent): boolean | null => {
  if (event.kind === "sessionSnapshot") {
    return event.snapshot.turnStatus === "running";
  }
  if (event.kind === "turnStarted" || event.kind === "turnRecovered") {
    return true;
  }
  if (
    event.kind === "turnFinished"
    || event.kind === "turnCompleted"
    || event.kind === "turnFailed"
    || event.kind === "turnInterrupted"
  ) {
    return false;
  }
  if (event.kind === "turnStateChanged") {
    const state = event.state as string;
    return state !== "completed"
      && state !== "cancelled"
      && state !== "cancelled_by_user"
      && state !== "interrupted";
  }
  return null;
};

export const useSessionHistoryData = (
  desktopApi: AgentSessionHistorySurfaceProps["desktopApi"], runtimeUnavailable: string, refreshRequestKey: number,
  onSessionDeleted: AgentSessionHistorySurfaceProps["onSessionDeleted"],
  sessionDisplayTitle: (session: AgentSessionSummary) => string
) => {
  const [state, setState] = useState<AgentSessionHistoryState>(EMPTY_STATE);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [openingSessionId, setOpeningSessionId] = useState<string | null>(null);
  const [preview, setPreview] = useState<AgentSessionHistoryPreviewState>(EMPTY_PREVIEW_STATE);
  const [runningSessionIds, setRunningSessionIds] = useState<ReadonlySet<string>>(() => new Set());
  const [gitByWorkingDir, setGitByWorkingDir] = useState<
    Readonly<Record<string, AgentGitStatusSnapshot | null>>
  >({});
  const gitByWorkingDirRef = useRef(gitByWorkingDir);
  const gitInflightRef = useRef(new Set<string>());
  const refreshRequestKeyRef = useRef(refreshRequestKey);
  const loadSessions = useCallback(async (): Promise<void> => {
    if (desktopApi?.agent === undefined) {
      setState(EMPTY_STATE);
      setRunningSessionIds(new Set());
      setErrorMessage(runtimeUnavailable);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const response = await desktopApi.agent.listSessions({ limit: 500 });
      setState({
        sessionsDir: response.sessionsDir,
        sessions: response.sessions
      });
      setRunningSessionIds(runningIdsFromSessions(response.sessions));
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  }, [desktopApi, runtimeUnavailable]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (refreshRequestKeyRef.current === refreshRequestKey) {
      return;
    }
    refreshRequestKeyRef.current = refreshRequestKey;
    void loadSessions();
  }, [loadSessions, refreshRequestKey]);

  useEffect(() => {
    const agentApi = desktopApi?.agent;
    if (agentApi === undefined) return undefined;
    return agentApi.onEvent((event) => {
      const sessionId = runtimeEventSessionId(event);
      const running = runtimeEventIsRunning(event);
      if (sessionId !== null && running !== null) {
        setRunningSessionIds((current) => {
          const isRunning = current.has(sessionId);
          if (isRunning === running) {
            return current;
          }
          const next = new Set(current);
          if (running) {
            next.add(sessionId);
          } else {
            next.delete(sessionId);
          }
          return next;
        });
      }
      setPreview((current) => {
        if (current.snapshot === null) return current;
        if (event.kind === "sessionSnapshot") {
          if (event.snapshot.id !== current.sessionId) return current;
          return {
            sessionId: event.snapshot.id,
            snapshot: event.snapshot
          };
        }
        if ("sessionId" in event && event.sessionId !== current.sessionId) {
          return current;
        }
        return {
          ...current,
          snapshot: applyAgentRuntimeEventToSnapshot(current.snapshot, event)
        };
      });
    });
  }, [desktopApi]);

  gitByWorkingDirRef.current = gitByWorkingDir;

  const loadGitStatus = useCallback((workingDir: string): void => {
    const trimmed = workingDir.trim();
    if (trimmed.length === 0 || gitInflightRef.current.has(trimmed)) {
      return;
    }
    if (Object.prototype.hasOwnProperty.call(gitByWorkingDirRef.current, trimmed)) {
      return;
    }
    const readGitStatus = desktopApi?.agent?.readGitStatus;
    if (typeof readGitStatus !== "function") {
      return;
    }
    gitInflightRef.current.add(trimmed);
    void readGitStatus({ workingDir: trimmed })
      .then((snapshot) => {
        setGitByWorkingDir((current) => ({ ...current, [trimmed]: snapshot }));
      })
      .catch(() => {
        setGitByWorkingDir((current) => ({ ...current, [trimmed]: null }));
      })
      .finally(() => {
        gitInflightRef.current.delete(trimmed);
      });
  }, [desktopApi]);

  const previewSession = useCallback(async (sessionId: string): Promise<void> => {
    if (desktopApi?.agent === undefined) {
      setErrorMessage(runtimeUnavailable);
      return;
    }
    const workingDir = state.sessions.find((session) => session.id === sessionId)?.workingDir?.trim();
    if (workingDir !== undefined && workingDir.length > 0) {
      loadGitStatus(workingDir);
    }
    setOpeningSessionId(sessionId);
    setPreview((current) => ({
      sessionId,
      snapshot: current.sessionId === sessionId ? current.snapshot : null
    }));
    try {
      const snapshot = await desktopApi.agent.readSession({ sessionId });
      setPreview((current) =>
        current.sessionId === sessionId
          ? { sessionId, snapshot }
          : current
      );
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setOpeningSessionId(null);
    }
  }, [desktopApi, runtimeUnavailable, loadGitStatus, state.sessions]);


  const [operationSessionId, setOperationSessionId] = useState<string | null>(null);

  const refreshAfterMutation = useCallback(async (): Promise<void> => {
    await loadSessions();
  }, [loadSessions]);

  const runSessionAction = useCallback(async (
    sessionId: string,
    action: () => Promise<void>
  ): Promise<void> => {
    setOperationSessionId(sessionId);
    try {
      await action();
      await refreshAfterMutation();
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setOperationSessionId(null);
    }
  }, [refreshAfterMutation]);

  const toggleSaved = useCallback((session: AgentSessionSummary): void => {
    const agentApi = desktopApi?.agent;
    if (agentApi === undefined) {
      setErrorMessage(runtimeUnavailable);
      return;
    }
    void runSessionAction(session.id, () =>
      createSessionActions(agentApi, desktopApi?.files).toggleSaved(session, sessionDisplayTitle(session))
    );
  }, [desktopApi, runtimeUnavailable, runSessionAction, sessionDisplayTitle]);

  const toggleArchived = useCallback((session: AgentSessionSummary): void => {
    const agentApi = desktopApi?.agent;
    if (agentApi === undefined) {
      setErrorMessage(runtimeUnavailable);
      return;
    }
    void runSessionAction(session.id, async () => {
      await agentApi.archiveSession({
        sessionId: session.id,
        archived: !session.archived
      });
    });
  }, [desktopApi, runtimeUnavailable, runSessionAction, sessionDisplayTitle]);

  const submitRename = useCallback(async (
    session: AgentSessionSummary,
    title: string | null
  ): Promise<void> => {
    const agentApi = desktopApi?.agent;
    if (agentApi === undefined) {
      setErrorMessage(runtimeUnavailable);
      return;
    }
    const sessionId = session.id;
    await runSessionAction(sessionId, () =>
      createSessionActions(agentApi, desktopApi?.files).rename(sessionId, title, sessionDisplayTitle(session))
    );
  }, [desktopApi, runtimeUnavailable, runSessionAction, sessionDisplayTitle]);

  const confirmDelete = useCallback(async (session: AgentSessionSummary): Promise<void> => {
    const agentApi = desktopApi?.agent;
    if (agentApi === undefined) {
      setErrorMessage(runtimeUnavailable);
      return;
    }
    const sessionId = session.id;
    await runSessionAction(sessionId, async () => {
      await createSessionActions(agentApi, desktopApi?.files).remove(sessionId);
      setPreview((current) =>
        current.sessionId === sessionId ? EMPTY_PREVIEW_STATE : current
      );
      await onSessionDeleted?.(sessionId);
    });
  }, [
    desktopApi,
    runtimeUnavailable,
    onSessionDeleted,
    runSessionAction
  ]);

  const reconcilePreview = useCallback((sessions: readonly { readonly id: string }[]) => {
    if (loading) return;
    setPreview((current) =>
      current.sessionId === null || sessions.some((session) => session.id === current.sessionId)
        ? current
        : EMPTY_PREVIEW_STATE
    );
  }, [loading]);

  const getSessionRowStatus = (session: AgentSessionSummary) => {
    const workingDir = session.workingDir?.trim() ?? "";
    return {
      running: session.status === "running" || runningSessionIds.has(session.id),
      gitStatus: workingDir.length === 0 ? undefined : gitByWorkingDir[workingDir]
    };
  };

  return { state, loading, errorMessage, openingSessionId, preview, reconcilePreview,
    getSessionRowStatus, previewSession, operationSessionId, toggleSaved, toggleArchived, submitRename, confirmDelete };
};
