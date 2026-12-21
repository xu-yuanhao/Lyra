import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { parseAgentHistoryProjection, parseAgentSessionProjection, type AgentHistoryProjection, type AgentSessionProjection } from "./model";
import { CORE, labels, restoredString, toMessage } from "./surface-model";

type ModuleJsonValue = FirstPartySurfaceProps["opaqueState"];

export const useAgentHistory = ({
  host,
  opaqueState,
  presentation,
  updateOpaqueState
}: FirstPartySurfaceProps) => {
  const copy = labels(presentation.locale);
  const [history, setHistory] = useState<AgentHistoryProjection | null>(null);
  const [selected, setSelected] = useState<AgentSessionProjection | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState(
    () => restoredString(opaqueState, "selectedSessionId")
  );
  const restoredSelectionAttemptRef = useRef(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | "saved" | "archived">(() => {
    const restored = restoredString(opaqueState, "category");
    return restored === "saved" || restored === "archived" ? restored : "all";
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setHistory(parseAgentHistoryProjection(
        await host.executeCommand(CORE.listHistory, { limit: 500 })
      ));
      setError(null);
    } catch (cause) {
      setError(toMessage(cause));
    }
  }, [host]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const select = async (sessionId: string) => {
    setBusy(true);
    try {
      setSelected(parseAgentSessionProjection(
        await host.executeCommand(CORE.readHistorySession, { sessionId })
      ));
      setSelectedSessionId(sessionId);
      updateOpaqueState({ category, selectedSessionId: sessionId });
      setError(null);
    } catch (cause) {
      setError(toMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (
      restoredSelectionAttemptRef.current
      || history === null
      || selected !== null
      || selectedSessionId.length === 0
    ) return;
    if (!history.sessions.some((session) => session.id === selectedSessionId)) return;
    restoredSelectionAttemptRef.current = true;
    void select(selectedSessionId);
  }, [history, selected, selectedSessionId]);

  const mutate = async (command: string, input: Record<string, ModuleJsonValue>) => {
    setBusy(true);
    try {
      await host.executeCommand(command, input);
      await refresh();
    } catch (cause) {
      setError(toMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (history?.sessions ?? []).filter((session) => {
      if (category === "saved" && !session.saved) return false;
      if (category === "archived" && !session.archived) return false;
      return needle.length === 0
        || session.title.toLowerCase().includes(needle)
        || session.workingDir?.toLowerCase().includes(needle) === true;
    });
  }, [category, history?.sessions, query]);

  const toggleSaved = (sessionId: string, saved: boolean) => mutate(CORE.saveHistorySession, { sessionId, saved: !saved });
  const toggleArchived = (sessionId: string, archived: boolean) => mutate(CORE.archiveHistorySession, { sessionId, archived: !archived });
  const rename = (sessionId: string, currentTitle: string) => {
    const title = window.prompt(copy.rename, currentTitle);
    if (title !== null) return mutate(CORE.renameHistorySession, { sessionId, title });
  };
  const requestRemove = (sessionId: string) => {
    if (!window.confirm(copy.deleteSessionConfirm)) return;
    setSelected((current) => current?.id === sessionId ? null : current);
    setSelectedSessionId((current) => current === sessionId ? "" : current);
    return mutate(CORE.deleteHistorySession, { sessionId });
  };
  const changeCategory = (value: typeof category) => {
    setCategory(value);
    updateOpaqueState({ category: value, selectedSessionId: selected?.id ?? "" });
  };
  const rows = filtered.map((session) => ({
    id: session.id,
    title: session.title,
    details: `${session.messageCount} ${copy.messages} · ${session.status}`,
    workingDir: session.workingDir ?? "",
    active: selected?.id === session.id,
    savedLabel: session.saved ? copy.unsave : copy.save,
    archiveLabel: session.archived ? copy.unarchive : copy.archive,
    select: () => void select(session.id),
    toggleSaved: () => void toggleSaved(session.id, session.saved),
    toggleArchived: () => void toggleArchived(session.id, session.archived),
    rename: () => void rename(session.id, session.title),
    remove: () => void requestRemove(session.id)
  }));
  const preview = selected === null ? null : {
    title: selected.title,
    details: `${selected.workingDir ?? ""} · ${selected.turnStatus ?? ""}`,
    messages: selected.messages.map(({ id, role, text }) => ({ id, role, text }))
  };
  const filters = (["all", "saved", "archived"] as const).map((id) => ({
    id,
    label: copy[id],
    active: category === id,
    select: () => changeCategory(id)
  }));
  return { copy, preview, query, setQuery, filters, error, busy, refresh, rows };
};
