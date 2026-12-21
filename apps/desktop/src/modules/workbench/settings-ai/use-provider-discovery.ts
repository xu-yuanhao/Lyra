import { useCallback, useEffect, useState } from "react";
import type { AgentModelCatalogSnapshot, AgentModelEntry, AgentProviderRouteAdjustment } from "../../../shared/agent";
import { uniqueModelIds } from "./model-capabilities-view";
import { asAgentConfig } from "./model-actions";
import { saveConfiguredProvider, saveProviderAndRefreshModels, saveProviderWithDiscovery, buildProviderSaveRequest, type ProviderDraft } from "./provider-save";
import type { SettingsAiModel } from "./types";

const modelMatchesSelectedProvider = (
  entry: AgentModelEntry,
  profileName: string
): boolean => {
  const providerKeys = [
    entry.providerKey,
    entry.provider,
    entry.providerId,
  ].map((value) => value?.trim()).filter((value): value is string => Boolean(value));
  return providerKeys.some((value) => value === profileName);
};

const modelEntryIdentity = (entry: AgentModelEntry): string =>
  [
    entry.providerKey,
    entry.provider,
    entry.providerId,
    entry.routeId,
    entry.model,
  ].map((value) => value?.trim() ?? "").join("\u0000");

const modelIdsFromEntries = (entries: readonly AgentModelEntry[]): string[] =>
  uniqueModelIds([
    ...entries
      .map((entry) => entry.model.trim())
      .filter((id) => id.length > 0),
  ]);

const discoveredModelIdsFromCatalog = (
  entries: readonly AgentModelEntry[],
  profileName: string,
  previousEntries: readonly AgentModelEntry[]
): string[] => {
  const matchedEntries = entries.filter((entry) =>
    modelMatchesSelectedProvider(entry, profileName)
  );
  if (matchedEntries.length > 0) {
    return modelIdsFromEntries(matchedEntries);
  }

  const previousKeys = new Set(previousEntries.map(modelEntryIdentity));
  return modelIdsFromEntries(
    entries.filter((entry) => !previousKeys.has(modelEntryIdentity(entry)))
  );
};

const normalizeCustomModelId = (value: string): string => value.trim();

export const canAddCustomModel = (value: string): boolean => normalizeCustomModelId(value).length > 0;

export const useProviderDiscovery = (
  model: SettingsAiModel
) => {
  const [providerQuery, setProviderQuery] = useState("");
  const [selectedProviderRouteId, setSelectedProviderRouteId] = useState("");
  const [routeAdjustment, setRouteAdjustment] = useState<AgentProviderRouteAdjustment | null>(null);
  const clearProviderSelection = () => {
    setSelectedProviderRouteId("");
    setRouteAdjustment(null);
  };
  const selectProviderRoute = (id: string, label: string) => {
    setSelectedProviderRouteId(id);
    setRouteAdjustment(null);
    setProviderQuery(label);
  };
  const [discoveredModelIds, setDiscoveredModelIds] = useState<readonly string[]>([]);
  const [disabledDiscoveredModelIds, setDisabledDiscoveredModelIds] = useState<ReadonlySet<string>>(
    () => new Set<string>()
  );
  const [isDiscoveringModels, setIsDiscoveringModels] = useState(false);
  const [discoveryReturnedEmpty, setDiscoveryReturnedEmpty] = useState(false);
  const buildRequest = (draft: ProviderDraft, models?: Parameters<typeof buildProviderSaveRequest>[0]["models"]) =>
    buildProviderSaveRequest({
      ...draft,
      catalog: model.agentModelCatalog,
      defaultModel: draft.profileId.length === 0 ? undefined : asAgentConfig(model.agentConfig?.config).providers?.[draft.profileId]?.defaultModel,
      models
    });
  const discoverProviderModels = (draft: ProviderDraft): void => {
    const saveRequest = buildRequest(draft);
    if (saveRequest === null) {
      return;
    }
    const previousModelEntries = [...(model.agentModelCatalog?.models ?? [])];
    setIsDiscoveringModels(true);
    setDiscoveryReturnedEmpty(false);
    void (async () => {
      try {
        const catalog = await saveProviderWithDiscovery(model, saveRequest);
        if (catalog == null) {
          return;
        }
        if (catalog?.routeAdjustment) {
          setRouteAdjustment(catalog.routeAdjustment);
          setProviderQuery(catalog.routeAdjustment.toLabel);
        }
        const discoveredIds = discoveredModelIdsFromCatalog(
          catalog?.models ?? [],
          saveRequest.profileName,
          previousModelEntries
        );
        setDiscoveredModelIds(discoveredIds);
        setDisabledDiscoveredModelIds(new Set());
        setDiscoveryReturnedEmpty(discoveredIds.length === 0);
      } finally {
        setIsDiscoveringModels(false);
      }
    })();
  };
  const syncConnectedProvider = (routeId: string, catalog?: AgentModelCatalogSnapshot | null): void => {
    const previousModelEntries = [...(model.agentModelCatalog?.models ?? [])];
    const applyCatalog = (next: NonNullable<typeof catalog>) => {
      model.adoptAgentModelCatalog?.(next);
      const ids = discoveredModelIdsFromCatalog(
        next.models,
        routeId,
        previousModelEntries,
      );
      setDiscoveredModelIds(ids);
      setDisabledDiscoveredModelIds(new Set());
      setDiscoveryReturnedEmpty(ids.length === 0);
    };
    if (catalog != null) {
      applyCatalog(catalog);
      return;
    }
    void model.refreshAgentModels?.(routeId, { listOnly: true })
      .then((next) => {
        if (next != null) applyCatalog(next);
      });
  };
  const addCustomModel = (customModelId: string, draft: ProviderDraft): boolean => {
    const id = normalizeCustomModelId(customModelId);
    if (id.length === 0) {
      return false;
    }
    const mergedEntries = uniqueModelIds([...discoveredModelIds, id]).map((modelId) => ({
      id: modelId,
      enabled: !disabledDiscoveredModelIds.has(modelId),
    }));
    setDiscoveredModelIds((current) => uniqueModelIds([...current, id]));
    setDisabledDiscoveredModelIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
    setDiscoveryReturnedEmpty(false);
    // ponytail: 立即持久化自定义模型到后端 profile，避免取消后丢失。
    // Discover 已写入 profile.models，这里用合并后的 entries 覆盖保存。
    // 若未 Discover（profile.models 为空），同样写入单条自定义模型。
    const saveRequest = buildRequest(draft, mergedEntries);
    if (saveRequest !== null) {
      if (model.saveAgentProviderProfile !== undefined) {
        void saveProviderAndRefreshModels(model, saveRequest);
      }
    }
    return true;
  };
  const clearDiscoveredModels = useCallback(() => {
    setDiscoveredModelIds([]);
    setDisabledDiscoveredModelIds(new Set());
  }, []);
  const clearDiscovery = useCallback(() => {
    clearDiscoveredModels();
    setIsDiscoveringModels(false);
    setDiscoveryReturnedEmpty(false);
  }, [clearDiscoveredModels]);
  useEffect(() => {
    // Reset on explicit route selection, not on catalog refresh after discovery.
    if (selectedProviderRouteId.length > 0) clearDiscovery();
  }, [clearDiscovery, selectedProviderRouteId]);

  const resetProviderDiscovery = (leavingSetup: boolean): void => {
    clearProviderSelection();
    setProviderQuery("");
    clearDiscovery();
    // Discovery already persists models; refresh the catalog rather than rolling them back.
    if (leavingSetup && discoveredModelIds.length > 0) {
      void model.refreshAgentModelCatalog?.();
    }
  };
  const discoveredModelEntries = 
    discoveredModelIds.map((id) => ({
      id,
      enabled: !disabledDiscoveredModelIds.has(id),
    }));
  const shouldShowDisableAllDiscoveredModels = discoveredModelIds.length > 3;
  const allDiscoveredModelsDisabled =
    discoveredModelIds.length > 0
    && discoveredModelIds.every((id) => disabledDiscoveredModelIds.has(id));

  const toggleDiscoveredModel = (id: string, enabled: boolean): void => {
    setDisabledDiscoveredModelIds((current) => {
      const next = new Set(current);
      if (enabled) {
        next.delete(id);
        return next;
      }
      next.add(id);
      return next;
    });
  };
  const toggleAllDiscoveredModels = (): void => {
    setDisabledDiscoveredModelIds(
      allDiscoveredModelsDisabled
        ? new Set()
        : new Set(discoveredModelIds)
    );
  };
  const saveDiscoveredProvider = (
    draft: ProviderDraft,
    onSaved: () => void
  ): void => {
    const request = buildRequest(draft, discoveredModelEntries);
    void saveConfiguredProvider(model, request, draft.route, () => {
      clearProviderSelection();
      setProviderQuery("");
      onSaved();
      clearDiscoveredModels();
    });
  };
  const updateProviderSearch = (query: string, hasSelection: boolean) => {
    setProviderQuery(query);
    if (hasSelection) {
      clearProviderSelection();
      clearDiscovery();
    }
  };
  return { providerQuery, updateProviderSearch, selectedProviderRouteId, routeAdjustment, selectProviderRoute, discoveredModelEntries, shouldShowDisableAllDiscoveredModels, allDiscoveredModelsDisabled, toggleDiscoveredModel, toggleAllDiscoveredModels, addCustomModel, syncConnectedProvider, saveDiscoveredProvider, isDiscoveringModels, discoveryReturnedEmpty, discoverProviderModels, resetProviderDiscovery };
};
