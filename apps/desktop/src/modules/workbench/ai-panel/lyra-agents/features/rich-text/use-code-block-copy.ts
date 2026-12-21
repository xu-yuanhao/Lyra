import { useEffect, useRef, useState } from "react";
import { writeClipboardText } from "../../../../../../shared/clipboard";

export const useCodeBlockCopy = (code: string) => {
  const [feedback, setFeedback] = useState<{ code: string; copied: boolean } | null>(null);
  const copyAttempt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    copyAttempt.current += 1;
    if (timer.current !== null) clearTimeout(timer.current);
  }, []);

  const result = feedback?.code === code ? feedback : null;
  const copy = async () => {
    const attempt = ++copyAttempt.current;
    const copied = await writeClipboardText(code);
    if (attempt !== copyAttempt.current) return;
    setFeedback({ code, copied });
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setFeedback(null), 2_000);
  };

  return { result, copy };
};
