import type { GlobalDialogModel } from "../global-dialog";
import type { AgentProviderRouteEntry } from "../../../shared/desktop-bridge";
import type { SettingsAiLabels } from "./model-capabilities-view";
import type { SettingsAiRenderedModelEntry } from "./model-capabilities-view";
import type { SettingsAiModel } from "./types";

export type ModelCapabilityChanges = Omit<
  Parameters<NonNullable<SettingsAiModel["updateAgentModelCapabilities"]>>[0],
  "provider" | "model"
>;

export const modelProviderKeys = (entry: SettingsAiRenderedModelEntry): readonly string[] =>
  [
    entry.providerKey,
    entry.provider,
    entry.providerId,
  ].flatMap((value) => {
    const trimmed = value?.trim() ?? "";
    return trimmed.length === 0 ? [] : [trimmed];
  });

export const createModelActions = (model: SettingsAiModel) => {
  const setModelEnabled = (entry: SettingsAiRenderedModelEntry, enabled: boolean): void => {
    const provider = modelProviderKeys(entry)[0] ?? "";
    if (provider.length === 0) {
      return;
    }
    void model.setAgentModelEnabled?.({
      provider,
      model: entry.model,
      enabled,
    });
  };
  // 批量切换某服务商下所有模型的 enabled 状态
  const setProviderGroupEnabled = (group: { readonly entries: readonly SettingsAiRenderedModelEntry[] }, enabled: boolean): void => {
    for (const entry of group.entries) {
      if (entry.enabled !== enabled) {
        setModelEnabled(entry, enabled);
      }
    }
  };
  const deleteProvider = (provider: string) => model.deleteAgentModel?.({ provider, scope: "provider" });
  const deleteModel = (entry: SettingsAiRenderedModelEntry) => {
    const provider = modelProviderKeys(entry)[0];
    if (provider !== undefined) return model.deleteAgentModel?.({ provider, model: entry.model });
  };
  const updateCapabilities = (entry: SettingsAiRenderedModelEntry, values: ModelCapabilityChanges): void => {
    const provider = modelProviderKeys(entry)[0];
    if (provider === undefined) return;
    void model.updateAgentModelCapabilities?.({ provider, model: entry.model, ...values });
  };
  return { setModelEnabled, setProviderGroupEnabled, deleteProvider, deleteModel, updateCapabilities };
};

type AgentConfigShape = {
  readonly provider?: {
    readonly defaultProvider?: string | null;
    readonly defaultModel?: string | null;
  };
  readonly providers?: Record<string, {
    readonly label?: string | null;
    readonly routeId?: string | null;
    readonly protocolId?: string | null;
    readonly protocolFamily?: string | null;
    readonly baseUrl?: string | null;
    readonly authHeader?: string | null;
    readonly defaultModel?: string | null;
    readonly models?: readonly {
      readonly id?: string;
      readonly supportsImageInput?: boolean;
      readonly supportsToolCalling?: boolean;
      readonly supportsStreaming?: boolean;
      readonly enabled?: boolean;
    }[];
  }>;
};

export const asAgentConfig = (value: unknown): AgentConfigShape =>
  (value ?? {}) as AgentConfigShape;

type AgentProviderConfigShape = NonNullable<AgentConfigShape["providers"]>[string];

export const configForModelEntry = (
  entry: SettingsAiRenderedModelEntry,
  config: AgentConfigShape
): AgentProviderConfigShape | null => {
  const providers = config.providers ?? {};
  return modelProviderKeys(entry)
    .map((key) => providers[key])
    .find((provider): provider is AgentProviderConfigShape => provider !== undefined)
    ?? null;
};

export const isCurrentModelEntry = (
  entry: SettingsAiRenderedModelEntry,
  model: SettingsAiModel,
  config: AgentConfigShape
): boolean => {
  const catalog = model.agentModelCatalog ?? null;
  const currentModel =
    catalog?.currentModel
    ?? catalog?.defaultModel
    ?? config.provider?.defaultModel
    ?? "";
  if (entry.model !== currentModel) {
    return false;
  }

  const currentProvider =
    catalog?.currentProvider
    ?? catalog?.defaultProvider
    ?? model.defaultProfileId
    ?? config.provider?.defaultProvider
    ?? "";
  if (currentProvider.length === 0) {
    return true;
  }
  return modelProviderKeys(entry).includes(currentProvider);
};

export const createModelRowDetails = (model: SettingsAiModel, routes: readonly AgentProviderRouteEntry[]) => {
  const config = asAgentConfig(model.agentConfig?.config);
  const providerBaseUrl = (entry: SettingsAiRenderedModelEntry) => configForModelEntry(entry, config)?.baseUrl ?? null;
  return {
    providerBaseUrl,
    modelRowDetails: (entry: SettingsAiRenderedModelEntry) => ({
      active: isCurrentModelEntry(entry, model, config),
      disabled: model.isSaving || !entry.available,
      managedCatalog: routes.some((route) =>
        route.id === entry.routeId
        && (route.catalogSection === "subscription" || route.authKind.startsWith("subscription"))
      ),
      baseUrl: providerBaseUrl(entry),
    }),
  };
};

export const groupModelsByProvider = (renderedModels: readonly SettingsAiRenderedModelEntry[]) => {
  const groups = new Map<string, {
    readonly key: string;
    readonly label: string;
    readonly entries: SettingsAiRenderedModelEntry[];
  }>();
  for (const entry of renderedModels) {
    const key = modelProviderKeys(entry)[0] ?? entry.routeId ?? entry.id;
    const existing = groups.get(key);
    if (existing !== undefined) {
      existing.entries.push(entry);
    } else {
      groups.set(key, {
        key,
        label: entry.providerLabel ?? entry.providerKey ?? entry.provider ?? key,
        entries: [entry],
      });
    }
  }
  return [...groups.values()];
};

export const filterProviderGroups = (groups: ReturnType<typeof groupModelsByProvider>, query: string) => {
  const normalized = query.trim().toLocaleLowerCase();
  return normalized.length === 0 ? groups : groups.filter((group) =>
    group.label.toLocaleLowerCase().includes(normalized)
  );
};

export const filterModelEntries = (
  entries: readonly SettingsAiRenderedModelEntry[],
  query: string,
  includeProvider: boolean
) => {
  const normalized = query.trim().toLocaleLowerCase();
  if (normalized.length === 0) return entries;
  return entries.filter((entry) =>
    [entry.label, entry.model, entry.detail, ...(includeProvider ? [entry.providerLabel, entry.providerKey] : [])]
      .some((value) => value?.toLocaleLowerCase().includes(normalized))
  );
};

const formatSettingsAiLabel = (
  template: string,
  replacements: Record<string, string>
): string =>
  Object.entries(replacements).reduce(
    (result, [key, value]) => result.replaceAll(`{${key}}`, value),
    template
  );

export const createModelDeleteConfirmations = (
  { deleteModel, deleteProvider }: ReturnType<typeof createModelActions>,
  labels: SettingsAiLabels,
  openDialog: GlobalDialogModel["openDialog"]
) => {
  const confirmDeleteProviderGroup = (group: { readonly key: string; readonly label: string; readonly entries: readonly SettingsAiRenderedModelEntry[] }): void => {
    openDialog({
      title: labels.modelsDeleteConfirmTitle,
      description: formatSettingsAiLabel(labels.modelsDeleteProviderDescription, {
        model: group.label,
      }),
      source: {
        title: group.label,
        subtitle: `${group.entries.length} ${labels.modelsTitle}`,
        iconLabel: "AI",
        iconTone: "danger",
      },
      actions: [
        { id: "cancel", label: labels.cancel },
        {
          id: "delete",
          label: labels.modelsDeleteConfirmAction,
          tone: "danger",
          onSelect: () => {
            void deleteProvider(group.key);
          },
        },
      ],
    });
  };

  const confirmDeleteModel = (entry: SettingsAiRenderedModelEntry): void => {
    const provider = modelProviderKeys(entry)[0] ?? "";
    if (provider.length === 0) {
      return;
    }
    openDialog({
      title: labels.modelsDeleteConfirmTitle,
      description: formatSettingsAiLabel(labels.modelsDeleteConfirmDescription, {
        model: entry.label,
      }),
      source: {
        title: entry.label,
        subtitle: [
          entry.providerLabel ?? provider,
          entry.detail ?? "",
        ].filter((value) => value.length > 0).join(" · "),
        iconLabel: "AI",
        iconTone: "danger",
      },
      actions: [
        {
          id: "cancel",
          label: labels.cancel,
        },
        {
          id: "delete",
          label: labels.modelsDeleteConfirmAction,
          tone: "danger",
          onSelect: () => {
            void deleteModel(entry);
          },
        },
      ],
    });
  };
  return { confirmDeleteModel, confirmDeleteProviderGroup };
};
