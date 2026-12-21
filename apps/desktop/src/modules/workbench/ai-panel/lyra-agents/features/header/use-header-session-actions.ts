import { useState } from "react";
import { useData } from "../../data/DataProvider";
import { inlineContentMarkersToDisplayText, inlineReferenceRecords } from "../chat/message-citation";

export const useHeaderSessionTitle = (fallback: string) => {
  const { session, messages } = useData();
  const references = inlineReferenceRecords(messages);
  const rawTitle = session.title.trim();
  const title = inlineContentMarkersToDisplayText(
    rawTitle,
    references.transcriptCitations,
    references.pageCitations,
    references.inlineImages,
    references.fileAttachments
  ).trim() || fallback;
  return { title, text: rawTitle || title, references };
};

export const useHeaderSessionActions = (showNewSessionButton: boolean, forceShowNewSessionButton: boolean) => {
  const { session, messages, isTurnRunning, createSession, renameSession, archiveSession, deleteSession } = useData();
  const [creating, setCreating] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const onCreateSession = async () => {
    if (creating) return;
    setCreating(true);
    try {
      await createSession();
    } finally {
      setCreating(false);
    }
  };

  const onArchiveSession = async () => {
    if (archiving) return;
    setArchiving(true);
    try {
      await archiveSession();
    } finally {
      setArchiving(false);
    }
  };

  return {
    shouldShowNewSessionButton: showNewSessionButton && (forceShowNewSessionButton || messages.length > 0),
    canManageSession: typeof session.id === "string" && session.id.trim().length > 0,
    sessionActionDisabled: archiving || isTurnRunning,
    creating, onCreateSession, renameSession, onArchiveSession, deleteSession
  };
};
