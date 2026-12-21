import { useEffect, useRef, useState } from "react";
import { writeClipboardText } from "../../../../../../shared/clipboard";
import type { ChatMessage } from "../../core/types";

const COPY_FEEDBACK_DURATION_MS = 1_200;

export const useMessageCopy = (message: ChatMessage) => {
  const [copied, setCopied] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  const handleCopy = () => {
    const text = message.blocks
      .filter((block) => block.type === "text")
      .map((block) => (block as { body: string }).body)
      .join("\n\n");
    void writeClipboardText(text).then((didCopy) => {
      if (!didCopy) return;
      setCopied(true);
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
      resetTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        resetTimerRef.current = null;
      }, COPY_FEEDBACK_DURATION_MS);
    });
  };

  useEffect(
    () => () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    },
    []
  );

  return { copied, handleCopy };
};
