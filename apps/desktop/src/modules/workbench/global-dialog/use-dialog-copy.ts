import { useCallback, useEffect, useRef, useState } from "react";
import { writeClipboardText } from "../../../shared/clipboard";

const COPIED_MARK_DURATION_MS = 1600;

export const useDialogCopy = (isOpen: boolean) => {
  const [copiedItemId, setCopiedItemId] = useState<string | null>(null);
  const copiedResetTimerRef = useRef<number | null>(null);

  const clearCopiedResetTimer = useCallback((): void => {
    if (copiedResetTimerRef.current !== null) {
      window.clearTimeout(copiedResetTimerRef.current);
      copiedResetTimerRef.current = null;
    }
  }, []);

  const onCopyItem = useCallback((itemId: string, value: string): void => {
    void (async () => {
      const copied = await writeClipboardText(value);
      if (copied === false) {
        return;
      }

      setCopiedItemId(itemId);
      clearCopiedResetTimer();
      copiedResetTimerRef.current = window.setTimeout(() => {
        setCopiedItemId((currentId) =>
          currentId === itemId ? null : currentId
        );
        copiedResetTimerRef.current = null;
      }, COPIED_MARK_DURATION_MS);
    })();
  }, [clearCopiedResetTimer]);

  useEffect(() => {
    if (!isOpen) {
      setCopiedItemId(null);
      clearCopiedResetTimer();
    }
  }, [clearCopiedResetTimer, isOpen]);

  useEffect(
    () => () => {
      clearCopiedResetTimer();
    },
    [clearCopiedResetTimer]
  );

  return { copiedItemId, onCopyItem };
};
