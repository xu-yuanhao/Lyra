import { useEffect, useMemo, useState } from "react";
import type { AgentSessionSummary } from "../../../shared/desktop-bridge";
import { filterBrowserHistoryEntries, type BrowserHistoryEntry } from "../browser-history/service";
import { projectFolderNameFromPath } from "./agent-session-preview-pane";
import type { AgentSessionHistoryCategory } from "./types";

const normalize = (value: string): string => value.trim().toLocaleLowerCase();

export type ProjectSessionGroup = {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly sessions: readonly AgentSessionSummary[];
};

export const RECENT_SESSION_GROUP_ID = "__recent__";

const groupProjectSessions = (
  sessions: readonly AgentSessionSummary[],
  recentGroupName: string
): readonly ProjectSessionGroup[] => {
  const groups = new Map<string, AgentSessionSummary[]>();
  sessions.forEach((session) => {
    const workingDir = session.workingDir?.trim();
    const groupId = workingDir === undefined || workingDir.length === 0
      ? RECENT_SESSION_GROUP_ID
      : workingDir;
    const group = groups.get(groupId);
    if (group === undefined) {
      groups.set(groupId, [session]);
    } else {
      group.push(session);
    }
  });

  return Array.from(groups.entries()).map(([path, groupSessions]) => {
    const isRecentGroup = path === RECENT_SESSION_GROUP_ID;
    return {
      id: path,
      name: isRecentGroup ? recentGroupName : projectFolderNameFromPath(path),
      path: isRecentGroup ? recentGroupName : path,
      sessions: groupSessions
    };
  });
};

const sessionSearchText = (session: AgentSessionSummary): string =>
  normalize([
    session.title,
    session.customTitle,
    session.saveLabel,
    session.shortName
  ].filter(Boolean).join(" "));

const filterSessions = (
  sessions: readonly AgentSessionSummary[],
  query: string
): readonly AgentSessionSummary[] => {
  const normalizedQuery = normalize(query);
  if (normalizedQuery.length === 0) {
    return sessions;
  }
  return sessions.filter((session) => sessionSearchText(session).includes(normalizedQuery));
};

export const useSessionHistoryLists = (
  sessions: readonly AgentSessionSummary[],
  browserHistory: readonly BrowserHistoryEntry[],
  category: AgentSessionHistoryCategory,
  query: string,
  recentGroupName: string,
  reconcilePreview: (sessions: readonly AgentSessionSummary[]) => void
) => {
  const categorySessions = useMemo(() => ({
    sessions: sessions.filter((session) => !session.archived),
    "archived-sessions": sessions.filter((session) => session.archived)
  }), [sessions]);
  const selectedSessions = category === "browser-history"
    ? []
    : categorySessions[category];
  const filteredSessions = useMemo(
    () => filterSessions(selectedSessions, query),
    [query, selectedSessions]
  );
  const filteredBrowserHistory = useMemo(
    () => filterBrowserHistoryEntries(browserHistory, query),
    [browserHistory, query]
  );
  const projectSessionGroups = useMemo(
    () => groupProjectSessions(filteredSessions, recentGroupName),
    [filteredSessions, recentGroupName]
  );

  const [selectedBrowserHistoryEntryId, setSelectedBrowserHistoryEntryId] = useState<string | null>(null);
  useEffect(() => {
    if (category !== "browser-history") return;
    setSelectedBrowserHistoryEntryId((current) =>
      filteredBrowserHistory.some((entry) => entry.id === current)
        ? current
        : filteredBrowserHistory[0]?.id ?? null
    );
  }, [category, filteredBrowserHistory]);

  useEffect(() => {
    if (selectedBrowserHistoryEntryId !== null && !browserHistory.some((entry) => entry.id === selectedBrowserHistoryEntryId)) {
      setSelectedBrowserHistoryEntryId(null);
    }
  }, [browserHistory, selectedBrowserHistoryEntryId]);

  useEffect(() => {
    reconcilePreview(selectedSessions);
  }, [reconcilePreview, selectedSessions]);

  const selectedBrowserHistoryEntry = filteredBrowserHistory.find((entry) => entry.id === selectedBrowserHistoryEntryId) ?? null;
  return {
    categorySessions, filteredSessions, filteredBrowserHistory, projectSessionGroups,
    selectedBrowserHistoryEntryId, selectedBrowserHistoryEntry, setSelectedBrowserHistoryEntryId
  };
};
