import { useCallback } from "react";
import type { TerminalDockModel } from "../terminal-dock/types";
import type { WorkspaceTabsModel } from "../workspace-tabs/types";

export const useFocusTerminalTabInDock = (
  setActiveTab: TerminalDockModel["setActiveTab"],
  isBottomPanelVisible: boolean,
  toggleBottomPanel: () => void
) => useCallback((tabId: string): void => {
  setActiveTab(tabId);
  if (!isBottomPanelVisible) toggleBottomPanel();
}, [setActiveTab, isBottomPanelVisible, toggleBottomPanel]);

export const useOpenTerminalAtDirectory = (tabsModel: WorkspaceTabsModel, terminalModel: TerminalDockModel) =>
  useCallback((cwd: string): void => {
    const normalizedCwd = cwd.trim();
    if (normalizedCwd.length === 0) {
      return;
    }
    const slashIndex = Math.max(normalizedCwd.lastIndexOf("/"), normalizedCwd.lastIndexOf("\\"));
    const title = slashIndex >= 0 ? normalizedCwd.slice(slashIndex + 1) || normalizedCwd : normalizedCwd;
    const { tab } = terminalModel.openTabWithPlacement({
      placement: "workspace",
      cwd: normalizedCwd,
      title
    });
    tabsModel.openTerminalTab(tab.id, tab.title);
  }, [tabsModel, terminalModel]);

export const useOpenTerminalCommand = (tabsModel: WorkspaceTabsModel, terminalModel: TerminalDockModel) =>
  useCallback((command: string): void => {
    const trimmed = command.trim();
    if (trimmed.length === 0) return;
    const { tab } = terminalModel.openTabWithPlacement({
      placement: "workspace",
      title: trimmed,
      mode: "command",
      command: trimmed
    });
    tabsModel.openTerminalTab(tab.id, tab.title);
  }, [tabsModel, terminalModel]);
