import { useMemo } from "react";
import type { I18nKey } from "@workbench/i18n";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { useWorkspaceTabsModel } from "../workspace-tabs";
import type { WorkspaceTabsOptions } from "../workspace-tabs/types";
import { createWorkbenchBrowserTabsConfig } from "./workbench-shell-defaults";

export const useWorkbenchBrowserTabsOptions = (
  desktopApi: LyraDesktopApi | null,
  splitOverflowPolicy: WorkspaceTabsOptions["splitOverflowPolicy"]
): WorkspaceTabsOptions => {
  const browser = desktopApi?.browser;
  return useMemo(() => ({
    splitOverflowPolicy,
    onCommitPageNavigation: ({ tabId, address }) => {
      void browser?.navigate({ tabId, address });
    }
  }), [browser, splitOverflowPolicy]);
};

export const useWorkbenchBrowserTabs = (
  desktopApi: LyraDesktopApi | null,
  splitOverflowPolicy: WorkspaceTabsOptions["splitOverflowPolicy"],
  t: (key: I18nKey) => string
) => {
  const config = useMemo(() => createWorkbenchBrowserTabsConfig(t), [t]);
  const options = useWorkbenchBrowserTabsOptions(desktopApi, splitOverflowPolicy);
  const tabsModel = useWorkspaceTabsModel(config, options);
  const activeTab = tabsModel.activeTab;
  const activeBrowserTabId = activeTab?.pageKind === "page" ? activeTab.id : null;
  return {
    tabsModel,
    activeTab,
    activeTabPageKind: activeTab?.pageKind ?? "search",
    activeBrowserTabId,
    activePageTabId: activeBrowserTabId ?? ""
  } as const;
};
