import { useCallback } from "react";
import type { ChatMessage } from "../../core/types";
import { useData } from "../../data/DataProvider";
import { resolveSelectionCitation } from "./message-citation";

export const useMessageTextCitation = (message: ChatMessage) => {
  const { addCitationToComposer } = useData();
  return useCallback((target: HTMLElement, quotedText: string) => {
    const root = target.closest<HTMLElement>("[data-message-id]");
    if (root?.dataset.messageId !== message.id) return;
    const range = document.createRange();
    range.selectNodeContents(target);
    const citation = resolveSelectionCitation(message, quotedText, range, root);
    if (citation !== null) addCitationToComposer(citation);
  }, [addCitationToComposer, message]);
};
