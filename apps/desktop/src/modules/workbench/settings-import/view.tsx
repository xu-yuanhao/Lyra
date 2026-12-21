import type { ReactNode } from "react";
import { useImportSettings } from "./use-import-settings";

import type {
  AgentImportSource,
  AgentImportSourceId
} from "../../../shared/agent";
import type {
  BrowserImportBrowserId,
  BrowserImportProfile,
} from "../../../shared/browser-import";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import braveIconUrl from "@renderer/assets/import-sources/brave.svg";
import chromeIconUrl from "@renderer/assets/import-sources/chrome.svg";
import chromiumIconUrl from "@renderer/assets/import-sources/chromium.svg";
import claudeIconUrl from "@renderer/assets/import-sources/claude.svg";
import codexIconUrl from "@renderer/assets/import-sources/codex.svg";
import cursorIconUrl from "@renderer/assets/import-sources/cursor.svg";
import edgeIconUrl from "@renderer/assets/import-sources/edge.svg";
import firefoxIconUrl from "@renderer/assets/import-sources/firefox.svg";
import openCodeIconUrl from "@renderer/assets/provider-icons/opencode.svg";
import vivaldiIconUrl from "@renderer/assets/import-sources/vivaldi.svg";
import zedIconUrl from "@renderer/assets/import-sources/zed.svg";
import {
  AppButton,
  AppSettingsRow,
  AppSettingsSection,
  AppSubPageBack,
  AppSwitch
} from "@renderer/ui/components";
import { IdentityIconView } from "../identity";

export type SettingsImportLabels = {
  readonly title: string;
  readonly description: string;
  readonly detect: string;
  readonly sync: string;
  readonly synced: string;
  readonly needsAttention: string;
  readonly noContent: string;
  readonly skills: string;
  readonly mcp: string;
  readonly back: string;
  readonly loading: string;
  readonly unavailable: string;
  readonly browsersDescription: string;
  readonly browserImport: string;
  readonly browserEmpty: string;
  readonly cookies: string;
  readonly sites: string;
  readonly browserIssueKeyring: string;
  readonly browserIssueAppBound: string;
  readonly browserIssueGeneric: string;
};

type Props = {
  readonly desktopApi: LyraDesktopApi | null;
  readonly labels: SettingsImportLabels;
};

const sourceIconUrls: Readonly<Record<AgentImportSourceId, string>> = {
  claude: claudeIconUrl,
  cursor: cursorIconUrl,
  codex: codexIconUrl,
  opencode: openCodeIconUrl,
  zed: zedIconUrl
};

const monochromeSourceIds: readonly AgentImportSourceId[] = ["cursor", "codex", "zed"];

/** Chrome's channels ship the same mark, so one asset covers every Chrome install. */
const browserIconUrls: Readonly<Record<BrowserImportBrowserId, string>> = {
  chrome: chromeIconUrl,
  "chrome-beta": chromeIconUrl,
  "chrome-dev": chromeIconUrl,
  "chrome-canary": chromeIconUrl,
  chromium: chromiumIconUrl,
  brave: braveIconUrl,
  edge: edgeIconUrl,
  vivaldi: vivaldiIconUrl,
  firefox: firefoxIconUrl
};

/** The account picture of a profile, sitting on the browser mark's bottom-right
 * corner. The account initial stands in when the browser cached no picture. */
const accountBadge = (profile: BrowserImportProfile): ReactNode => {
  const initial = profile.accountEmail?.trim().charAt(0).toLocaleUpperCase();
  if (initial === undefined && profile.avatarDataUrl === undefined) return null;
  return (
    <IdentityIconView
      className="lyra-settings-import-source-avatar"
      iconUrl={profile.avatarDataUrl}
      fallback={initial ?? ""}
    />
  );
};

const ImportSourceIcon = ({
  src,
  monochrome = false,
  badge
}: {
  readonly src: string;
  readonly monochrome?: boolean;
  readonly badge?: ReactNode;
}) => (
  <span className="lyra-settings-import-source-icon-frame">
    <img
      alt=""
      aria-hidden="true"
      className="lyra-settings-import-source-icon"
      data-monochrome={monochrome ? "true" : undefined}
      src={src}
    />
    {badge}
  </span>
);

const SourceTitle = ({ source }: { readonly source: AgentImportSource }) => (
  <span className="lyra-settings-import-source-title">
    <ImportSourceIcon
      monochrome={monochromeSourceIds.includes(source.id)}
      src={sourceIconUrls[source.id]}
    />
    <span>{source.label}</span>
  </span>
);

const BrowserTitle = ({ profile }: { readonly profile: BrowserImportProfile }) => (
  <span className="lyra-settings-import-source-title">
    <ImportSourceIcon badge={accountBadge(profile)} src={browserIconUrls[profile.browser]} />
    <span>{`${profile.browserLabel} · ${profile.profileName}`}</span>
  </span>
);

/**
 * One row per browser profile, so a browser with three profiles shows up three
 * times. The rows join the agent import list: same divider, same row shape.
 */
const BrowserImportRows = ({
  model,
  labels
}: {
  readonly model: NonNullable<ReturnType<typeof useImportSettings>["browser"]>;
  readonly labels: SettingsImportLabels;
}) => {
  const { rows, error } = model;
  return (
    <>
      {rows === null ? null : rows.length === 0 ? (
        <AppSettingsRow title={labels.browserEmpty} description={labels.browsersDescription} />
      ) : rows.map(({ profile, description, pending, disabled, onImport }) => {
        return (
          <AppSettingsRow
            key={profile.id}
            title={<BrowserTitle profile={profile} />}
            className="lyra-settings-import-source lyra-settings-import-browser"
            description={description}
            control={(
              <AppButton
                type="button"
                variant="outline"
                size="md"
                disabled={disabled}
                onClick={onImport}
              >
                {pending ? labels.loading : labels.browserImport}
              </AppButton>
            )}
          />
        );
      })}
      {error === null ? null : <AppSettingsRow title={labels.needsAttention} description={error} />}
    </>
  );
};

export const SettingsImportView = ({ desktopApi, labels }: Props) => {
  const settings = useImportSettings(desktopApi, labels);
  return <ImportSettingsContent {...settings} labels={labels} />;
};

const ImportSettingsContent = ({ model, browser, labels }: {
  readonly model: ReturnType<typeof useImportSettings>["model"];
  readonly browser: ReturnType<typeof useImportSettings>["browser"];
  readonly labels: SettingsImportLabels;
}) => {
  if (model === null) {
    return <AppSettingsSection label={labels.title}><AppSettingsRow title={labels.unavailable} /></AppSettingsSection>;
  }

  const { sources, detail, error } = model;
  if (detail !== null) {
    const { preferences } = detail;
    return (
      <div className="lyra-settings-import-detail">
        <AppSubPageBack label={labels.back} onClick={detail.onBack} />
        <AppSettingsSection label={detail.title}>
          <AppSettingsRow
            title={labels.skills}
            description={detail.skillsDescription}
            control={<AppSwitch aria-label={labels.skills} checked={preferences.skills} onCheckedChange={preferences.setSkills} />}
          />
          <AppSettingsRow
            title={labels.mcp}
            description={detail.mcpDescription}
            control={<AppSwitch aria-label={labels.mcp} checked={preferences.mcp} onCheckedChange={preferences.setMcp} />}
          />
        </AppSettingsSection>
      </div>
    );
  }

  return (
    <div className="lyra-settings-import">
      <AppSettingsSection label={labels.title} titlePlacement="none">
        <div className="lyra-settings-row-list" role="group" aria-label={labels.title}>
          {sources.map(({ source, description, action, onSelect }) => {
            return (
              <AppSettingsRow
                key={source.id}
                title={<SourceTitle source={source} />}
                className="lyra-settings-import-source"
                role="button"
                tabIndex={0}
                onClick={onSelect}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") onSelect(); }}
                description={description}
                control={action === null ? undefined : (
                  <AppButton
                    type="button"
                    variant={action.primary ? "default" : "outline"}
                    size="md"
                    disabled={action.disabled}
                    onClick={(event) => { event.stopPropagation(); action.onClick(); }}
                  >
                    {action.label}
                  </AppButton>
                )}
              />
            );
          })}
          {browser === null ? null : (
            <BrowserImportRows model={browser} labels={labels} />
          )}
        </div>
        {error === null ? null : <AppSettingsRow title={labels.needsAttention} description={error} />}
      </AppSettingsSection>
    </div>
  );
};
