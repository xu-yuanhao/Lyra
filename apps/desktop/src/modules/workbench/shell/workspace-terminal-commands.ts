import type { JsonValue } from "@lyra/app-runtime";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import type { TerminalDockModel } from "../terminal-dock/types";
import { CORE_HOST_COMMANDS, registerWorkspaceCoreCommand } from "../workspace-apps";
import type { WorkspaceTabsModel } from "../workspace-tabs";
import { asRecord, optionalNumber, optionalString, requiredString, toJsonValue } from "./workspace-command-input";

const requiredText = (
  input: Readonly<Record<string, JsonValue>>,
  key: string
): string => {
  const value = input[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Core command field is required: ${key}`);
  }
  return value;
};

const terminalProjection = (terminalModel: TerminalDockModel): JsonValue => ({
  activeTabId: terminalModel.state.activeTabId,
  tabs: [...terminalModel.dockTabs, ...terminalModel.workspaceTabs].map((tab) => ({
    id: tab.id,
    title: tab.title,
    orientation: tab.orientation,
    paneIds: [...tab.paneIds],
    activePaneId: tab.activePaneId,
    placement: tab.placement,
    pinned: tab.pinned === true,
    favorite: tab.favorite === true
  })),
  panes: [...terminalModel.dockTabs, ...terminalModel.workspaceTabs].flatMap((tab) =>
    terminalModel.getTabPanes(tab.id).map((pane) => ({
      id: pane.id,
      tabId: tab.id,
      sessionId: pane.sessionId,
      title: pane.title,
      ...(pane.cwd === undefined ? {} : { cwd: pane.cwd }),
      ...(pane.currentCwd === undefined ? {} : { currentCwd: pane.currentCwd }),
      ...(pane.shell === undefined ? {} : { shell: pane.shell }),
      ...(pane.mode === undefined ? {} : { mode: pane.mode }),
      placement: tab.placement,
      active: pane.id === tab.activePaneId
    }))
  )
});

export const registerWorkspaceTerminalCommands = (
  terminalModel: TerminalDockModel,
  tabsModel: WorkspaceTabsModel,
  desktopApi: LyraDesktopApi | null
) => [
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.readTerminal, async () =>
    terminalProjection(terminalModel), "terminal:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.createTerminal, async (value) => {
    const input = asRecord(value);
    const modeValue = optionalString(input, "mode");
    if (modeValue !== undefined && modeValue !== "shell" && modeValue !== "command") {
      throw new Error(`Core terminal mode is invalid: ${modeValue}`);
    }
    const title = optionalString(input, "title");
    const cwd = optionalString(input, "cwd");
    const shell = optionalString(input, "shell");
    const command = optionalString(input, "command");
    const created = terminalModel.openTabWithPlacement({
      placement: "workspace",
      ...(title === undefined ? {} : { title }),
      ...(cwd === undefined ? {} : { cwd }),
      ...(shell === undefined ? {} : { shell }),
      ...(modeValue === undefined ? {} : { mode: modeValue }),
      ...(command === undefined ? {} : { command })
    });
    tabsModel.openTerminalTab(created.tab.id, created.tab.title);
    return {
      tabId: created.tab.id,
      paneId: created.pane.id,
      sessionId: created.pane.sessionId,
      topology: terminalProjection(terminalModel)
    };
  }, "terminal:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.focusTerminalPane, async (value) => {
    const input = asRecord(value);
    terminalModel.focusPane(
      requiredString(input, "tabId"),
      requiredString(input, "paneId")
    );
    return terminalProjection(terminalModel);
  }, "terminal:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.closeTerminalPane, async (value) => {
    const input = asRecord(value);
    const tabId = requiredString(input, "tabId");
    terminalModel.closePane(tabId, requiredString(input, "paneId"));
    if (terminalModel.findTab(tabId) === null) {
      tabsModel.closeTerminalTab(tabId);
    }
    return terminalProjection(terminalModel);
  }, "terminal:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.readTerminalSession, async (value) => {
    const input = asRecord(value);
    const terminal = desktopApi?.terminal;
    if (terminal === undefined) {
      throw new Error("Core terminal runtime is unavailable.");
    }
    const maxBytes = optionalNumber(input, "maxBytes");
    const cursor = optionalString(input, "cursor");
    return toJsonValue(await terminal.read({
      sessionId: requiredString(input, "sessionId"),
      ...(cursor === undefined ? {} : { cursor }),
      ...(maxBytes === undefined
        ? { maxBytes: 65_536 }
        : { maxBytes: Math.max(1, Math.min(262_144, Math.floor(maxBytes))) }),
      waitMs: 0
    }));
  }, "terminal:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.writeTerminalSession, async (value) => {
    const input = asRecord(value);
    const terminal = desktopApi?.terminal;
    if (terminal === undefined) {
      throw new Error("Core terminal runtime is unavailable.");
    }
    await terminal.write({
      sessionId: requiredString(input, "sessionId"),
      text: requiredText(input, "text"),
      appendNewline: input.appendNewline !== false,
      source: "user"
    });
    return null;
  }, "terminal:write"),
];
