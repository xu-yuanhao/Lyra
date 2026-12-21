import { useCallback, useEffect, useState } from "react";
import type { FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { parseAgentSessionProjection, type AgentSessionProjection } from "./model";
import { CORE, labels, restoredString, toMessage } from "./surface-model";

type ModuleJsonValue = FirstPartySurfaceProps["opaqueState"];

export const useAgentSession = ({
  host,
  instanceId,
  opaqueState,
  presentation,
  updateOpaqueState
}: FirstPartySurfaceProps) => {
  const copy = labels(presentation.locale);
  const [session, setSession] = useState<AgentSessionProjection | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const restoredSessionId = restoredString(opaqueState, "sessionId");

  const accept = useCallback((value: unknown) => {
    const next = parseAgentSessionProjection(value);
    setSession(next);
    if (next !== null) {
      updateOpaqueState({ sessionId: next.id });
    }
    setError(null);
    return next;
  }, [updateOpaqueState]);

  const refresh = useCallback(async () => {
    try {
      accept(await host.executeCommand(CORE.readSession, {
        instanceId,
        ...(session?.id === undefined && restoredSessionId.length === 0
          ? {}
          : { sessionId: session?.id ?? restoredSessionId })
      }));
    } catch (cause) {
      setError(toMessage(cause));
    }
  }, [accept, host, instanceId, restoredSessionId, session?.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (session?.turnStatus !== "running") return undefined;
    const timer = window.setInterval(() => void refresh(), 1_200);
    return () => window.clearInterval(timer);
  }, [refresh, session?.turnStatus]);

  const run = async (command: string, input: Record<string, ModuleJsonValue>) => {
    setBusy(true);
    try {
      accept(await host.executeCommand(command, input));
    } catch (cause) {
      setError(toMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const create = () => void run(CORE.createSession, {});
  const text = draft.trim();
  const canSubmit = session !== null && text.length > 0 && !busy;
  const submit = () => {
    if (!canSubmit) return;
    setDraft("");
    updateOpaqueState({ sessionId: session.id });
    void run(CORE.sendTurn, {
      sessionId: session.id,
      text
    });
  };

  const cancel = () => {
    if (session !== null) void run(CORE.cancelTurn, { sessionId: session.id });
  };
  const conversation = session === null ? null : {
    title: session.title,
    statusLine: `${copy.workingDir}: ${session.workingDir || "—"} · ${session.turnStatus}`,
    cancel: session.turnStatus === "running" ? cancel : null,
    messages: session.messages,
    todos: session.todos,
    recentTools: session.tools.slice(-20)
  };
  return { copy, conversation, draft, setDraft, error, busy, refresh, create, canSubmit, submit };
};
