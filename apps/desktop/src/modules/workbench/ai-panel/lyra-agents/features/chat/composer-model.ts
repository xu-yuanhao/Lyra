import type { ModelOption } from "../../core/types";

export type ComposerModelGroup<TOption> = {
  readonly label: string;
  readonly options: readonly TOption[];
};

/**
 * Composer trigger shows just the model name ("beam-free" / "deepseek-v4-pro");
 * the provider prefix stays in the menu rows, the group header and the provider
 * icon, where it already carries the context.
 * Model ids may be bare ("beam-free") or provider-qualified, and the full
 * label may prefix either form. Strip against provider aliases first, then
 * against the first segment of a provider-qualified model id — e.g. an
 * "opencode"-route provider whose ids read "opencode-zen-free/beam-free".
 */
export const composerModelTriggerLabel = (model: ModelOption): string => {
  const separator = model.model.indexOf("/");
  const aliases = [model.provider, model.providerId, model.providerKey];
  if (separator > 0) {
    aliases.push(model.model.slice(0, separator));
  }
  for (const alias of aliases) {
    const providerName = alias?.trim();
    if (
      providerName !== undefined
      && providerName.length > 0
      && model.label.length > providerName.length + 1
      && model.label.slice(0, providerName.length).toLowerCase() === providerName.toLowerCase()
      && model.label[providerName.length] === "/"
    ) {
      return model.label.slice(providerName.length + 1);
    }
  }
  const bareModel = model.model.trim();
  if (
    bareModel.length > 0
    && bareModel !== model.label
    && model.label.endsWith(`/${bareModel}`)
  ) {
    return bareModel;
  }
  return model.label;
};

// ponytail: O(n) grouping via Map — models are <50 so even O(n²) would be fine
export const groupComposerModelsByProvider = <TOption>(
  models: readonly ModelOption[],
  options: readonly TOption[]
): readonly ComposerModelGroup<TOption>[] => {
  const map = new Map<string, { readonly label: string; readonly options: TOption[] }>();
  models.forEach((model, index) => {
    const key = model.providerKey ?? model.providerId ?? model.provider ?? model.id;
    const option = options[index];
    if (option === undefined) return;
    const existing = map.get(key);
    if (existing !== undefined) {
      existing.options.push(option);
    } else {
      map.set(key, { label: model.provider ?? model.providerId ?? key, options: [option] });
    }
  });
  return [...map.values()];
};
