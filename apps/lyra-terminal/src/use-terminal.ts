import {
  useCallback,
  useEffect,
  useMemo,
  useState
} from "react";

import type { createFirstPartyAppModule, FirstPartySurfaceProps } from "@lyra/first-party-app-kit";

const COMMANDS = {
  read: "lyra.core.terminal.read",
  create: "lyra.core.terminal.create",
  focusPane: "lyra.core.terminal.focus-pane",
  closePane: "lyra.core.terminal.close-pane",
  readSession: "lyra.core.terminal.read-session",
  writeSession: "lyra.core.terminal.write-session"
} as const;

export const terminalCommandHandlers: NonNullable<Parameters<typeof createFirstPartyAppModule>[0]["commandHandlers"]> = {
  "lyra.terminal.refresh": (host) => host.executeCommand(COMMANDS.read, {}),
  "lyra.terminal.new-session": (host, input) => host.executeCommand(COMMANDS.create, input)
};
const TERMINAL_CHANGED_EVENT = "lyra.core.terminal-changed";

type TerminalTab = {
  readonly id: string;
  readonly title: string;
  readonly activePaneId: string;
  readonly placement: "dock" | "workspace";
};

type TerminalPane = {
  readonly id: string;
  readonly tabId: string;
  readonly sessionId: string;
  readonly title: string;
  readonly cwd?: string;
  readonly currentCwd?: string;
  readonly shell?: string;
  readonly mode?: "command" | "shell";
  readonly placement: "dock" | "workspace";
  readonly active: boolean;
};

export type TerminalTopology = {
  readonly activeTabId: string;
  readonly tabs: readonly TerminalTab[];
  readonly panes: readonly TerminalPane[];
};

export type TerminalSessionRead = {
  readonly sessionId: string;
  readonly cursor: string;
  readonly output: string;
  readonly running: boolean;
  readonly exitCode: number | null;
  readonly truncated: boolean;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const stringValue = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;

export const parseTerminalTopology = (value: unknown): TerminalTopology => {
  if (!isRecord(value) || !Array.isArray(value.tabs) || !Array.isArray(value.panes)) {
    throw new Error("Core returned an invalid terminal topology.");
  }
  const tabs = value.tabs.flatMap((entry): readonly TerminalTab[] => {
    if (!isRecord(entry)) return [];
    const id = stringValue(entry.id);
    const title = stringValue(entry.title);
    const activePaneId = stringValue(entry.activePaneId);
    const placement = entry.placement;
    return id === undefined || title === undefined || activePaneId === undefined
      || (placement !== "dock" && placement !== "workspace")
      ? []
      : [{ id, title, activePaneId, placement }];
  });
  const panes = value.panes.flatMap((entry): readonly TerminalPane[] => {
    if (!isRecord(entry)) return [];
    const id = stringValue(entry.id);
    const tabId = stringValue(entry.tabId);
    const sessionId = stringValue(entry.sessionId);
    const title = stringValue(entry.title);
    const placement = entry.placement;
    if (
      id === undefined || tabId === undefined || sessionId === undefined || title === undefined
      || (placement !== "dock" && placement !== "workspace")
    ) return [];
    const cwd = stringValue(entry.cwd);
    const currentCwd = stringValue(entry.currentCwd);
    const shell = stringValue(entry.shell);
    const mode = entry.mode === "command" || entry.mode === "shell" ? entry.mode : undefined;
    return [{
      id, tabId, sessionId, title, placement, active: entry.active === true,
      ...(cwd === undefined ? {} : { cwd }),
      ...(currentCwd === undefined ? {} : { currentCwd }),
      ...(shell === undefined ? {} : { shell }),
      ...(mode === undefined ? {} : { mode })
    }];
  });
  return {
    activeTabId: stringValue(value.activeTabId) ?? "",
    tabs,
    panes
  };
};

export const parseTerminalSessionRead = (value: unknown): TerminalSessionRead => {
  if (!isRecord(value)) throw new Error("Core returned an invalid terminal session.");
  const sessionId = stringValue(value.sessionId);
  if (
    sessionId === undefined || typeof value.cursor !== "string"
    || typeof value.output !== "string" || typeof value.running !== "boolean"
    || (value.exitCode !== null && typeof value.exitCode !== "number")
    || typeof value.truncated !== "boolean"
  ) {
    throw new Error("Core returned an invalid terminal session.");
  }
  return {
    sessionId,
    cursor: value.cursor,
    output: value.output,
    running: value.running,
    exitCode: value.exitCode,
    truncated: value.truncated
  };
};

const copy = (locale: string) => {
  const zh = locale.toLowerCase().startsWith("zh");
  return zh ? {
    title: "终端", newSession: "新建会话", refresh: "刷新", close: "关闭",
    loading: "正在读取终端…", empty: "暂无终端会话", send: "发送",
    input: "输入命令", running: "运行中", exited: "已退出", retry: "重试",
    outputEmpty: "暂无输出", truncated: "仅显示最近一部分输出"
  } : {
    title: "Terminal", newSession: "New session", refresh: "Refresh", close: "Close",
    loading: "Loading terminal…", empty: "No terminal sessions", send: "Send",
    input: "Enter a command", running: "Running", exited: "Exited", retry: "Retry",
    outputEmpty: "No output yet", truncated: "Only a recent portion of output is shown"
  };
};

export const useTerminal = ({
  host,
  opaqueState,
  presentation,
  updateOpaqueState
}: FirstPartySurfaceProps) => {
  const labels = copy(presentation.locale);
  const restoredSessionId = isRecord(opaqueState)
    ? stringValue(opaqueState.selectedSessionId)
    : undefined;
  const [topology, setTopology] = useState<TerminalTopology | null>(null);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    restoredSessionId ?? null
  );
  const [session, setSession] = useState<TerminalSessionRead | null>(null);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  const refreshTopology = useCallback(async () => {
    try {
      const next = parseTerminalTopology(await host.executeCommand(COMMANDS.read, {}));
      setTopology(next);
      setSelectedSessionId((current) => {
        if (current !== null && next.panes.some((pane) => pane.sessionId === current)) {
          return current;
        }
        const activeTab = next.tabs.find((tab) => tab.id === next.activeTabId);
        return next.panes.find((pane) => pane.id === activeTab?.activePaneId)?.sessionId
          ?? next.panes[0]?.sessionId
          ?? null;
      });
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [host]);

  const readSession = useCallback(async (sessionId: string) => {
    try {
      const next = parseTerminalSessionRead(await host.executeCommand(COMMANDS.readSession, {
        sessionId,
        maxBytes: 65_536
      }));
      setSession(next);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [host]);

  useEffect(() => { void refreshTopology(); }, [refreshTopology]);
  useEffect(() => {
    if (selectedSessionId === null) {
      setSession(null);
      updateOpaqueState({});
      return;
    }
    updateOpaqueState({ selectedSessionId });
    void readSession(selectedSessionId);
  }, [readSession, selectedSessionId, updateOpaqueState]);
  useEffect(() => {
    try {
      const subscription = host.subscribeEvent(TERMINAL_CHANGED_EVENT, async (event) => {
        await refreshTopology();
        if (
          selectedSessionId !== null
          && isRecord(event)
          && (event.sessionId === undefined || event.sessionId === selectedSessionId)
        ) {
          await readSession(selectedSessionId);
        }
      });
      return () => subscription.dispose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return undefined;
    }
  }, [host, readSession, refreshTopology, selectedSessionId]);
  useEffect(() => {
    if (selectedSessionId === null || session?.running !== true) return undefined;
    const timer = window.setInterval(() => void readSession(selectedSessionId), 1500);
    return () => window.clearInterval(timer);
  }, [readSession, selectedSessionId, session?.running]);

  const selectedPane = useMemo(
    () => topology?.panes.find((pane) => pane.sessionId === selectedSessionId) ?? null,
    [selectedSessionId, topology]
  );
  const selectPane = useCallback(async (pane: TerminalPane) => {
    setSelectedSessionId(pane.sessionId);
    await host.executeCommand(COMMANDS.focusPane, {
      tabId: pane.tabId,
      paneId: pane.id
    });
  }, [host]);
  const createSession = useCallback(async () => {
    const created = await host.executeCommand(COMMANDS.create, {});
    await refreshTopology();
    if (isRecord(created)) {
      const sessionId = stringValue(created.sessionId);
      if (sessionId !== undefined) setSelectedSessionId(sessionId);
    }
  }, [host, refreshTopology]);
  const closeSelected = useCallback(async () => {
    if (selectedPane === null) return;
    await host.executeCommand(COMMANDS.closePane, {
      tabId: selectedPane.tabId,
      paneId: selectedPane.id
    });
    setSelectedSessionId(null);
    await refreshTopology();
  }, [host, refreshTopology, selectedPane]);
  const submit = useCallback(async () => {
    if (selectedSessionId === null || input.length === 0) return;
    await host.executeCommand(COMMANDS.writeSession, {
      sessionId: selectedSessionId,
      text: input,
      appendNewline: true
    });
    setInput("");
    await readSession(selectedSessionId);
  }, [host, input, readSession, selectedSessionId]);

  const bodyState = error !== null
    ? { kind: "error" as const, message: error, retry: () => { void refreshTopology(); } }
    : topology === null
      ? { kind: "loading" as const }
      : topology.panes.length === 0
        ? { kind: "empty" as const }
        : {
            kind: "ready" as const,
            paneRows: topology.panes.map((pane) => ({
              id: pane.id,
              title: pane.title,
              subtitle: pane.currentCwd ?? pane.cwd ?? pane.shell ?? pane.placement,
              active: pane.sessionId === selectedSessionId,
              select: () => { void selectPane(pane); }
            })),
            statusHeader: `${selectedPane?.title ?? labels.title} · ${
              session?.running === true
                ? labels.running
                : `${labels.exited}${session?.exitCode === null || session?.exitCode === undefined ? "" : ` (${session.exitCode})`}`
            }`,
            outputText: `${session?.output.length ? session.output : labels.outputEmpty}${
              session?.truncated === true ? `\n\n[${labels.truncated}]` : ""
            }`,
            inputDisabled: selectedSessionId === null || session?.running === false,
            sendDisabled: input.length === 0 || selectedSessionId === null
          };

  return {
    labels,
    closeDisabled: selectedPane === null,
    bodyState,
    input,
    setInput,
    onCreateSession: () => { void createSession(); },
    onRefreshTopology: () => { void refreshTopology(); },
    onCloseSelected: () => { void closeSelected(); },
    onSubmit: () => { void submit(); }
  };
};
