import { useEffect, useRef } from "react";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { CORE_HOST_EVENTS, registerWorkspaceCoreEvent } from "../workspace-apps";
import type { WorkspaceTabsModel } from "../workspace-tabs";

export const useWorkspaceBrowserEvents = (
  tabsModel: WorkspaceTabsModel,
  desktopApi: LyraDesktopApi | null
) => {
  const browserEventRef = useRef<ReturnType<typeof registerWorkspaceCoreEvent> | null>(null);

  useEffect(() => {
    const event = registerWorkspaceCoreEvent(
      CORE_HOST_EVENTS.browserChanged,
      "browser:read"
    );
    browserEventRef.current = event;
    const unsubscribeShell = desktopApi?.browserShell?.onEvent((browserEvent) => {
      const tabId = "tabId" in browserEvent && typeof browserEvent.tabId === "string"
        ? browserEvent.tabId
        : undefined;
      void event.emit({
        kind: browserEvent.kind,
        ...(tabId === undefined ? {} : { tabId })
      }).catch((error: unknown) => {
        console.error("[lyra-workspace-apps] browser event delivery failed", error);
      });
    }) ?? (() => undefined);
    const unsubscribeEngine = desktopApi?.browser?.onEvent((browserEvent) => {
      const tabId = "tabId" in browserEvent && typeof browserEvent.tabId === "string"
        ? browserEvent.tabId
        : browserEvent.kind === "page-runtime-state"
          ? browserEvent.page.tabId
          : undefined;
      void event.emit({
        kind: browserEvent.kind,
        ...(tabId === undefined ? {} : { tabId })
      }).catch((error: unknown) => {
        console.error("[lyra-workspace-apps] browser event delivery failed", error);
      });
    }) ?? (() => undefined);
    return () => {
      unsubscribeShell();
      unsubscribeEngine();
      browserEventRef.current = null;
      event.dispose();
    };
  }, [desktopApi]);

  useEffect(() => {
    void browserEventRef.current?.emit({
      kind: "topology-changed",
      activeTabId: tabsModel.activeTabId
    }).catch((error: unknown) => {
      console.error("[lyra-workspace-apps] browser topology delivery failed", error);
    });
  }, [tabsModel.activeTabId, tabsModel.tabs]);
};
