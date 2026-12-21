import { useMemo } from "react";
import type { AgentProviderRouteEntry } from "../../../shared/desktop-bridge";
import { rankProviderRoutes, selectSupportedProviderRoutes } from "./provider-route-search";
import { describeProviderRouteFields, resolveProviderSelection } from "./provider-save";
import type { SettingsAiModel } from "./types";
import { useProviderDiscovery } from "./use-provider-discovery";
import { useProviderForm } from "./use-provider-form";

export const useProviderSetup = (model: SettingsAiModel, onSaved: () => void) => {
  const { providerQuery, updateProviderSearch, selectedProviderRouteId, routeAdjustment, selectProviderRoute, discoveredModelEntries, shouldShowDisableAllDiscoveredModels, allDiscoveredModelsDisabled, toggleDiscoveredModel, toggleAllDiscoveredModels, addCustomModel, syncConnectedProvider, saveDiscoveredProvider, isDiscoveringModels, discoveryReturnedEmpty, discoverProviderModels, resetProviderDiscovery } = useProviderDiscovery(model);
  const providerRoutes = useMemo<readonly AgentProviderRouteEntry[]>(() => {
    const sourceRoutes = model.agentProviderCatalog?.routes ?? [
      ...model.quickSetupRoutes,
      ...model.localRoutes,
    ];
    return selectSupportedProviderRoutes(sourceRoutes);
  }, [
    model.agentProviderCatalog?.routes,
    model.localRoutes,
    model.quickSetupRoutes,
  ]);
  const { route: selectedProviderRoute, profile: selectedProviderProfile, profileId: selectedProviderProfileId, configUrl } =
    resolveProviderSelection(providerRoutes, model, selectedProviderRouteId, routeAdjustment);
  const hasSelectedProviderRoute = selectedProviderRoute !== null;
  const selectedProviderRouteDefaultBaseUrl = selectedProviderRoute?.defaultBaseUrl ?? null;
  const { providerBaseUrl, setProviderBaseUrl, providerApiKey, setProviderApiKey, isAddingCustomModel, toggleCustomModelForm, customModelId, setCustomModelId, resetCustomModelForm, submitCustomModel: submitCustomModelForm, canSubmitCustomModel } = useProviderForm(
    selectedProviderRouteId, hasSelectedProviderRoute, routeAdjustment, selectedProviderProfile?.baseUrl, configUrl, selectedProviderRouteDefaultBaseUrl
  );
  const { selectedRouteNeedsUrl, selectedRouteAllowsAuth } = describeProviderRouteFields(selectedProviderRoute);
  const providerRouteMatches = useMemo(() => rankProviderRoutes(providerRoutes, providerQuery), [providerQuery, providerRoutes]);
  const searchProviders = (nextValue: string): void => {
      updateProviderSearch(nextValue, selectedProviderRoute !== null);
      if (selectedProviderRoute !== null) resetCustomModelForm();
  };
  const providerDraft = {
      route: selectedProviderRoute,
      profileId: selectedProviderProfileId,
      baseUrl: providerBaseUrl,
      adjustedBaseUrl: routeAdjustment?.baseUrl,
      apiKey: providerApiKey
  };
  const submitProvider = (): void => {
    saveDiscoveredProvider(providerDraft, () => {
      onSaved();
      resetCustomModelForm();
    });
  };
  const submitCustomModel = (): void => {
    submitCustomModelForm((id) => addCustomModel(id, providerDraft));
  };
  const resetProviderSetup = (leavingSetup: boolean) => {
    resetCustomModelForm();
    resetProviderDiscovery(leavingSetup);
  };
  return { selectedProviderRouteId, providerQuery, providerRoutes, selectedProviderRoute, providerBaseUrl, setProviderBaseUrl, providerApiKey, setProviderApiKey, selectedRouteNeedsUrl, selectedRouteAllowsAuth, providerRouteMatches, searchProviders, selectProviderRoute, submitProvider, submitCustomModel, isAddingCustomModel, toggleCustomModelForm, customModelId, setCustomModelId, canSubmitCustomModel, discoveredModelEntries, shouldShowDisableAllDiscoveredModels, allDiscoveredModelsDisabled, toggleDiscoveredModel, toggleAllDiscoveredModels, syncConnectedProvider, isDiscoveringModels, discoveryReturnedEmpty, resetProviderSetup, discover: () => discoverProviderModels(providerDraft), subscriptionLogin: model.subscriptionLogin ?? null };
};
