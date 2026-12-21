import type { TerminalDockProps } from "./types";
import type { readTerminalTabDragPayload } from "./drag-transfer";
import { filterDiagnosticsForRoot, useWorkspaceProblems } from "../bottom-aux/problems";

export const useDockProblems = (
  desktopApi: TerminalDockProps["desktopApi"],
  problems: TerminalDockProps["problems"]
) => {
  const diagnostics = useWorkspaceProblems(desktopApi);
  const tab = problems?.tabs.find(({ id }) => id === problems.activeId);
  if (tab === undefined || problems === undefined) return null;
  return {
    items: filterDiagnosticsForRoot(diagnostics, tab.rootPath),
    rootPath: tab.rootPath,
    emptyLabel: problems.labels.empty,
    listLabel: problems.labels.list,
    onOpenFile: (filePath: Parameters<typeof problems.onOpenFile>[0], location: Parameters<typeof problems.onOpenFile>[1]) =>
      problems.onOpenFile(filePath, location, tab.instanceId)
  };
};

export const createDockActions = (
  model: TerminalDockProps["model"],
  problems: TerminalDockProps["problems"],
  onDropWorkspaceTerminalTab: TerminalDockProps["onDropWorkspaceTerminalTab"],
  renameLabel: string
) => ({
  onDropTerminalTab: (payload: NonNullable<ReturnType<typeof readTerminalTabDragPayload>>, index: number) => {
    if (payload.source === "workspace") onDropWorkspaceTerminalTab?.(payload.tabId, index);
    if (payload.source === "dock") model.reorderDockTab(payload.tabId, index);
  },
  setActiveTab: (id: string) => {
    problems?.onClearSelection();
    model.setActiveTab(id);
  },
  requestRenameTab: (id: string, title: string) => {
    const nextTitle = window.prompt(renameLabel, title);
    if (nextTitle !== null) model.renameTab(id, nextTitle);
  },
  openTab: (...args: Parameters<typeof model.openTab>) => {
    problems?.onClearSelection();
    return model.openTab(...args);
  },
  splitActivePane: (...args: Parameters<typeof model.splitActivePane>) => model.splitActivePane(...args),
  closePane: (...args: Parameters<typeof model.closePane>) => model.closePane(...args),
  focusPane: (...args: Parameters<typeof model.focusPane>) => model.focusPane(...args)
});
