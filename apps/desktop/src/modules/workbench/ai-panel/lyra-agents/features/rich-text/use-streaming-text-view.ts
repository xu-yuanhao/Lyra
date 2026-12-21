import { useRef } from "react";
import { useData } from "../../data/DataProvider";
import { useLyraRichTextClickHandler } from "./use-rich-text-click-handler";
import { useStreamingBlockReplacementRevision, useStreamingMessageText } from "./use-streaming-message-text";

export const useStreamingTextView = (content: string, streaming: boolean, messageId: string, blockId: string | null) => {
  const { aiRichRenderingEnabled } = useData();
  const rootRef = useRef<HTMLDivElement>(null);
  const text = useStreamingMessageText(messageId, blockId, content, streaming);
  const replacementRevision = useStreamingBlockReplacementRevision(messageId, blockId, streaming);
  const identity = `${messageId}:${blockId ?? "latest"}`;
  const revision = useRef({ identity, value: 0 });
  if (revision.current.identity !== identity) revision.current = { identity, value: 0 };
  // Keep the remount key stable when the stream ends.
  revision.current.value = Math.max(revision.current.value, replacementRevision);
  const handleClick = useLyraRichTextClickHandler(rootRef);
  return { aiRichRenderingEnabled, rootRef, text, documentKey: revision.current.value, handleClick };
};
