import { useEffect, useRef } from "react";
import type { JsonValue } from "@lyra/app-runtime";
import { CORE_HOST_COMMANDS, CORE_HOST_EVENTS, registerWorkspaceCoreCommand, registerWorkspaceCoreEvent } from "../workspace-apps";
import { workbenchChromeBus } from "./workbench-chrome-bus";

const themeSnapshot = (themeId: string) => ({
  themeId,
  themeTone: themeId.endsWith("-dark") ? "dark" : "light"
});

export const useWorkspacePresentationBridge = (locale: string, resolvedThemeId: string) => {
  const localeEventRef = useRef<ReturnType<typeof registerWorkspaceCoreEvent> | null>(null);
  const themeEventRef = useRef<ReturnType<typeof registerWorkspaceCoreEvent> | null>(null);
  const snapshot = useRef({ locale, ...themeSnapshot(resolvedThemeId) });
  snapshot.current = { locale, ...themeSnapshot(resolvedThemeId) };

  useEffect(() => {
    // Null explicitly declares public access for the permission audit.
    const localeEvent = registerWorkspaceCoreEvent(CORE_HOST_EVENTS.localeChanged, null);
    const themeEvent = registerWorkspaceCoreEvent(CORE_HOST_EVENTS.themeChanged, null);
    localeEventRef.current = localeEvent;
    themeEventRef.current = themeEvent;
    const presentation = registerWorkspaceCoreCommand(
      CORE_HOST_COMMANDS.readPresentation, async () => snapshot.current, null
    );
    return () => {
      localeEventRef.current = null;
      themeEventRef.current = null;
      localeEvent.dispose();
      themeEvent.dispose();
      presentation.dispose();
    };
  }, []);

  useEffect(() => {
    void localeEventRef.current?.emit({ locale }).catch((error: unknown) => {
      console.error("[lyra-workspace-apps] locale event delivery failed", error);
    });
  }, [locale]);

  useEffect(() => {
    void themeEventRef.current?.emit(themeSnapshot(resolvedThemeId)).catch((error: unknown) => {
      console.error("[lyra-workspace-apps] theme event delivery failed", error);
    });
  }, [resolvedThemeId]);
};

export const useWorkspaceChromeBridge = (tabs: readonly { readonly id: string }[]) => {
  const tabIdsRef = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const nextTabIds = new Set(tabs.map((tab) => tab.id));
    for (const tabId of tabIdsRef.current) {
      if (!nextTabIds.has(tabId)) workbenchChromeBus.clearWorkspaceTab(tabId);
    }
    tabIdsRef.current = nextTabIds;
  }, [tabs]);

  useEffect(() => {
    const event = registerWorkspaceCoreEvent(CORE_HOST_EVENTS.chromeChanged, null);
    const unsubscribe = workbenchChromeBus.subscribe((payload) => {
      void event.emit(payload as JsonValue).catch((error: unknown) => {
        console.error("[lyra-workspace-apps] chrome event delivery failed", error);
      });
    });
    return () => {
      unsubscribe();
      event.dispose();
    };
  }, []);
};
