import type { ReactNode } from "react";
import { useAiPanelDragAttach } from "./use-ai-panel-drag-attach";

type AiPanelDragAttachSurfaceProps = {
  readonly onDismissScreenshotPreview?: () => void;
  readonly children: ReactNode;
};

export const AiPanelDragAttachSurface = ({ children, onDismissScreenshotPreview }: AiPanelDragAttachSurfaceProps) => {
  const {
    hostRef, dragActive, pageDragSessionActive, handleDragEnter, handleDragOver, handleDragLeave, handleDrop
  } = useAiPanelDragAttach(onDismissScreenshotPreview);

  return (
    <div
      ref={hostRef}
      className="lyra-agents-app-drag-host"
      data-drag-attach-active={dragActive ? "true" : "false"}
      data-page-drag-session-active={pageDragSessionActive ? "true" : "false"}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="lyra-agents-app-drag-host-content lyra-agents-app">{children}</div>
    </div>
  );
};
