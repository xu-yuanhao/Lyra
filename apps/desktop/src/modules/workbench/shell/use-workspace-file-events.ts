import { useEffect } from "react";
import type { FileManagerModel } from "../file-manager";
import { CORE_HOST_EVENTS, registerWorkspaceCoreEvent } from "../workspace-apps";

export const useWorkspaceFileEvents = (fileManagerModel: FileManagerModel) => {
  useEffect(() => {
    const event = registerWorkspaceCoreEvent(CORE_HOST_EVENTS.filesChanged, "files:read");
    const unsubscribe = fileManagerModel.subscribe?.((instanceIds) => {
      void event.emit({ kind: "state-changed", instanceIds: [...instanceIds] }).catch((error: unknown) => {
        console.error("[lyra-workspace-apps] files event delivery failed", error);
      });
    });
    return () => {
      unsubscribe?.();
      event.dispose();
    };
  }, [fileManagerModel]);
};
