import { FolderOpen } from "@lyra/icons";

import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import {
  AppIconButton,
  AppInput,
  AppSelect,
  AppSettingsRow,
  AppSettingsSection,
  AppSwitch,
  AppTextarea
} from "@renderer/ui/components";
import { useDownloadSettings } from "./use-download-settings";
import type { SettingsDownloadsLabels } from "./types";

type Props = {
  readonly desktopApi: LyraDesktopApi | null;
  readonly labels: SettingsDownloadsLabels;
  readonly onChooseDirectory: () => Promise<string | null>;
};

export const SettingsDownloadsView = ({ desktopApi, labels, onChooseDirectory }: Props) => {
  const model = useDownloadSettings(desktopApi, onChooseDirectory);
  return <DownloadSettingsContent model={model} labels={labels} />;
};

const DownloadSettingsContent = ({ model, labels }: {
  readonly model: ReturnType<typeof useDownloadSettings>;
  readonly labels: SettingsDownloadsLabels;
}) => {
  if (model === null) return (
    <AppSettingsSection label={labels.title}>
      <AppSettingsRow title={labels.unavailable} />
    </AppSettingsSection>
  );
  const {
    defaultDirectory, proxyMode, showProxyUrl, dhtEnabled, peerExchangeEnabled, localPeerDiscoveryEnabled,
    proxyUrlDraft, setProxyUrlDraft, seedTimeDraft, setSeedTimeDraft, trackersDraft, setTrackersDraft,
    chooseDefaultDirectory, commitProxyUrl, commitSeedTime, commitTrackers, changeProxyMode, changeDht,
    changePeerExchange, changeLocalPeerDiscovery
  } = model;

  return (
    <div className="lyra-settings-downloads">
      <AppSettingsSection label={labels.title}>
        <AppSettingsRow
          title={labels.defaultDirectory}
          description={defaultDirectory ?? labels.defaultDirectorySystem}
          control={(
            <AppIconButton
              type="button"
              aria-label={labels.chooseDirectory}
              title={labels.chooseDirectory}
              onClick={chooseDefaultDirectory}
            >
              <FolderOpen size={14} aria-hidden="true" />
            </AppIconButton>
          )}
        />
      </AppSettingsSection>
      <AppSettingsSection label={labels.proxySection}>
        <AppSettingsRow
          title={labels.proxyMode}
          control={(
            <AppSelect
              ariaLabel={labels.proxyMode}
              className="lyra-settings-select"
              contentClassName="lyra-settings-select-content"
              value={proxyMode}
              options={[
                { value: "system", label: labels.proxyModeSystem },
                { value: "direct", label: labels.proxyModeDirect },
                { value: "http", label: labels.proxyModeHttp },
                { value: "socks5", label: labels.proxyModeSocks5 }
              ]}
              onValueChange={changeProxyMode}
            />
          )}
        />
        {showProxyUrl ? (
          <AppSettingsRow
            title={labels.proxyUrl}
            control={(
              <AppInput
                aria-label={labels.proxyUrl}
                className="lyra-settings-input lyra-settings-inline-input"
                value={proxyUrlDraft}
                placeholder={labels.proxyUrlPlaceholder}
                onChange={(event) => {
                  setProxyUrlDraft(event.target.value);
                }}
                onBlur={commitProxyUrl}
              />
            )}
          />
        ) : null}
      </AppSettingsSection>
      <AppSettingsSection label={labels.btSection}>
        <AppSettingsRow
          title={labels.btDht}
          control={(
            <AppSwitch
              checked={dhtEnabled}
              aria-label={labels.btDht}
              onCheckedChange={changeDht}
            />
          )}
        />
        <AppSettingsRow
          title={labels.btPeerExchange}
          control={(
            <AppSwitch
              checked={peerExchangeEnabled}
              aria-label={labels.btPeerExchange}
              onCheckedChange={changePeerExchange}
            />
          )}
        />
        <AppSettingsRow
          title={labels.btLocalPeerDiscovery}
          control={(
            <AppSwitch
              checked={localPeerDiscoveryEnabled}
              aria-label={labels.btLocalPeerDiscovery}
              onCheckedChange={changeLocalPeerDiscovery}
            />
          )}
        />
        <AppSettingsRow
          title={labels.btSeedTime}
          control={(
            <AppInput
              aria-label={labels.btSeedTime}
              className="lyra-settings-input lyra-settings-inline-input"
              inputMode="numeric"
              value={seedTimeDraft}
              onChange={(event) => {
                setSeedTimeDraft(event.target.value);
              }}
              onBlur={commitSeedTime}
            />
          )}
        />
        <AppSettingsRow
          className="lyra-settings-row-block-control"
          title={labels.btTrackers}
          control={(
            <AppTextarea
              aria-label={labels.btTrackers}
              className="lyra-settings-textarea"
              value={trackersDraft}
              placeholder={labels.btTrackersPlaceholder}
              onChange={(event) => {
                setTrackersDraft(event.target.value);
              }}
              onBlur={commitTrackers}
            />
          )}
        />
      </AppSettingsSection>
    </div>
  );
};