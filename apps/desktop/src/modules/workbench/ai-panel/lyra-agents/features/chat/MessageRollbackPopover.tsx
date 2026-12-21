import { AppButton } from "@renderer/ui/components";
import { formatMessage, t } from "@workbench/i18n";
import type { useMessageRollback } from "./use-message-rollback";

type Props = Pick<ReturnType<typeof useMessageRollback>, "rollbackPreview" | "rollbackError" | "rollbackBusy" | "dismissPreview" | "confirmRollback" | "dismissError">;

export const MessageRollbackPopover = ({ rollbackPreview, rollbackError, rollbackBusy, dismissPreview, confirmRollback, dismissError }: Props) => {
  if (rollbackPreview === null && rollbackError === null) return null;
  return (
    <div className="lyra-agents-message-rollback-popover" role="dialog" aria-label={t("lyra-agents-message.rollbackConfirm")}>
      {rollbackPreview !== null ? (
        <>
          <div className="lyra-agents-message-rollback-title">{t("lyra-agents-message.rollbackTitle")}</div>
          <div className="lyra-agents-message-rollback-body">
            {formatMessage("lyra-agents-message.rollbackBody", {
              messages: rollbackPreview.removedMessageCount,
              files: rollbackPreview.changedFiles.length
            })}
          </div>
          {rollbackPreview.changedFiles.length > 0 ? (
            <div className="lyra-agents-message-rollback-files">
              {rollbackPreview.changedFiles.slice(0, 4).map((file) => (
                <span key={file.path}>{file.path}</span>
              ))}
              {rollbackPreview.changedFiles.length > 4 ? (
                <span>
                  {formatMessage("lyra-agents-message.rollbackMoreFiles", {
                    count: rollbackPreview.changedFiles.length - 4
                  })}
                </span>
              ) : null}
            </div>
          ) : null}
          <div className="lyra-agents-message-rollback-actions">
            <AppButton variant="ghost" size="sm" type="button" onClick={dismissPreview} disabled={rollbackBusy}>
              {t("lyra-agents-message.rollbackCancel")}
            </AppButton>
            <AppButton variant="ghost" size="sm" type="button" onClick={confirmRollback} disabled={rollbackBusy}>
              {rollbackBusy ? t("lyra-agents-message.rollbackBusy") : t("lyra-agents-message.rollbackAction")}
            </AppButton>
          </div>
        </>
      ) : (
        <>
          <div className="lyra-agents-message-rollback-title">{t("lyra-agents-message.rollbackErrorTitle")}</div>
          <div className="lyra-agents-message-rollback-body">{rollbackError}</div>
          <div className="lyra-agents-message-rollback-actions">
            <AppButton variant="ghost" size="sm" type="button" onClick={dismissError}>{t("lyra-agents-message.rollbackClose")}</AppButton>
          </div>
        </>
      )}
    </div>
  );
};
