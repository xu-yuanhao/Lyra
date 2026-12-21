import type { AgentPageCitation, AgentTranscriptCitation } from "../../../../../../shared/agent";
import type { AgentImageAttachment, ChatMessage } from "../../core/types";
import { useData } from "../../data/DataProvider";
import type { AgentFileAttachment } from "./composer-file";
import { isActiveTurnMessage } from "./changed-files";
import { useMessageRollback } from "./use-message-rollback";

export const useMessageController = (message: ChatMessage) => {
  const {
    previewRollback,
    rollbackMessage,
    messages,
    isTurnRunning,
    followActivity,
    scrollToMessage,
    navigateToPageCitation,
    openUrlInWorkbench,
    openImageInWorkbench,
    canOpenImageInWorkbench,
    openFileInWorkbench,
    session
  } = useData();

  const rollback = useMessageRollback(message, {
    isTurnRunning,
    previewRollback,
    rollbackMessage
  });

  const onWebLinkClick = (url: string) => {
    void openUrlInWorkbench(url);
  };

  const onTranscriptCitationClick = (citation: AgentTranscriptCitation) => {
    void scrollToMessage(citation.messageId, {
      blockId: citation.blockId ?? null,
      startOffset: citation.startOffset ?? null
    });
  };

  const onPageCitationClick = (citation: AgentPageCitation) => {
    void navigateToPageCitation(citation);
  };

  const onImageAttachmentClick = (image: AgentImageAttachment) => {
    if (!canOpenImageInWorkbench(image)) {
      return;
    }
    void openImageInWorkbench(image);
  };

  const onFileAttachmentClick = (file: AgentFileAttachment) => {
    void openFileInWorkbench(file.path);
  };

  return {
    rollback,
    workingDir: session.workingDir,
    isTurnRunning,
    isActiveTurnRunning: isTurnRunning && isActiveTurnMessage(messages, message.id),
    followActivity,
    onWebLinkClick,
    onTranscriptCitationClick,
    onPageCitationClick,
    onImageAttachmentClick,
    onFileAttachmentClick
  };
};
