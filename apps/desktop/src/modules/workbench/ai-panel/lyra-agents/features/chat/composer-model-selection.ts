import type { ComposerModelControls } from "../../core/types";

export const resolveComposerModelSelection = (controls: ComposerModelControls | null | undefined) => {
  const configuredModels = (controls?.models ?? []).filter((model) => model.available && model.enabled);
  const selectedModel = configuredModels.find((model) => model.selected)
    ?? configuredModels.find((model) => model.model === controls?.currentModel
      && (model.providerKey ?? model.providerId ?? model.provider) === controls?.currentProvider)
    ?? null;

  return {
    configuredModels,
    selectedModel,
    onOptionSubmenuSelect: (modelId: string, submenuId: string, value: string) => {
      if (controls == null) return;
      void (async () => {
        if (modelId !== (selectedModel?.id ?? "")) await controls.switchModel(modelId);
        if (submenuId === "reasoning") await controls.updateReasoningEffort(value);
      })();
    }
  };
};
