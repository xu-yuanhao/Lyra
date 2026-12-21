import { useRef, useState } from "react";
import { Pencil, RefreshCw, Trash2 } from "@lyra/icons";

import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { AppButton, AppEmptyState, AppIconButton, AppInput, AppStatusMessage, AppTooltip } from "@renderer/ui/components";
import { useSettingsAccount, type TokenActivityView } from "./use-settings-account";
import { IdentityIconView } from "../identity";
import type { SettingsAccount, SettingsAccountLabels } from "./settings-surface-types";

type SettingsAccountPageProps = {
  readonly account: SettingsAccount;
  readonly desktopApi: LyraDesktopApi | null;
  readonly labels: SettingsAccountLabels;
};

type TokenActivityModel = NonNullable<ReturnType<typeof useSettingsAccount>["statsView"]>["activityChart"];

const TokenActivityChart = ({
  chart,
  labels
}: {
  readonly chart: TokenActivityModel;
  readonly labels: SettingsAccountLabels;
}) => {
  const [view, setView] = useState<TokenActivityView>("daily");
  const [tooltip, setTooltip] = useState<{
    readonly text: string;
    readonly left: number;
    readonly top: number;
  } | null>(null);
  const heatmapRegionRef = useRef<HTMLDivElement>(null);

  return (
    <section className="lyra-account-panel lyra-account-token-activity">
      <header className="lyra-account-panel-header">
        <div>
          <h3>{labels.tokenActivity}</h3>
          <span>{labels.lastTwelveMonths}</span>
        </div>
        <div className="lyra-account-chart-tabs" role="group" aria-label={labels.tokenActivity}>
          {([
            ["daily", labels.daily],
            ["weekly", labels.weekly],
            ["cumulative", labels.cumulative]
          ] as const).map(([id, label]) => (
            <AppButton
              key={id}
              variant="ghost"
              size="sm"
              className={view === id ? "lyra-account-chart-tab-active" : undefined}
              onClick={() => setView(id)}
            >
              {label}
            </AppButton>
          ))}
        </div>
      </header>
      {view === "daily" ? (
        <div ref={heatmapRegionRef} className="lyra-account-heatmap-region">
          <div className="lyra-account-heatmap-scroll">
            <div className="lyra-account-heatmap-content">
              <div className="lyra-account-heatmap-months" aria-hidden="true">
                {chart.monthMarkers.map((marker) => (
                  <span
                    key={marker.key}
                    style={{ left: `${marker.leftPercent}%` }}
                  >
                    {marker.label}
                  </span>
                ))}
              </div>
              <div className="lyra-account-heatmap" aria-label={labels.daily}>
                {Array.from({ length: chart.leadingBlanks }, (_, index) => (
                  <span key={`blank-${index}`} className="lyra-account-heatmap-cell lyra-account-heatmap-cell-empty" />
                ))}
                {chart.heatmapCells.map((cell) => (
                  <span
                    key={cell.date}
                    className={`lyra-account-heatmap-cell lyra-account-heatmap-level-${cell.level}`}
                    aria-label={cell.ariaLabel}
                    onMouseEnter={(event) => {
                      const region = heatmapRegionRef.current?.getBoundingClientRect();
                      const rect = event.currentTarget.getBoundingClientRect();
                      if (region === undefined) return;
                      setTooltip({
                        text: cell.tooltipText,
                        left: rect.left - region.left + (rect.width / 2),
                        top: rect.top - region.top
                      });
                    }}
                    onMouseLeave={() => setTooltip(null)}
                  />
                ))}
              </div>
            </div>
          </div>
          {tooltip === null ? null : (
            <div
              className="lyra-account-heatmap-tooltip"
              role="tooltip"
              style={{ left: tooltip.left, top: tooltip.top }}
            >
              {tooltip.text}
            </div>
          )}
        </div>
      ) : (
        <div className="lyra-account-week-chart" aria-label={view === "weekly" ? labels.weekly : labels.cumulative}>
          {chart.barsByView[view].map((bar) => (
            <span
              key={`${view}-${bar.index}`}
              className="lyra-account-week-bar"
              style={{ height: `${bar.heightPercent}%` }}
              title={bar.title}
            />
          ))}
        </div>
      )}
    </section>
  );
};

export const SettingsAccountPage = ({ account, desktopApi, labels }: SettingsAccountPageProps) => {
  const model = useSettingsAccount(account, desktopApi, labels);
  return <SettingsAccountContent model={model} account={account} labels={labels} />;
};

const SettingsAccountContent = ({ model, account, labels }: Pick<SettingsAccountPageProps, "account" | "labels"> & {
  readonly model: ReturnType<typeof useSettingsAccount>;
}) => {
  const {
    statsView,
    statsError,
    statsLoading,
    loadStats,
    editing,
    beginEdit,
    displayName,
    setDisplayName,
    avatarUrl,
    setAvatarUrl,
    editError,
    profileSaving,
    handleCancelEdit,
    handleSaveProfile
  } = model;

  return (
    <section className="lyra-settings-category lyra-settings-category-account" aria-labelledby="lyra-settings-account-heading">
      <header className="lyra-settings-category-header">
        <h2 id="lyra-settings-account-heading">{labels.title}</h2>
      </header>
      <div className="lyra-account-profile">
        <IdentityIconView
          className="lyra-account-profile-avatar"
          iconUrl={account.avatarUrl}
          label={account.displayName}
          fallback={account.kind === "local"
            ? <span className="lyra-settings-account-local-logo lyra-settings-nav-logo" />
            : account.displayName.slice(0, 1).toUpperCase()}
        />
        <div className="lyra-account-profile-copy">
          <h3>{account.displayName}</h3>
          {account.email === null || account.email === undefined ? null : <p>{account.email}</p>}
          <span>{account.kind === "signed-in" ? labels.cloudAccount : labels.localAccount} · {labels.deviceScope}</span>
        </div>
        {account.kind === "local" ? (
          <AppButton
            variant="secondary"
            size="sm"
            disabled={account.actionPending}
            onClick={account.onAction}
          >
            {account.actionLabel}
          </AppButton>
        ) : (
          <div className="lyra-account-profile-actions">
            {account.onUpdateProfile === undefined ? null : (
              <AppTooltip content={labels.edit}>
                <AppIconButton
                  aria-label={labels.edit}
                  title={labels.edit}
                  onClick={beginEdit}
                >
                  <Pencil size={15} aria-hidden="true" />
                </AppIconButton>
              </AppTooltip>
            )}
            {account.deleteAction === undefined ? null : (
              <AppTooltip content={account.deleteAction.label}>
                <AppIconButton
                  aria-label={account.deleteAction.label}
                  title={account.deleteAction.label}
                  tone="danger"
                  disabled={account.deleteAction.pending || account.actionPending}
                  onClick={account.deleteAction.onSelect}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </AppIconButton>
              </AppTooltip>
            )}
          </div>
        )}
      </div>

      {!editing ? null : (
        <section className="lyra-account-panel lyra-account-edit-form">
          <label htmlFor="lyra-account-display-name">
            <span>{labels.displayName}</span>
            <AppInput id="lyra-account-display-name" aria-label={labels.displayName} value={displayName} maxLength={80} onChange={(event) => setDisplayName(event.target.value)} />
          </label>
          <label htmlFor="lyra-account-avatar-url">
            <span>{labels.avatarUrl}</span>
            <AppInput id="lyra-account-avatar-url" aria-label={labels.avatarUrl} value={avatarUrl} placeholder={labels.avatarUrlPlaceholder} onChange={(event) => setAvatarUrl(event.target.value)} />
            <small>{labels.avatarUrlDescription}</small>
          </label>
          {editError === null ? null : (
            <AppStatusMessage className="lyra-account-inline-error" role="alert" tone="error">
              {editError}
            </AppStatusMessage>
          )}
          <div className="lyra-account-edit-actions">
            <AppButton variant="ghost" size="sm" disabled={profileSaving} onClick={handleCancelEdit}>{labels.cancel}</AppButton>
            <AppButton variant="default" size="sm" disabled={profileSaving} onClick={handleSaveProfile}>{labels.save}</AppButton>
          </div>
        </section>
      )}

      {statsLoading ? <div className="lyra-account-loading">{labels.loading}</div> : null}
      {!statsLoading && statsError !== null ? (
        <section className="lyra-account-panel lyra-account-error" role="alert">
          <p>{statsError}</p>
          <AppButton variant="secondary" size="sm" onClick={loadStats}>
            <RefreshCw size={14} aria-hidden="true" />
            {labels.retry}
          </AppButton>
        </section>
      ) : null}
      {statsView === null ? null : (
        <>
          <div className="lyra-account-summary-grid">
            {statsView.summaryItems.map(({ label, value }) => (
              <div key={label} className="lyra-account-summary-item">
                <strong>{value}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
          {!statsView.hasActivity ? (
            <AppEmptyState
              className="lyra-account-empty"
              data-panel="true"
              density="compact"
              title={labels.noActivity}
            />
          ) : (
            <>
              <TokenActivityChart chart={statsView.activityChart} labels={labels} />
              <div className="lyra-account-detail-grid">
                <section className="lyra-account-panel">
                  <h3>{labels.activityOverview}</h3>
                  <dl className="lyra-account-stat-list">
                    {statsView.overviewItems.map(({ label, value }) => (
                      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                    ))}
                  </dl>
                  <p className="lyra-account-coverage-note">{statsView.coverageNote}</p>
                </section>
                <section className="lyra-account-panel">
                  <h3>{labels.topModels}</h3>
                  {statsView.topModels.length === 0 ? <p className="lyra-account-muted">{labels.noModelActivity}</p> : (
                    <ol className="lyra-account-model-list">
                      {statsView.topModels.map((model) => (
                        <li key={`${model.providerId}:${model.modelId}`}>
                          <span><strong>{model.modelId}</strong><small>{model.providerId}</small></span>
                          <span>{model.successfulCalls} {labels.successfulCalls}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>
            </>
          )}
        </>
      )}

    </section>
  );
};
