import { useEffect } from "react";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { CORE_HOST_EVENTS, registerWorkspaceCoreEvent } from "../workspace-apps";

export const useWorkspaceAccountEvents = (desktopApi: LyraDesktopApi | null) => {
  useEffect(() => {
    const event = registerWorkspaceCoreEvent(
      CORE_HOST_EVENTS.downloadsChanged,
      "downloads:read"
    );
    const unsubscribe = desktopApi?.downloads?.onEvent((downloadEvent) => {
      void event.emit({
        kind: downloadEvent.kind,
        ...("taskId" in downloadEvent ? { taskId: downloadEvent.taskId } : {}),
        ...("task" in downloadEvent ? { taskId: downloadEvent.task.id } : {})
      }).catch((error: unknown) => {
        console.error("[lyra-workspace-apps] downloads event delivery failed", error);
      });
    }) ?? (() => undefined);
    return () => {
      unsubscribe();
      event.dispose();
    };
  }, [desktopApi]);

  useEffect(() => {
    const event = registerWorkspaceCoreEvent(
      CORE_HOST_EVENTS.credentialsChanged,
      "credentials:read"
    );
    const unsubscribe = desktopApi?.loginManager?.onEvent((credentialEvent) => {
      void event.emit({
        kind: credentialEvent.kind,
        generatedAt: credentialEvent.snapshot.generatedAt
      }).catch((error: unknown) => {
        console.error("[lyra-workspace-apps] credential event delivery failed", error);
      });
    }) ?? (() => undefined);
    return () => {
      unsubscribe();
      event.dispose();
    };
  }, [desktopApi]);
};
