import { useCallback, useState } from "react";
import type { GlobalDialogModel } from "../global-dialog";
import type { SettingsAiLabels, SettingsAiModel } from "./types";
import { useModelList } from "./use-model-list";
import { useProviderSetup } from "./use-provider-setup";

export const useSettingsAiModels = (
  model: SettingsAiModel,
  labels: SettingsAiLabels,
  openDialog: GlobalDialogModel["openDialog"]
) => {
  const [isAddingModel, setIsAddingModel] = useState(false);
  const providerSetup = useProviderSetup(model, () => setIsAddingModel(false));
  const modelList = useModelList(model, providerSetup.providerRoutes, labels, openDialog);
  const toggleProviderSetup = useCallback(() => {
    const nextValue = !isAddingModel;
    setIsAddingModel(nextValue);
    if (isAddingModel && !modelList.hasConfiguredModels) {
      modelList.setQuery("");
    }
    providerSetup.resetProviderSetup(isAddingModel);
  }, [isAddingModel, modelList.hasConfiguredModels, modelList.setQuery, providerSetup]);
  return { providerSetup, modelList, isAddingModel, toggleProviderSetup };
};
