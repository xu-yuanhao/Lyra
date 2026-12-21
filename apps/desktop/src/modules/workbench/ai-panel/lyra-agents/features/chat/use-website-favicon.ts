import { useEffect, useState } from "react";

import type { AgentPageCitation, AgentPageCitationSourceKind } from "../../../../../../shared/agent";
import { useProviderIconResolver, type ProviderIconResolver } from "../../../../use-provider-site-icon";
import type { WorkspaceTab, WorkspaceTabPageKind } from "../../../../workspace-tabs/types";
import { terminalTabIdFromPageUrl } from "./terminal-tab-citation";
import {
  cachedWebsiteFaviconUrl,
  resolveWebsiteFaviconUrl
} from "./web-link";

const workspaceTabPageKindFromUrl = (pageUrl: string): WorkspaceTabPageKind | null => {
  const prefix = "lyra://workspace-tab/";
  if (!pageUrl.startsWith(prefix)) {
    return null;
  }
  const rest = pageUrl.slice(prefix.length);
  const pageKind = rest.split("/")[0]?.trim();
  switch (pageKind) {
    case "search":
    case "results":
    case "page":
    case "settings":
    case "terminal":
    case "app":
      return pageKind;
    default:
      return null;
  }
};

export const resolvePageCitationSourceKind = (
  citation: AgentPageCitation
): AgentPageCitationSourceKind => {
  if (
    citation.sourceKind === "browser"
    || citation.sourceKind === "external-browser"
    || citation.sourceKind === "workspace-tab"
    || citation.sourceKind === "terminal-tab"
  ) {
    return citation.sourceKind;
  }
  if (citation.tabId.startsWith("external-page-")) {
    return "external-browser";
  }
  if (terminalTabIdFromPageUrl(citation.pageUrl) !== null) {
    return "terminal-tab";
  }
  if (citation.pageUrl.startsWith("lyra://workspace-tab/")) {
    return "workspace-tab";
  }
  return "browser";
};

export const pageCitationIconFieldsFromWorkspaceTab = (
  tab: WorkspaceTab
): Pick<
  AgentPageCitation,
  "sourceKind" | "tabPageKind" | "faviconUrl" | "appId" | "appIconKey"
> => ({
  sourceKind: "workspace-tab",
  tabPageKind: tab.pageKind,
  faviconUrl: tab.faviconUrl ?? null,
  appId: tab.appId ?? null,
  appIconKey: tab.appIconKey ?? null
});

export const resolvedTabPageKind = (citation: AgentPageCitation): WorkspaceTabPageKind | null => {
  const explicit = citation.tabPageKind?.trim();
  if (
    explicit === "search"
    || explicit === "results"
    || explicit === "page"
    || explicit === "settings"
    || explicit === "terminal"
    || explicit === "app"
  ) {
    return explicit;
  }
  return workspaceTabPageKindFromUrl(citation.pageUrl);
};

export const useWebsiteFaviconUrl = (
  faviconUrl: string | null | undefined,
  pageUrl: string | null | undefined,
  resolveProviderIconOverride?: ProviderIconResolver | null
): string | null => {
  const contextResolver = useProviderIconResolver();
  const resolver = resolveProviderIconOverride !== undefined ? resolveProviderIconOverride : contextResolver;
  const providedFaviconUrl = faviconUrl?.trim() || null;
  const [resolvedFavicon, setResolvedFavicon] = useState(() => ({
    pageUrl,
    iconUrl:
      pageUrl === undefined || pageUrl === null
        ? null
        : cachedWebsiteFaviconUrl(pageUrl)
  }));

  useEffect(() => {
    if (providedFaviconUrl !== null || pageUrl === undefined || pageUrl === null || resolver === null) {
      return;
    }
    let active = true;
    void resolveWebsiteFaviconUrl(pageUrl, resolver).then((iconUrl) => {
      // A missing favicon already renders the fallback icon. Avoid a no-op
      // state update (and extra chip render) when discovery also returns null.
      if (active && iconUrl !== null) {
        setResolvedFavicon({ pageUrl, iconUrl });
      }
    });
    return () => {
      active = false;
    };
  }, [pageUrl, providedFaviconUrl, resolver]);

  return providedFaviconUrl
    ?? (resolvedFavicon.pageUrl === pageUrl ? resolvedFavicon.iconUrl : null);
};
