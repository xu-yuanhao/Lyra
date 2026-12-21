import { useRef, useState } from "react";
import { buildComposerSendPayload } from "./composer-send-payload";
import type { ComposerSegment } from "./message-citation";

export const useComposerSend = ({ disabled, readSegments, onSend, onStart, onSuccess, onCancelTurn }: {
  disabled: boolean;
  readSegments: () => ComposerSegment[];
  onSend: (...payload: NonNullable<ReturnType<typeof buildComposerSendPayload>>) => void | Promise<void>;
  onStart: () => void;
  onSuccess: () => void;
  onCancelTurn: () => void | Promise<void>;
}) => {
  const inFlight = useRef(false);
  const [sendBusy, setSendBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const cancelInFlight = useRef(false);
  const [cancelBusy, setCancelBusy] = useState(false);

  const cancelTurn = async () => {
    if (cancelInFlight.current) return;
    cancelInFlight.current = true;
    setCancelBusy(true);
    try {
      await onCancelTurn();
    } finally {
      cancelInFlight.current = false;
      setCancelBusy(false);
    }
  };

  const submit = async () => {
    if (disabled || inFlight.current) return;
    const payload = buildComposerSendPayload(readSegments());
    if (payload === null) return;
    inFlight.current = true;
    setSendBusy(true);
    setSendError(null);
    try {
      onStart();
      await onSend(...payload);
      onSuccess();
    } catch (error) {
      setSendError(error instanceof Error ? error.message : "Failed to send message.");
    } finally {
      inFlight.current = false;
      setSendBusy(false);
    }
  };

  return { submit, sendBusy, sendError, cancelBusy, cancelTurn };
};
