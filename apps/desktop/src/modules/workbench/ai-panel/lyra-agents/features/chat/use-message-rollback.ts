import { useState } from "react";
import { t } from "@workbench/i18n";
import type { AgentRollbackPreviewResponse } from "../../../../../../shared/agent";
import type { ChatMessage } from "../../core/types";
import type { DataProviderValue } from "../../data/DataProvider";

export const useMessageRollback = (
  message: ChatMessage,
  { isTurnRunning, previewRollback, rollbackMessage }: Pick<DataProviderValue, "isTurnRunning" | "previewRollback" | "rollbackMessage">
) => {
  const [rollbackPreview, setRollbackPreview] = useState<AgentRollbackPreviewResponse | null>(null);
  const [rollbackBusy, setRollbackBusy] = useState(false);
  const [rollbackError, setRollbackError] = useState<string | null>(null);
  const canRollback =
    message.rollback?.available === true &&
    message.author === "user" &&
    !isTurnRunning &&
    !rollbackBusy;

  const unavailableRollbackReason =
    isTurnRunning
      ? t("lyra-agents-message.rollbackCancelRunning")
      : message.rollback?.unavailableReason ?? t("lyra-agents-message.rollbackUnavailable");

  const openRollbackConfirm = async () => {
    if (!canRollback) {
      setRollbackError(unavailableRollbackReason);
      return;
    }
    setRollbackBusy(true);
    setRollbackError(null);
    try {
      const preview = await previewRollback(message.id);
      if (!preview.available) {
        setRollbackError(preview.unavailableReason ?? t("lyra-agents-message.rollbackUnavailable"));
        setRollbackPreview(null);
        return;
      }
      setRollbackPreview(preview);
    } catch (error) {
      setRollbackError(error instanceof Error ? error.message : String(error));
    } finally {
      setRollbackBusy(false);
    }
  };

  const confirmRollback = async () => {
    setRollbackBusy(true);
    setRollbackError(null);
    try {
      await rollbackMessage(message.id);
      setRollbackPreview(null);
    } catch (error) {
      setRollbackError(error instanceof Error ? error.message : String(error));
    } finally {
      setRollbackBusy(false);
    }
  };

  return { rollbackPreview, rollbackBusy, rollbackError, canRollback, unavailableRollbackReason, openRollbackConfirm, confirmRollback, dismissPreview: () => setRollbackPreview(null), dismissError: () => setRollbackError(null) };
};
