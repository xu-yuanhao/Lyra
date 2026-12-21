import { useEffect, useRef } from "react";
import type { JsonValue } from "@lyra/app-runtime";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import type { TerminalDockModel } from "../terminal-dock/types";
import { CORE_HOST_EVENTS, registerWorkspaceCoreEvent } from "../workspace-apps";

export const useWorkspaceTerminalEvents = (
  terminalModel: TerminalDockModel,
  desktopApi: LyraDesktopApi | null
) => {
  const terminalEventRef = useRef<ReturnType<typeof registerWorkspaceCoreEvent> | null>(null);

  useEffect(() => {
    const event = registerWorkspaceCoreEvent(
      CORE_HOST_EVENTS.terminalChanged,
      "terminal:read"
    );
    terminalEventRef.current = event;
    const terminal = desktopApi?.terminal;
    const publish = (value: JsonValue): void => {
      void event.emit(value).catch((error: unknown) => {
        console.error("[lyra-workspace-apps] terminal event delivery failed", error);
      });
    };
    const unsubscribers = terminal === undefined ? [] : [
      terminal.onData((terminalEvent) => publish({
        kind: terminalEvent.kind,
        sessionId: terminalEvent.sessionId
      })),
      terminal.onExit((terminalEvent) => publish({
        kind: terminalEvent.kind,
        sessionId: terminalEvent.sessionId,
        exitCode: terminalEvent.exitCode
      })),
      terminal.onError((terminalEvent) => publish({
        kind: terminalEvent.kind,
        sessionId: terminalEvent.sessionId
      })),
      ...(terminal.onCwdChanged === undefined ? [] : [
        terminal.onCwdChanged((terminalEvent) => publish({
          kind: terminalEvent.kind,
          sessionId: terminalEvent.sessionId,
          cwd: terminalEvent.cwd
        }))
      ])
    ];
    return () => {
      for (const unsubscribe of unsubscribers) unsubscribe();
      terminalEventRef.current = null;
      event.dispose();
    };
  }, [desktopApi]);

  useEffect(() => {
    void terminalEventRef.current?.emit({
      kind: "topology-changed",
      activeTabId: terminalModel.state.activeTabId
    }).catch((error: unknown) => {
      console.error("[lyra-workspace-apps] terminal topology delivery failed", error);
    });
  }, [terminalModel.state]);
};
