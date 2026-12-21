import {
  AppButton,
  AppStatusMessage,
  AppSurfaceHeader,
  AppTabs,
  type AppTabOption
} from "@renderer/ui/components";
import { Download, RefreshCw, X } from "@lyra/icons";
import { useMemo } from "react";

import type { ComponentUpdateChannel } from "../../../shared/desktop-bridge";
import type { SoftwareStoreLabels } from "./types";

export const SoftwareStoreComponentUpdatePanel = ({
  labels,
  canStage,
  channel,
  progressText,
  onChannelChange,
  onStage,
  onCancel
}: {
  readonly labels: SoftwareStoreLabels;
  readonly canStage: boolean;
  readonly channel: ComponentUpdateChannel;
  readonly progressText: string | null;
  readonly onChannelChange: (channel: ComponentUpdateChannel) => void;
  readonly onStage: () => void;
  readonly onCancel: (() => void) | undefined;
}) => {
  const options = useMemo<readonly AppTabOption<ComponentUpdateChannel>[]>(() => [
    { value: "stable", label: labels.stableChannel },
    { value: "preview", label: labels.previewChannel }
  ], [labels.previewChannel, labels.stableChannel]);
  return (
    <section className="lyra-software-store-update" aria-label={labels.updateTitle}>
      <AppSurfaceHeader
        title={labels.updateTitle}
        actions={(
          <span className="lyra-software-store-update-actions">
            <AppButton
              variant="outline"
              size="sm"
              disabled={!canStage}
              onClick={onStage}
            >
              <Download size={14} aria-hidden="true" />
              <span>{labels.checkAndStageUpdates}</span>
            </AppButton>
            {onCancel !== undefined ? (
              <AppButton variant="outline" size="sm" onClick={onCancel}>
                <X size={14} aria-hidden="true" />
                <span>{labels.cancelUpdate}</span>
              </AppButton>
            ) : null}
          </span>
        )}
      />
      <div className="lyra-software-store-update-body">
        <span className="lyra-software-store-update-channel-label">
          {labels.updateChannelLabel}
        </span>
        <AppTabs
          ariaLabel={labels.updateChannelLabel}
          value={channel}
          options={options}
          onValueChange={onChannelChange}
        />
        {progressText === null ? null : (
          <AppStatusMessage className="lyra-software-store-update-progress">
            {progressText}
          </AppStatusMessage>
        )}
      </div>
    </section>
  );
};

export const SoftwareStoreAppUpdatePanel = ({
  labels,
  canCheck,
  checkLabel,
  downloadDisabled,
  currentVersion,
  failed,
  description,
  onCheck,
  onDownload,
  onInstall
}: {
  readonly labels: SoftwareStoreLabels;
  readonly canCheck: boolean;
  readonly checkLabel: string;
  readonly downloadDisabled: boolean;
  readonly currentVersion: string;
  readonly failed: boolean;
  readonly description: string;
  readonly onCheck: () => void;
  readonly onDownload: (() => void) | undefined;
  readonly onInstall: (() => void) | undefined;
}) => {
  return (
    <section className="lyra-software-store-update" aria-label={labels.appUpdateTitle}>
      <AppSurfaceHeader
        title={labels.appUpdateTitle}
        actions={(
          <span className="lyra-software-store-update-actions">
            <AppButton variant="outline" size="sm" disabled={!canCheck} onClick={onCheck}>
              <RefreshCw size={14} aria-hidden="true" />
              <span>{checkLabel}</span>
            </AppButton>
            {onDownload !== undefined ? (
              <AppButton size="sm" disabled={downloadDisabled} onClick={onDownload}>
                <Download size={14} aria-hidden="true" /><span>{labels.appUpdateDownload}</span>
              </AppButton>
            ) : null}
            {onInstall !== undefined ? <AppButton size="sm" onClick={onInstall}>{labels.appUpdateRestart}</AppButton> : null}
          </span>
        )}
      />
      <div className="lyra-software-store-update-body">
        <AppStatusMessage>{labels.appUpdateCurrentVersion}: {currentVersion}</AppStatusMessage>
        <AppStatusMessage className={failed ? "lyra-software-store-error" : undefined}>{description}</AppStatusMessage>
      </div>
    </section>
  );
};
