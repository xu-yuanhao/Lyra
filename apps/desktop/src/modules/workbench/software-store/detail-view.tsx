import { AppBadge, AppButton } from "@renderer/ui/components";
import {
  CheckCircle2,
  History,
  PackageOpen,
  Play,
  RefreshCw,
  Settings2,
  ShieldCheck,
  ShieldOff
} from "@lyra/icons";
import type { ReactNode } from "react";

import type { WorkspaceAppActiveModuleSnapshot } from "../workspace-apps";
import {
  formatDate,
  getAgentAccessLabel,
  getSoftwareAgentAccess,
  type BuiltinSoftwareItem,
  type ComponentSoftwareItem,
  type UiuxSoftwareItem
} from "./catalog-model";
import {
  badgeToneForRisk,
  DetailFact,
  ItemIcon
} from "./catalog-item-view";
import type {
  SoftwareStoreLabels
} from "./types";

export const SoftwareDetail = ({
  item,
  labels,
  action
}: {
  readonly item: BuiltinSoftwareItem;
  readonly labels: SoftwareStoreLabels;
  readonly action: { readonly open: (() => void) | undefined; readonly title: string; readonly label: string };
}) => {
  const software = item.software;
  return (
    <article className="lyra-software-store-detail-panel">
      <header className="lyra-software-store-detail-head">
        <span className="lyra-software-store-detail-icon" aria-hidden="true">
          <ItemIcon item={item} size={20} />
        </span>
        <div className="lyra-software-store-detail-copy">
          <h2>{software.title}</h2>
        </div>
        <span className="lyra-software-store-detail-actions">
          <AppButton
            variant="outline"
            size="sm"
            disabled={action.open === undefined}
            title={action.title}
            onClick={action.open}
          >
            <Play size={14} aria-hidden="true" />
            <span>{action.label}</span>
          </AppButton>
        </span>
      </header>
      <dl className="lyra-software-store-facts">
        <DetailFact label={labels.typeLabel}>
          {software.source === "builtin" ? labels.builtinType : labels.uiuxType}
        </DetailFact>
        <DetailFact label={labels.categoryLabel}>{software.category ?? "-"}</DetailFact>
        <DetailFact label={labels.versionLabel}>{software.version ?? "-"}</DetailFact>
        <DetailFact label={labels.agentAccessLabel}>
          {getAgentAccessLabel(getSoftwareAgentAccess(software), labels)}
        </DetailFact>
      </dl>
      <section className="lyra-software-store-permissions">
        <strong>{labels.actionsLabel}</strong>
        {software.actions.length === 0 ? (
          <span>{labels.noActions}</span>
        ) : (
          <ul className="lyra-software-store-action-list">
            {software.actions.map((action) => (
              <li key={action.id}>
                <span>{action.title}</span>
                <AppBadge tone={badgeToneForRisk(action.risk)}>
                  {labels.riskLabel}: {action.risk}
                </AppBadge>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
};

const ModuleContributionGroup = ({
  title,
  emptyLabel,
  hasItems,
  children
}: {
  readonly title: string;
  readonly emptyLabel: string;
  readonly hasItems: boolean;
  readonly children: ReactNode;
}) => (
  <section className="lyra-software-store-permissions">
    <strong>{title}</strong>
    {hasItems ? (
      <ul className="lyra-software-store-action-list">
        {children}
      </ul>
    ) : (
      <span>{emptyLabel}</span>
    )}
  </section>
);

const ModuleContributionMetadata = ({
  id,
  version,
  capability,
  labels
}: {
  readonly id: string;
  readonly version: string;
  readonly capability?: string;
  readonly labels: SoftwareStoreLabels;
}) => (
  <span className="lyra-software-store-contribution-meta">
    <AppBadge title={id}>{id}</AppBadge>
    <AppBadge tone="success">{version}</AppBadge>
    {capability === undefined ? null : (
      <AppBadge tone="info">
        {labels.requiredCapabilityLabel}: {capability}
      </AppBadge>
    )}
  </span>
);

export const ActiveModuleContributions = ({
  snapshot,
  labels,
  busy,
  onExecuteCommand,
  onOpenSettings
}: {
  readonly snapshot: WorkspaceAppActiveModuleSnapshot;
  readonly labels: SoftwareStoreLabels;
  readonly busy: boolean;
  readonly onExecuteCommand: (commandId: string) => void;
  readonly onOpenSettings: (route: string) => void;
}) => (
  <section
    className="lyra-software-store-contributions"
    aria-label={labels.contributionsLabel}
  >
    <ModuleContributionGroup
      title={labels.contributionCommandsLabel}
      emptyLabel={labels.noContributions}
      hasItems={snapshot.commands.length > 0}
    >
      {snapshot.commands.map((command) => (
        <li key={command.id}>
          <span className="lyra-software-store-contribution-copy">
            <span>{command.title}</span>
            <code>{command.id}</code>
          </span>
          <span className="lyra-software-store-contribution-actions">
            {command.requiredCapability === undefined ? null : (
              <AppBadge tone="info">
                {labels.requiredCapabilityLabel}: {command.requiredCapability}
              </AppBadge>
            )}
            <AppButton
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                onExecuteCommand(command.id);
              }}
            >
              <Play size={13} aria-hidden="true" />
              <span>{labels.runCommand}</span>
            </AppButton>
          </span>
        </li>
      ))}
    </ModuleContributionGroup>
    <ModuleContributionGroup
      title={labels.contributionSettingsLabel}
      emptyLabel={labels.noContributions}
      hasItems={snapshot.settings.length > 0}
    >
      {snapshot.settings.map((setting) => (
        <li key={setting.id}>
          <span className="lyra-software-store-contribution-copy">
            <span>{setting.title}</span>
            <code>{setting.id} · {setting.route}</code>
          </span>
          <AppButton
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              onOpenSettings(setting.route);
            }}
          >
            <Settings2 size={13} aria-hidden="true" />
            <span>{labels.openContributionSettings}</span>
          </AppButton>
        </li>
      ))}
    </ModuleContributionGroup>
    <ModuleContributionGroup
      title={labels.contributionStatusLabel}
      emptyLabel={labels.noContributions}
      hasItems={snapshot.status.length > 0}
    >
      {snapshot.status.map((status) => (
        <li key={status.id}>
          <span>{status.title}</span>
          <ModuleContributionMetadata
            id={status.id}
            version={snapshot.version}
            labels={labels}
          />
        </li>
      ))}
    </ModuleContributionGroup>
    <ModuleContributionGroup
      title={labels.contributionCapabilitiesLabel}
      emptyLabel={labels.noContributions}
      hasItems={snapshot.capabilities.length > 0}
    >
      {snapshot.capabilities.map((capability) => (
        <li key={capability.id}>
          <span>{capability.title}</span>
          <ModuleContributionMetadata
            id={capability.id}
            version={capability.version}
            labels={labels}
          />
        </li>
      ))}
    </ModuleContributionGroup>
    <ModuleContributionGroup
      title={labels.contributionEventsLabel}
      emptyLabel={labels.noContributions}
      hasItems={snapshot.events.length > 0}
    >
      {snapshot.events.map((event) => (
        <li key={event.id}>
          <span>{event.title}</span>
          <ModuleContributionMetadata
            id={event.id}
            version={snapshot.version}
            {...(event.requiredCapability === undefined
              ? {}
              : { capability: event.requiredCapability })}
            labels={labels}
          />
        </li>
      ))}
    </ModuleContributionGroup>
  </section>
);

export const ComponentDetail = ({
  item,
  moduleDetail,
  labels,
  onActivate,
  onRollback,
  onRepair,
  contributions
}: {
  readonly item: ComponentSoftwareItem;
  readonly moduleDetail: {
    readonly rendererStatus: string;
    readonly statusLabel: string;
    readonly showRepair: boolean;
    readonly showRollback: boolean;
    readonly restartToApply: boolean;
    readonly canRepair: boolean;
    readonly canRollback: boolean;
    readonly canActivate: boolean;
  };
  readonly labels: SoftwareStoreLabels;
  readonly onActivate: () => void;
  readonly onRollback: () => void;
  readonly onRepair: () => void;
  readonly contributions: JSX.Element | null;
}) => {
  const component = item.component;
  const { rendererStatus, statusLabel, showRepair, showRollback, restartToApply, canRepair, canRollback, canActivate } = moduleDetail;
  return (
    <article className="lyra-software-store-detail-panel">
      <header className="lyra-software-store-detail-head">
        <span className="lyra-software-store-detail-icon" aria-hidden="true">
          <ItemIcon item={item} size={20} />
        </span>
        <div className="lyra-software-store-detail-copy">
          <h2>{component.componentId}</h2>
        </div>
        <span className="lyra-software-store-detail-actions">
          {!showRepair ? null : (
            <AppButton
              variant="outline"
              size="sm"
              disabled={!canRepair}
              onClick={onRepair}
            >
              <PackageOpen size={14} aria-hidden="true" />
              <span>{labels.repairModule}</span>
            </AppButton>
          )}
          {!showRollback ? null : (
            <AppButton
              variant="outline"
              size="sm"
              disabled={!canRollback}
              onClick={onRollback}
            >
              <History size={14} aria-hidden="true" />
              <span>{labels.rollback}</span>
            </AppButton>
          )}
          <AppButton
            variant="outline"
            size="sm"
            disabled={!canActivate}
            onClick={onActivate}
          >
            {restartToApply ? (
              <RefreshCw size={14} aria-hidden="true" />
            ) : (
              <Play size={14} aria-hidden="true" />
            )}
            <span>{restartToApply ? labels.restartAndApply : labels.activate}</span>
          </AppButton>
        </span>
      </header>
      <dl className="lyra-software-store-facts">
        <DetailFact label={labels.typeLabel}>{labels.componentType}</DetailFact>
        <DetailFact label={labels.categoryLabel}>{component.kind}</DetailFact>
        <DetailFact label={labels.versionLabel}>{component.active ?? "-"}</DetailFact>
        <DetailFact label={labels.statusLabel}>
          {statusLabel}
        </DetailFact>
        {component.kind !== "app" ? null : (
          <DetailFact label={labels.contributionsLabel}>{rendererStatus}</DetailFact>
        )}
      </dl>
      <section className="lyra-software-store-permissions">
        <strong>{labels.versionLabel}</strong>
        <ul className="lyra-software-store-action-list">
          {component.versions.map((version) => (
            <li key={`${version.version}:${version.target}`}>
              <span>{version.version} · {version.target}</span>
              <span>{formatDate(version.installedAt)}</span>
            </li>
          ))}
        </ul>
      </section>
      {contributions}
    </article>
  );
};

export const UiuxDetail = ({
  item,
  labels,
  statusLabel,
  canChangeTrust,
  canActivate,
  onTrust,
  onRevoke,
  onActivate
}: {
  readonly item: UiuxSoftwareItem;
  readonly statusLabel: string;
  readonly labels: SoftwareStoreLabels;
  readonly canChangeTrust: boolean;
  readonly canActivate: boolean;
  readonly onTrust: (() => void) | undefined;
  readonly onRevoke: (() => void) | undefined;
  readonly onActivate: () => void;
}) => {
  const installed = item.installed;
  return (
    <article className="lyra-software-store-detail-panel">
      <header className="lyra-software-store-detail-head">
        <span className="lyra-software-store-detail-icon" aria-hidden="true">
          <ItemIcon item={item} size={20} />
        </span>
        <div className="lyra-software-store-detail-copy">
          <h2>{item.name}</h2>
        </div>
        <span className="lyra-software-store-detail-actions">
          {onRevoke !== undefined ? (
            <AppButton variant="outline" size="sm" disabled={!canChangeTrust} onClick={onRevoke}>
              <ShieldOff size={14} aria-hidden="true" />
              <span>{labels.revokeTrust}</span>
            </AppButton>
          ) : onTrust !== undefined ? (
            <AppButton variant="outline" size="sm" disabled={!canChangeTrust} onClick={onTrust}>
              <ShieldCheck size={14} aria-hidden="true" />
              <span>{labels.trust}</span>
            </AppButton>
          ) : null}
          <AppButton
            variant="outline"
            size="sm"
            disabled={!canActivate}
            onClick={onActivate}
          >
            {item.active
              ? <CheckCircle2 size={14} aria-hidden="true" />
              : <Play size={14} aria-hidden="true" />}
            <span>{labels.activate}</span>
          </AppButton>
        </span>
      </header>
      <dl className="lyra-software-store-facts">
        <DetailFact label={labels.typeLabel}>{labels.uiuxType}</DetailFact>
        <DetailFact label={labels.versionLabel}>{item.version}</DetailFact>
        <DetailFact label={labels.sourceLabel}>{item.sourceLabel}</DetailFact>
        <DetailFact label={labels.statusLabel}>
          {statusLabel}
        </DetailFact>
        {installed === undefined ? null : (
          <>
            <DetailFact label={labels.installedAtLabel}>
              {formatDate(installed.installedAt)}
            </DetailFact>
            <DetailFact label={labels.updatedAtLabel}>
              {formatDate(installed.updatedAt)}
            </DetailFact>
          </>
        )}
      </dl>
      <section className="lyra-software-store-permissions">
        <strong>{labels.permissionsLabel}</strong>
        {item.permissions.length === 0 ? (
          <span>{labels.noPermissions}</span>
        ) : (
          <ul className="lyra-software-store-chip-list">
            {item.permissions.map((permission) => (
              <li key={permission}>
                <AppBadge>{permission}</AppBadge>
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
};
