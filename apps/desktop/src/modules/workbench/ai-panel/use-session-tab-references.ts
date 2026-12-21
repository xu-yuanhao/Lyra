import { useRef } from "react";
import { useData } from "./lyra-agents/data/DataProvider";
import { inlineContentMarkersToDisplayText, inlineReferenceRecords } from "./lyra-agents/features/chat/message-citation";
import type { AiPanelSessionTab, AiPanelSessionTabReferences } from "./session-tabs";

const EMPTY_REFERENCES: AiPanelSessionTabReferences = {
  inlineImages: [],
  fileAttachments: [],
  pageCitations: [],
  transcriptCitations: []
};

export const useSessionTabReferences = (
  sessionId: string | null,
  messages: Parameters<typeof inlineReferenceRecords>[0]
) => {
  const remembered = useRef(new Map<string, AiPanelSessionTabReferences>());
  const live = inlineReferenceRecords(messages);
  if (sessionId !== null && (
    live.inlineImages.length > 0 || live.fileAttachments.length > 0
    || live.pageCitations.length > 0 || live.transcriptCitations.length > 0
  )) {
    remembered.current.set(sessionId, {
      ...live,
      inlineImages: live.inlineImages.map(({ id, mediaType, label, source }) => ({
        id, mediaType, label: label ?? null, source: source ?? null
      }))
    });
  }

  return (tab: AiPanelSessionTab) => tab.sessionId !== null && tab.sessionId === sessionId
    ? live
    : tab.references ?? (tab.sessionId === null ? undefined : remembered.current.get(tab.sessionId)) ?? EMPTY_REFERENCES;
};

export const useSessionTabRows = (
  tabs: readonly AiPanelSessionTab[],
  activeSessionId: string | null,
  activeSessionTabId: string | null,
  fallbackTitle: string
) => {
  const { session, messages, isTurnRunning, createSession } = useData();
  const currentSessionId = session.id?.trim() || null;
  const getReferences = useSessionTabReferences(currentSessionId, messages);
  const effectiveActiveTabId = activeSessionTabId
    ?? tabs.find((tab) => tab.sessionId === activeSessionId)?.tabId
    ?? currentSessionId
    ?? (tabs.length === 0 ? "__local-draft" : null);
  const currentTab: AiPanelSessionTab | null = currentSessionId === null ? null : {
    tabId: currentSessionId,
    sessionId: currentSessionId,
    title: session.title,
    lastKnownStatus: isTurnRunning ? "running" : null,
    workingDir: session.workingDir,
    projectBound: session.projectBound,
    workingDirIsHome: session.workingDirIsHome
  };
  const visibleTabs: readonly AiPanelSessionTab[] =
    currentTab !== null && !tabs.some((tab) => tab.sessionId === currentTab.sessionId)
      ? [...tabs, currentTab]
      : tabs.length > 0 ? tabs : [{
        tabId: "__local-draft", sessionId: null, title: fallbackTitle, lastKnownStatus: null
      }];
  const getTabRow = (tab: AiPanelSessionTab) => {
    const isCurrent = tab.sessionId !== null && tab.sessionId === currentSessionId;
    const rawTitle = isCurrent ? session.title.trim() || tab.title : tab.title.trim();
    const records = getReferences(tab);
    const title = inlineContentMarkersToDisplayText(
      rawTitle, records.transcriptCitations, records.pageCitations, records.inlineImages, records.fileAttachments
    ).trim() || fallbackTitle;
    return {
      rawTitle, title, records,
      running: isCurrent ? isTurnRunning : tab.lastKnownStatus === "running",
      workingDir: isCurrent ? session.workingDir : tab.workingDir ?? tab.draftWorkingDir ?? null
    };
  };
  return { visibleTabs, effectiveActiveTabId, getTabRow, createSession };
};
