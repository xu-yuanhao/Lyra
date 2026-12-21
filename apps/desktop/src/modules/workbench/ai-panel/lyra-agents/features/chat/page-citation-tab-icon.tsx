import {
  Globe,
  House,
  Search,
  Settings2,
  SquareTerminal
} from "@lyra/icons";
import { createRoot, type Root } from "react-dom/client";
import type { ReactNode, SyntheticEvent } from "react";

import type { AgentPageCitation } from "../../../../../../shared/agent";
import type { ProviderIconResolver } from "../../../../use-provider-site-icon";
import { renderWorkspaceAppIcon } from "../../../../workspace-apps";
import type { WorkbenchAppId, WorkspaceAppIconKey } from "../../../../workspace-apps";
import type { WorkspaceTab } from "../../../../workspace-tabs/types";
import {
  resolvePageCitationSourceKind,
  resolvedTabPageKind,
  useWebsiteFaviconUrl
} from "./use-website-favicon";

export {
  pageCitationIconFieldsFromWorkspaceTab,
  resolvePageCitationSourceKind
} from "./use-website-favicon";

const CHIP_ICON_STROKE = 1.8;

const handleFaviconLoad = (event: SyntheticEvent<HTMLImageElement>) => {
  delete event.currentTarget.dataset.failed;
  event.currentTarget.dataset.loaded = "true";
};

const handleFaviconError = (event: SyntheticEvent<HTMLImageElement>) => {
  delete event.currentTarget.dataset.loaded;
  event.currentTarget.dataset.failed = "true";
};

const BrowserTabDefaultIcon = ({ size }: { readonly size: number }) => (
  <Globe size={size} strokeWidth={CHIP_ICON_STROKE} />
);

type WebsiteLinkIconProps = {
  readonly faviconUrl?: string | null | undefined;
  readonly pageUrl?: string | null | undefined;
  readonly size?: number;
  readonly className?: string;
  readonly resolveProviderIcon?: ProviderIconResolver | null | undefined;
};

export const WebsiteLinkIcon = ({
  faviconUrl,
  pageUrl,
  size = 12,
  className = "lyra-agents-citation-chip-icon",
  resolveProviderIcon
}: WebsiteLinkIconProps) => {
  const resolvedFaviconUrl = useWebsiteFaviconUrl(faviconUrl, pageUrl, resolveProviderIcon);
  if (resolvedFaviconUrl !== null && resolvedFaviconUrl.length > 0) {
    return (
      <span className={className} aria-hidden="true">
        <span className="lyra-agents-page-citation-chip-favicon">
          <img
            key={resolvedFaviconUrl}
            src={resolvedFaviconUrl}
            alt=""
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={handleFaviconLoad}
            onError={handleFaviconError}
          />
          <span className="lyra-agents-page-citation-chip-favicon-fallback">
            <BrowserTabDefaultIcon size={size} />
          </span>
        </span>
      </span>
    );
  }

  return (
    <span className={className} aria-hidden="true">
      <BrowserTabDefaultIcon size={size} />
    </span>
  );
};

type PageCitationTabIconProps = {
  readonly citation?: AgentPageCitation;
  readonly tab?: WorkspaceTab;
  readonly size?: number;
  readonly className?: string;
  readonly resolveProviderIcon?: ProviderIconResolver | null | undefined;
};

export const PageCitationTabIcon = ({
  citation,
  tab,
  size = 12,
  className = "lyra-agents-citation-chip-icon",
  resolveProviderIcon
}: PageCitationTabIconProps) => {
  const sourceKind = tab !== undefined
    ? "workspace-tab" as const
    : citation === undefined
      ? "browser" as const
      : resolvePageCitationSourceKind(citation);

  if (sourceKind === "terminal-tab") {
    return (
      <span className={className} aria-hidden="true">
        <SquareTerminal size={size} strokeWidth={CHIP_ICON_STROKE} />
      </span>
    );
  }

  const pageKind = tab?.pageKind ?? (citation === undefined ? null : resolvedTabPageKind(citation));
  const faviconUrl = (tab?.faviconUrl ?? citation?.faviconUrl)?.trim();
  const appId = (tab?.appId ?? citation?.appId)?.trim() ?? "";
  const appIconKey = (tab?.appIconKey ?? citation?.appIconKey)?.trim() ?? "";

  if (pageKind === "settings") {
    return (
      <span className={className} aria-hidden="true">
        <Settings2 size={size} strokeWidth={CHIP_ICON_STROKE} />
      </span>
    );
  }

  if (pageKind === "results") {
    return (
      <span className={className} aria-hidden="true">
        <Search size={size} strokeWidth={CHIP_ICON_STROKE} />
      </span>
    );
  }

  if (pageKind === "search") {
    return (
      <span className={className} aria-hidden="true">
        <House size={size} strokeWidth={CHIP_ICON_STROKE} />
      </span>
    );
  }

  if (pageKind === "terminal") {
    return (
      <span className={className} aria-hidden="true">
        <SquareTerminal size={size} strokeWidth={CHIP_ICON_STROKE} />
      </span>
    );
  }

  if (pageKind === "app" && appId.length > 0 && appIconKey.length > 0) {
    return (
      <span className={className} aria-hidden="true">
        {renderWorkspaceAppIcon(appId as WorkbenchAppId, appIconKey as WorkspaceAppIconKey)}
      </span>
    );
  }

  return (
    <WebsiteLinkIcon
      faviconUrl={faviconUrl}
      pageUrl={tab?.displayAddress ?? citation?.pageUrl}
      size={size}
      className={className}
      resolveProviderIcon={resolveProviderIcon}
    />
  );
};

const iconRoots = new WeakMap<HTMLElement, Root>();

export const mountWebsiteLinkIcon = (
  container: HTMLElement,
  faviconUrl?: string | null,
  size = 12,
  className = "lyra-agents-citation-chip-icon",
  pageUrl?: string | null,
  resolveProviderIcon?: ProviderIconResolver | null
): (() => void) => {
  let root = iconRoots.get(container);
  if (root === undefined) {
    root = createRoot(container);
    iconRoots.set(container, root);
  }
  root.render(
    <WebsiteLinkIcon
      faviconUrl={faviconUrl}
      pageUrl={pageUrl}
      size={size}
      className={className}
      resolveProviderIcon={resolveProviderIcon}
    />
  );
  return () => {
    if (iconRoots.get(container) !== root) {
      return;
    }
    root.unmount();
    iconRoots.delete(container);
  };
};

export const mountPageCitationTabIcon = (
  container: HTMLElement,
  citation: AgentPageCitation,
  resolveProviderIcon?: ProviderIconResolver | null
): void => {
  let root = iconRoots.get(container);
  if (root === undefined) {
    root = createRoot(container);
    iconRoots.set(container, root);
  }
  root.render(
    <PageCitationTabIcon
      citation={citation}
      resolveProviderIcon={resolveProviderIcon}
    />
  );
};

export const renderPageCitationTabIconNode = (
  citation: AgentPageCitation,
  size = 12,
  className = "lyra-agents-citation-chip-icon"
): ReactNode => (
  <PageCitationTabIcon citation={citation} size={size} className={className} />
);
