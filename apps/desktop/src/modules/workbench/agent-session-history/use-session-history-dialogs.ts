import { useCallback } from "react";
import type { AgentSessionSummary } from "../../../shared/desktop-bridge";
import type { AgentSessionHistorySurfaceProps } from "./types";
import type { useSessionHistoryData } from "./use-session-history-data";

export const useSessionHistoryDialogs = (
  labels: AgentSessionHistorySurfaceProps["labels"],
  openDialog: AgentSessionHistorySurfaceProps["openDialog"],
  sessionDisplayTitle: (session: AgentSessionSummary) => string,
  { submitRename, confirmDelete }: Pick<ReturnType<typeof useSessionHistoryData>, "submitRename" | "confirmDelete">
) => {
  const openRenameDialog = useCallback((session: AgentSessionSummary): void => {
    openDialog({
      title: labels.renameTitle,
      source: {
        title: labels.title,
        subtitle: sessionDisplayTitle(session),
        iconLabel: "AI",
        iconTone: "accent"
      },
      input: {
        id: `rename-${session.id}`,
        label: labels.renamePlaceholder,
        value: sessionDisplayTitle(session),
        placeholder: labels.renamePlaceholder,
        submitActionId: "save"
      },
      actions: [
        {
          id: "clear",
          label: labels.clearRename,
          onSelect: () => {
            void submitRename(session, null);
          }
        },
        {
          id: "cancel",
          label: labels.cancelAction
        },
        {
          id: "save",
          label: labels.saveRename,
          tone: "primary",
          onSelect: ({ inputValue }) => {
            const nextTitle = inputValue?.trim() ?? "";
            void submitRename(session, nextTitle.length === 0 ? null : nextTitle);
          }
        }
      ]
    });
  }, [
    labels.cancelAction,
    labels.clearRename,
    labels.renamePlaceholder,
    labels.renameTitle,
    labels.saveRename,
    labels.title,
    sessionDisplayTitle,
    openDialog,
    submitRename
  ]);

  const openDeleteDialog = useCallback((session: AgentSessionSummary): void => {
    openDialog({
      title: labels.deleteConfirmTitle,
      description: labels.deleteConfirmDescription,
      source: {
        title: labels.title,
        subtitle: sessionDisplayTitle(session),
        iconLabel: "AI",
        iconTone: "danger"
      },
      actions: [
        {
          id: "cancel",
          label: labels.cancelAction
        },
        {
          id: "delete",
          label: labels.deleteConfirmAction,
          tone: "danger",
          onSelect: () => {
            void confirmDelete(session);
          }
        }
      ]
    });
  }, [
    confirmDelete,
    labels.cancelAction,
    labels.deleteConfirmAction,
    labels.deleteConfirmDescription,
    labels.deleteConfirmTitle,
    labels.title,
    sessionDisplayTitle,
    openDialog
  ]);

  return { openRenameDialog, openDeleteDialog };
};
