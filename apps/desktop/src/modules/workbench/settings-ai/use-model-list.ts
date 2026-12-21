import { useMemo, useState } from "react";
import type { AgentProviderRouteEntry } from "../../../shared/desktop-bridge";
import type { GlobalDialogModel } from "../global-dialog";
import type { SettingsAiLabels, SettingsAiRenderedModelEntry } from "./model-capabilities-view";
import type { SettingsAiModel } from "./types";
import { createModelActions, createModelDeleteConfirmations, createModelRowDetails, filterModelEntries, filterProviderGroups, groupModelsByProvider } from "./model-actions";

const MODEL_PREVIEW_LIMIT = 9;

export const useModelList = (model: SettingsAiModel, providerRoutes: readonly AgentProviderRouteEntry[], labels: SettingsAiLabels, openDialog: GlobalDialogModel["openDialog"]) => {
  const [query, setQuery] = useState("");
  const [showAllModels, setShowAllModels] = useState(false);
  const [drilledProviderKey, setDrilledProviderKey] = useState<string | null>(null);
  const [drilledModelId, setDrilledModelId] = useState<string | null>(null);
  const renderedModels = useMemo<readonly SettingsAiRenderedModelEntry[]>(() =>
    (model.agentModelCatalog?.models ?? [])
      .filter((entry) => entry.available),
  [model.agentModelCatalog?.models]);
  const hasConfiguredModels = renderedModels.length > 0;

  const providerGroups = useMemo(() => groupModelsByProvider(renderedModels), [renderedModels]);

  const filteredModels = useMemo(() => filterModelEntries(renderedModels, query, true), [query, renderedModels]);
  const visibleModels = showAllModels
    ? filteredModels
    : filteredModels.slice(0, MODEL_PREVIEW_LIMIT);
  const canShowAllModels = !showAllModels && filteredModels.length > MODEL_PREVIEW_LIMIT;

  const filteredProviderGroups = useMemo(
    () => filterProviderGroups(providerGroups, query),
    [providerGroups, query]
  );

  // 子页面态：当前钻入的服务商分组
  const drilledProviderGroup = useMemo(
    () => providerGroups.find((group) => group.key === drilledProviderKey) ?? null,
    [drilledProviderKey, providerGroups],
  );
  const drilledModelEntries = useMemo(
    () => filterModelEntries(drilledProviderGroup?.entries ?? [], query, false),
    [drilledProviderGroup, query]
  );
  const drilledModel = useMemo(
    () => drilledProviderGroup?.entries.find((entry) => entry.id === drilledModelId) ?? null,
    [drilledModelId, drilledProviderGroup],
  );
  const visibleDrilledModels = showAllModels
    ? drilledModelEntries
    : drilledModelEntries.slice(0, MODEL_PREVIEW_LIMIT);
  const canShowAllDrilledModels =
    !showAllModels && drilledModelEntries.length > MODEL_PREVIEW_LIMIT;

  const actions = createModelActions(model);
  const { providerBaseUrl: modelProviderBaseUrl, modelRowDetails } = createModelRowDetails(model, providerRoutes);
  const { setModelEnabled, setProviderGroupEnabled, updateCapabilities } = actions;
  const { confirmDeleteModel, confirmDeleteProviderGroup } = createModelDeleteConfirmations(actions, labels, openDialog);

  return { findModelForRoute: (routeId: string) => renderedModels.find((entry) => entry.routeId === routeId), query, setQuery, setShowAllModels, setDrilledProviderKey, setDrilledModelId, hasConfiguredModels, visibleModels, canShowAllModels, filteredProviderGroups, drilledProviderGroup, drilledModel, visibleDrilledModels, canShowAllDrilledModels, modelProviderBaseUrl, modelRowDetails, setModelEnabled, setProviderGroupEnabled, updateCapabilities, confirmDeleteModel, confirmDeleteProviderGroup };
};
