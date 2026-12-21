import type { AgentProviderRouteEntry } from "../../../shared/desktop-bridge";
import type { AgentProviderRouteAdjustment } from "../../../shared/agent";
import type { SettingsAiModel } from "./types";
import { asAgentConfig } from "./model-actions";

type Request = Parameters<NonNullable<SettingsAiModel["saveAgentProviderProfile"]>>[0];

export const resolveProviderDraftBaseUrl = (
  adjustment: AgentProviderRouteAdjustment | null,
  profileUrl: string | null | undefined,
  configUrl: string | null | undefined,
  routeUrl: string | null
): string => adjustment?.baseUrl ?? profileUrl ?? configUrl ?? routeUrl ?? "";

export const resolveProviderSelection = (
  routes: readonly AgentProviderRouteEntry[],
  model: Pick<SettingsAiModel, "profiles" | "agentConfig">,
  routeId: string,
  adjustment: AgentProviderRouteAdjustment | null
) => {
  const route = routes.find((entry) => entry.id === (adjustment?.toRouteId ?? routeId)) ?? null;
  const profile = route === null ? null : model.profiles.find((entry) =>
    adjustment ? entry.id === adjustment.profileId : entry.routeId === route.id
  ) ?? null;
  const profileId = adjustment?.profileId ?? profile?.id ?? route?.id ?? "";
  const configUrl = profileId.length === 0
    ? undefined
    : asAgentConfig(model.agentConfig?.config).providers?.[profileId]?.baseUrl;
  return { route, profile, profileId, configUrl };
};

export const buildProviderSaveRequest = ({
  route, profileId, baseUrl, adjustedBaseUrl, apiKey, defaultModel, catalog, models
}: {
  route: AgentProviderRouteEntry | null;
  profileId: string;
  baseUrl: string;
  adjustedBaseUrl: string | undefined;
  apiKey: string;
  defaultModel: string | null | undefined;
  catalog: SettingsAiModel["agentModelCatalog"];
  models: Request["models"];
}): Request | null => {
  if (route === null) return null;
  const { selectedRouteNeedsUrl } = describeProviderRouteFields(route);
  const secret = apiKey.trim();
  return {
    profileName: profileId || route.id,
    routeId: route.id,
    baseUrl: selectedRouteNeedsUrl ? baseUrl.trim() : adjustedBaseUrl ?? route.defaultBaseUrl ?? baseUrl.trim(),
    ...(secret ? { apiKey: secret } : {}),
    defaultModel: models?.find((entry) => entry.enabled)?.id ?? models?.[0]?.id ?? defaultModel ?? null,
    auth: secret ? "bearer" : "none",
    authHeader: null,
    setDefault: (catalog?.models.length ?? 0) === 0,
    ...(models?.length ? { models } : {})
  };
};

export type ProviderDraft = Omit<Parameters<typeof buildProviderSaveRequest>[0], "models" | "catalog" | "defaultModel">;

export const saveProviderAndRefreshModels = async (model: SettingsAiModel, request: Request) => {
  await model.saveAgentProviderProfile?.(request);
  return model.refreshAgentModels?.(request.profileName, { listOnly: true }) ?? null;
};

export const saveProviderWithDiscovery = (model: SettingsAiModel, request: Request) =>
  model.saveAndDiscoverAgentProviderProfile === undefined
    ? saveProviderAndRefreshModels(model, request)
    : model.saveAndDiscoverAgentProviderProfile(request);

export const saveConfiguredProvider = async (
  model: SettingsAiModel,
  request: Request | null,
  route: { readonly modelDiscoverySupported?: boolean | undefined } | null,
  onSaved: () => void
): Promise<void> => {
  if (request === null || route === null) return;
  if (route.modelDiscoverySupported === true && !request.models?.length && model.saveAndDiscoverAgentProviderProfile !== undefined) {
    if (await model.saveAndDiscoverAgentProviderProfile(request) == null) return;
  } else {
    await saveProviderAndRefreshModels(model, request);
  }
  onSaved();
};

export const describeProviderRouteFields = (selectedProviderRoute: AgentProviderRouteEntry | null) => {
  const selectedRouteNeedsUrl = selectedProviderRoute === null
    ? false
    : selectedProviderRoute.defaultBaseUrl === null
      || selectedProviderRoute.catalogSection === "custom"
      || selectedProviderRoute.localBackend !== null
      || (selectedProviderRoute.defaultBaseUrl?.includes("YOUR_") ?? false)
      || (selectedProviderRoute.defaultBaseUrl?.includes("ACCOUNT.") ?? false);
  const selectedRouteAllowsAuth = selectedProviderRoute === null
    ? false
    : !selectedProviderRoute.authKind.startsWith("none")
      && (
        !selectedProviderRoute.authKind.startsWith("subscription")
        || selectedProviderRoute.authKind.includes("or-key")
      );
  return { selectedRouteNeedsUrl, selectedRouteAllowsAuth };
};
