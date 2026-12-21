import { useEffect, useMemo, useRef, useState } from "react";
import { useParkedAgentBrowserPages } from "./use-parked-agent-browser-pages";
import type { AgentSessionHistoryBrowserPreviewPage } from "../agent-session-history";
import { isAgentSessionHistoryAppId } from "../workspace-apps";
import type { WorkspaceTabsModel } from "../workspace-tabs/types";
import type { EmbeddedBrowserPageDescriptor } from "./use-workbench-browser-runtime";

export const useWorkbenchEmbeddedPages = (tabsModel: WorkspaceTabsModel) => {
  const tabsModelRef = useRef(tabsModel);
  tabsModelRef.current = tabsModel;
  const { parkedAgentBrowserPages, closeEmbeddedBrowserTab, activateEmbeddedBrowserTab } =
    useParkedAgentBrowserPages(tabsModelRef);
  const visibleWorkspaceLayout = tabsModel.getVisibleWorkspaceLayout();
  return {
    ...useEmbeddedBrowserPages(tabsModel.tabs, visibleWorkspaceLayout.visibleTabIds, parkedAgentBrowserPages),
    visibleWorkspaceLayout,
    parkedAgentBrowserPages,
    closeEmbeddedBrowserTab,
    activateEmbeddedBrowserTab
  };
};

export const useEmbeddedBrowserPages = (
  tabs: WorkspaceTabsModel["tabs"],
  visibleTabIds: readonly string[],
  parkedAgentBrowserPages: readonly EmbeddedBrowserPageDescriptor[]
) => {
  const [agentHistoryBrowserPreviewPage, setAgentHistoryBrowserPreviewPage] =
    useState<AgentSessionHistoryBrowserPreviewPage | null>(null);
  const agentSessionHistoryTabVisible = useMemo(
    () => visibleTabIds.some((tabId) => {
      const tab = tabs.find((candidate) => candidate.id === tabId);
      return tab?.pageKind === "app"
        && tab.appId !== undefined
        && isAgentSessionHistoryAppId(tab.appId);
    }),
    [tabs, visibleTabIds]
  );
  const embeddedBrowserPages = useMemo(
    () => {
      const historyPages = agentHistoryBrowserPreviewPage === null
        || agentSessionHistoryTabVisible === false
        ? []
        : [
            {
              tabId: agentHistoryBrowserPreviewPage.tabId,
              address: agentHistoryBrowserPreviewPage.url,
              titleHint: agentHistoryBrowserPreviewPage.title
            }
          ];
      const byId = new Map<string, EmbeddedBrowserPageDescriptor>();
      for (const page of parkedAgentBrowserPages) {
        byId.set(page.tabId, page);
      }
      for (const page of historyPages) {
        byId.set(page.tabId, page);
      }
      return [...byId.values()];
    },
    [agentHistoryBrowserPreviewPage, agentSessionHistoryTabVisible, parkedAgentBrowserPages]
  );
  useEffect(() => {
    if (agentSessionHistoryTabVisible || agentHistoryBrowserPreviewPage === null) {
      return;
    }
    setAgentHistoryBrowserPreviewPage(null);
  }, [agentHistoryBrowserPreviewPage, agentSessionHistoryTabVisible]);
  return { embeddedBrowserPages, setAgentHistoryBrowserPreviewPage };
};
