import { ChevronRight, Pencil, Plus, RefreshCw, Save, Trash2 } from "@lyra/icons";
import {
  AppButton,
  AppEmptyState,
  AppIconButton,
  AppInput,
  AppObjectRow,
  AppSearchField,
  AppStatusMessage,
  AppSubPageBack,
  AppSwitch
} from "@renderer/ui/components";
import { AgentProviderBrandIcon } from "../agent-provider-brand-icon";
import type { useModelList } from "./use-model-list";
import type { useProviderSetup } from "./use-provider-setup";
import { SubscriptionRouteLogin } from "./subscription-accounts";
import {
  SettingsAiModelCapabilitiesView,
  type SettingsAiLabels,
} from "./model-capabilities-view";
import { SettingsAiInputField } from "./settings-ai-fields";

type SettingsAiModelsContentProps = {
  readonly labels: SettingsAiLabels;
  readonly providerSetup: Omit<ReturnType<typeof useProviderSetup>, "resetProviderSetup">;
  readonly modelList: ReturnType<typeof useModelList>;
  readonly isAddingModel: boolean;
  readonly isSaving: boolean;
  readonly errorMessage: string | null;
  readonly onToggleProviderSetup: () => void;
};

export const SettingsAiModelsContent = ({ labels, providerSetup, modelList, isAddingModel, isSaving, errorMessage, onToggleProviderSetup }: SettingsAiModelsContentProps) => {
  const { selectedProviderRouteId, providerQuery, providerRoutes, selectedProviderRoute, providerBaseUrl, setProviderBaseUrl, providerApiKey, setProviderApiKey, selectedRouteNeedsUrl, selectedRouteAllowsAuth, providerRouteMatches, searchProviders, selectProviderRoute, submitProvider, submitCustomModel, isAddingCustomModel, toggleCustomModelForm, customModelId, setCustomModelId, canSubmitCustomModel, discoveredModelEntries, shouldShowDisableAllDiscoveredModels, allDiscoveredModelsDisabled, toggleDiscoveredModel, toggleAllDiscoveredModels, syncConnectedProvider, isDiscoveringModels, discoveryReturnedEmpty, discover, subscriptionLogin } = providerSetup;
  const { findModelForRoute, query, setQuery, setShowAllModels, setDrilledProviderKey, setDrilledModelId, hasConfiguredModels, visibleModels, canShowAllModels, filteredProviderGroups, drilledProviderGroup, drilledModel, visibleDrilledModels, canShowAllDrilledModels, modelProviderBaseUrl, modelRowDetails, setModelEnabled, setProviderGroupEnabled, updateCapabilities, confirmDeleteModel, confirmDeleteProviderGroup } = modelList;

  const isProviderSearchMode = isAddingModel || !hasConfiguredModels;
  const activeSearchValue = isProviderSearchMode ? providerQuery : query;
  const activeSearchLabel = isProviderSearchMode ? labels.selectProviderLabel : labels.modelsTitle;
  const activeSearchPlaceholder = isProviderSearchMode ? labels.selectProviderLabel : labels.modelsSearchPlaceholder;
  const activeSearchLeading = isProviderSearchMode && selectedProviderRoute !== null ? (
    <AgentProviderBrandIcon
      baseUrl={providerBaseUrl || selectedProviderRoute.defaultBaseUrl}
      label={selectedProviderRoute.label}
      providerId={selectedProviderRoute.providerId}
      routeId={selectedProviderRoute.id}
    />
  ) : undefined;
  return (
    <section className="lyra-settings-ai-stack lyra-settings-ai-models-page">
      <div className="lyra-settings-ai-models-panel">
        <div className="lyra-settings-ai-page-header">
          <AppSearchField
            ariaLabel={activeSearchLabel}
            className="lyra-settings-ai-model-search"
            leading={activeSearchLeading}
            placeholder={activeSearchPlaceholder}
            value={activeSearchValue}
            onValueChange={isProviderSearchMode ? searchProviders : setQuery}
          />
          <AppButton
            variant={isAddingModel ? "outline" : "default"}
            size="md"
            disabled={isSaving || providerRoutes.length === 0}
            onClick={onToggleProviderSetup}
          >
            {isAddingModel ? labels.cancel : labels.modelsAddModel}
          </AppButton>
        </div>

        {errorMessage === null ? null : (
          <AppStatusMessage className="lyra-settings-ai-error lyra-app-status-message-boxed" tone="error" role="alert">
            {errorMessage}
          </AppStatusMessage>
        )}

        {isProviderSearchMode && (providerRouteMatches.length > 0 || selectedProviderRoute !== null) ? (
          <div className="lyra-settings-ai-model-flow lyra-settings-ai-add-model">
            <div className="lyra-settings-ai-provider-search-step">
              {selectedProviderRoute !== null || providerRouteMatches.length === 0 ? null : (
                <div className="lyra-software-store-item-list lyra-settings-ai-provider-search-results">
                  {providerRouteMatches.map((route) => (
                    <AppObjectRow
                      key={route.id}
                      className={[
                        "lyra-settings-ai-provider-tab",
                        selectedProviderRouteId === route.id ? "lyra-settings-ai-provider-tab-active" : "",
                      ].filter(Boolean).join(" ")}
                      active={selectedProviderRouteId === route.id}
                      disabled={isSaving}
                      icon={(
                        <AgentProviderBrandIcon
                          label={route.label}
                          providerId={route.providerId}
                          routeId={route.id}
                        />
                      )}
                      title={route.label}
                      description={route.description}
                      onClick={() => selectProviderRoute(route.id, route.label)}
                    />
                  ))}
                </div>
              )}
            </div>

            {selectedProviderRoute === null ? null : (
              <>
                <div className="lyra-settings-ai-form lyra-settings-ai-model-provider-form">
                  {selectedRouteNeedsUrl ? (
                    <SettingsAiInputField
                      label={labels.urlLabel}
                      type="text"
                      placeholder={selectedProviderRoute.defaultBaseUrl ?? labels.urlPlaceholder}
                      value={providerBaseUrl}
                      onValueChange={setProviderBaseUrl}
                    />
                  ) : null}
                  {selectedProviderRoute.authKind.startsWith("subscription") ? (
                    <SubscriptionRouteLogin
                      loginBridge={subscriptionLogin}
                      routeId={selectedProviderRoute.id}
                      baseUrl={providerBaseUrl}
                      onConnected={(catalog) => syncConnectedProvider(selectedProviderRoute.id, catalog)}
                    />
                  ) : null}
                  {selectedRouteAllowsAuth ? (
                    <SettingsAiInputField
                      label={labels.keyLabel}
                      type="password"
                      autoComplete="off"
                      placeholder={labels.keyPlaceholder}
                      value={providerApiKey}
                      onValueChange={setProviderApiKey}
                    />
                  ) : null}
                  <div className="lyra-settings-ai-field lyra-settings-ai-field-action lyra-settings-ai-model-discovery-actions">
                    <span className="lyra-settings-ai-model-discovery-action-row">
                      <AppButton
                        variant="default"
                        size="md"
                        disabled={isSaving || isDiscoveringModels}
                        onClick={submitProvider}
                      >
                        <Save size={14} aria-hidden="true" />
                        {labels.saveProfile}
                      </AppButton>
                      <AppButton
                        variant="outline"
                        size="md"
                        disabled={isSaving || isDiscoveringModels}
                        onClick={discover}
                      >
                        <RefreshCw size={14} aria-hidden="true" />
                        {labels.modelsDiscoverModels}
                      </AppButton>
                      <AppButton
                        variant="outline"
                        size="md"
                        disabled={isSaving || isDiscoveringModels}
                        onClick={toggleCustomModelForm}
                      >
                        <Plus size={14} aria-hidden="true" />
                        {labels.modelsCustomModel}
                      </AppButton>
                    </span>
                  </div>
                </div>

                {discoveryReturnedEmpty ? (
                  <AppStatusMessage className="lyra-settings-ai-error lyra-app-status-message-boxed" tone="neutral">
                    {labels.modelsDiscoverEmptyDescription}
                  </AppStatusMessage>
                ) : null}

                {isAddingCustomModel ? (
                  <div className="lyra-settings-ai-custom-model-row">
                    <AppInput
                      className="lyra-settings-ai-input"
                      aria-label={labels.modelsCustomModel}
                      placeholder={labels.modelsCustomModelPlaceholder}
                      value={customModelId}
                      onChange={(event) => {
                        setCustomModelId(event.target.value);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          submitCustomModel();
                        }
                      }}
                    />
                    <AppButton
                      variant="outline"
                      size="md"
                      disabled={!canSubmitCustomModel}
                      onClick={submitCustomModel}
                    >
                      {labels.modelsAddCustomModel}
                    </AppButton>
                  </div>
                ) : null}

                {discoveredModelEntries.length === 0 ? null : (
                  <div className="lyra-settings-ai-discovered-models">
                    {shouldShowDisableAllDiscoveredModels ? (
                      <div className="lyra-settings-ai-discovered-models-toolbar">
                        <AppButton
                          variant="ghost"
                          size="sm"
                          className="lyra-settings-ai-view-all-models"
                          disabled={isSaving}
                          onClick={toggleAllDiscoveredModels}
                        >
                          {allDiscoveredModelsDisabled ? labels.modelsEnableAll : labels.modelsDisableAll}
                        </AppButton>
                      </div>
                    ) : null}
                    <div className="lyra-software-store-item-list lyra-settings-ai-model-list-surface lyra-settings-ai-model-list-rows">
                      {discoveredModelEntries.map(({ id, enabled }) => {
                        const signedIn = findModelForRoute(selectedProviderRoute.id);
                        return (
                        <AppObjectRow
                          key={id}
                          as="div"
                          role="listitem"
                          active={false}
                          className="lyra-settings-ai-model-option lyra-settings-ai-model-option-static"
                          icon={(
                            <AgentProviderBrandIcon
                              baseUrl={providerBaseUrl || selectedProviderRoute.defaultBaseUrl}
                              imageUrl={signedIn?.accountAvatarUrl}
                              label={signedIn?.accountEmail ?? selectedProviderRoute.label}
                              modelId={id}
                              providerId={selectedProviderRoute.providerId}
                              routeId={selectedProviderRoute.id}
                            />
                          )}
                          title={id}
                          description={signedIn?.accountEmail ?? selectedProviderRoute.label}
                          actions={(
                            <AppSwitch
                              checked={enabled}
                              disabled={isSaving}
                              aria-label={id}
                              onCheckedChange={(checked) => {
                                toggleDiscoveredModel(id, checked);
                              }}
                            />
                          )}
                        />
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ) : null}

        {!isAddingModel && drilledProviderGroup === null ? (
          <div className="lyra-settings-ai-model-flow lyra-settings-ai-models-surface">
            <div className="lyra-software-store-item-list lyra-settings-ai-model-list-surface lyra-settings-ai-model-list-rows">
              {hasConfiguredModels ? filteredProviderGroups.map((group) => {
                const allEnabled = group.entries.length > 0 && group.entries.every((entry) => entry.enabled);
                const someEnabled = group.entries.some((entry) => entry.enabled);
                const firstEntry = group.entries[0] ?? null;
                const baseUrl = firstEntry === null ? null : modelProviderBaseUrl(firstEntry);

                return (
                  <AppObjectRow
                    key={group.key}
                    as="div"
                    role="listitem"
                    active={false}
                    className="lyra-settings-ai-model-option lyra-settings-ai-provider-group-row"
                    icon={(
                      <AgentProviderBrandIcon
                        baseUrl={baseUrl}
                        imageUrl={firstEntry?.accountAvatarUrl}
                        label={firstEntry?.accountName ?? firstEntry?.accountEmail ?? group.label}
                        providerId={firstEntry?.providerId}
                        routeId={firstEntry?.routeId}
                      />
                    )}
                    title={group.label}
                    description={firstEntry?.accountEmail ?? firstEntry?.accountName ?? `${group.entries.length} ${labels.modelsTitle}`}
                    onClick={() => {
                      setDrilledProviderKey(group.key);
                      setQuery("");
                      setShowAllModels(false);
                    }}
                    actions={(
                      <span className="lyra-settings-ai-model-actions">
                        <AppIconButton
                          aria-label={`${labels.modelsDeleteLabel}: ${group.label}`}
                          title={labels.modelsDeleteLabel}
                          tone="danger"
                          className="lyra-settings-ai-row-delete"
                          disabled={isSaving}
                          onClick={(event) => {
                            event.stopPropagation();
                            confirmDeleteProviderGroup(group);
                          }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </AppIconButton>
                        <AppSwitch
                          checked={allEnabled}
                          aria-label={group.label}
                          onCheckedChange={(checked) => {
                            setProviderGroupEnabled(group, checked);
                          }}
                        />
                      </span>
                    )}
                  />
                );
              })
              : null}
            </div>
          </div>
        ) : null}

        {hasConfiguredModels && !isAddingModel && drilledProviderGroup !== null && drilledModel === null ? (
          <div className="lyra-settings-ai-model-flow lyra-settings-ai-models-surface lyra-settings-ai-provider-drill-in">
            <AppSubPageBack
              label={labels.modelsTitle}
              onClick={() => {
                setDrilledProviderKey(null);
                setDrilledModelId(null);
                setQuery("");
                setShowAllModels(false);
              }}
            />
            <div className="lyra-software-store-item-list lyra-settings-ai-model-list-surface lyra-settings-ai-model-list-rows">
              {visibleDrilledModels.map((entry) => {
                const { active, disabled, managedCatalog, baseUrl } = modelRowDetails(entry);
                const description = [
                  entry.accountEmail ?? entry.accountName ?? entry.providerLabel ?? entry.providerKey ?? entry.provider ?? labels.noDefaultProvider,
                  entry.detail ?? "",
                  ...([
                    ["operation.imageGeneration", "Image generation"],
                    ["operation.speechGeneration", "Speech generation"],
                    ["operation.transcription", "Transcription"],
                    ["operation.videoGeneration", "Video generation"],
                  ] as const).filter(([key]) => entry.capabilities?.effective?.[key] === true)
                    .map(([, label]) => label),
                ].filter((value) => value.length > 0).join(" · ");

                return (
                  <AppObjectRow
                    key={entry.id}
                    as="div"
                    role="listitem"
                    active={false}
                    aria-disabled={disabled ? "true" : undefined}
                    className={[
                      "lyra-settings-ai-model-option",
                      active ? "lyra-settings-ai-model-option-current" : "",
                    ].filter(Boolean).join(" ")}
                    icon={(
                      <AgentProviderBrandIcon
                        baseUrl={baseUrl}
                        imageUrl={entry.accountAvatarUrl}
                        label={entry.accountName ?? entry.accountEmail ?? entry.providerLabel ?? entry.label}
                        modelId={entry.model}
                        provider={entry.provider}
                        providerId={entry.providerId}
                        routeId={entry.routeId}
                      />
                    )}
                    title={entry.label}
                    description={description}
                    meta={active
                      ? labels.modelsCurrentLabel
                      : entry.capabilities?.runtimeConflict == null
                        ? undefined
                        : "Capability conflict"}
                    onClick={() => {
                      setDrilledModelId(entry.id);
                      setQuery("");
                    }}
                    actions={(
                      <span className="lyra-settings-ai-model-actions">
                        {managedCatalog ? null : (
                        <AppIconButton
                          aria-label={`${labels.modelsDeleteLabel}: ${entry.label}`}
                          title={labels.modelsDeleteLabel}
                          tone="danger"
                          className="lyra-settings-ai-row-delete"
                          disabled={disabled}
                          onClick={(event) => {
                            event.stopPropagation();
                            confirmDeleteModel(entry);
                          }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </AppIconButton>
                        )}
                        <AppSwitch
                          checked={entry.enabled}
                          disabled={disabled}
                          aria-label={entry.label}
                          onCheckedChange={(checked) => {
                            setModelEnabled(entry, checked);
                          }}
                        />
                      </span>
                    )}
                  />
                );
              })}
              {canShowAllDrilledModels ? (
                <AppButton
                  variant="ghost"
                  size="sm"
                  className="lyra-settings-ai-view-all-models"
                  onClick={() => {
                    setShowAllModels(true);
                  }}
                >
                  {labels.modelsViewAll}
                </AppButton>
              ) : null}
            </div>
          </div>
        ) : null}

        {hasConfiguredModels && !isAddingModel && drilledProviderGroup !== null && drilledModel !== null ? (
          <SettingsAiModelCapabilitiesView
            entry={drilledModel}
            labels={labels}
            onUpdate={(values) => updateCapabilities(drilledModel, values)}
            onBack={() => {
              setDrilledModelId(null);
              setQuery("");
            }}
          />
        ) : null}
      </div>
    </section>
  );
};
