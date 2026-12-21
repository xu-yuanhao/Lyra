import type { GlobalDialogModel } from "../global-dialog";
import type { SettingsAiLabels, SettingsAiModel } from "./types";
import { SettingsAiModelsContent } from "./models-content";
import { useSettingsAiModels } from "./use-settings-ai-models";

export { SettingsAiSkillsView } from "./skills-view";
export { SettingsAiMcpView } from "./mcp-view";

type SettingsAiModelsViewProps = {
  readonly labels: SettingsAiLabels;
  readonly model: SettingsAiModel;
  readonly openDialog: GlobalDialogModel["openDialog"];
};

export const SettingsAiModelsView = ({ labels, model, openDialog }: SettingsAiModelsViewProps) => {
  const { providerSetup, modelList, isAddingModel, toggleProviderSetup } = useSettingsAiModels(
    model,
    labels,
    openDialog
  );
  return <SettingsAiModelsContent
    labels={labels}
    providerSetup={providerSetup}
    modelList={modelList}
    isAddingModel={isAddingModel}
    isSaving={model.isSaving}
    errorMessage={model.errorMessage}
    onToggleProviderSetup={toggleProviderSetup}
  />;
};
