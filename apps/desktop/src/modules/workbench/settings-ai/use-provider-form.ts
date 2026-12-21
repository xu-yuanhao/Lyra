import { useCallback, useEffect, useState } from "react";
import type { AgentProviderRouteAdjustment } from "../../../shared/agent";
import { resolveProviderDraftBaseUrl } from "./provider-save";
import { canAddCustomModel } from "./use-provider-discovery";

export const useProviderForm = (
  selectedProviderRouteId: string,
  hasSelectedProviderRoute: boolean,
  routeAdjustment: AgentProviderRouteAdjustment | null,
  profileUrl: string | null | undefined,
  configUrl: string | null | undefined,
  selectedProviderRouteDefaultBaseUrl: string | null
) => {
  const [providerBaseUrl, setProviderBaseUrl] = useState("");
  const [providerApiKey, setProviderApiKey] = useState("");
  const [isAddingCustomModel, setIsAddingCustomModel] = useState(false);
  const [customModelId, setCustomModelId] = useState("");
  const resetCustomModelForm = useCallback(() => {
    setIsAddingCustomModel(false);
    setCustomModelId("");
  }, []);
  useEffect(() => {
    if (selectedProviderRouteId.length > 0) resetCustomModelForm();
  }, [resetCustomModelForm, selectedProviderRouteId]);
  useEffect(() => {
    if (!hasSelectedProviderRoute) {
      return;
    }
    // Discovery already saved this profile. Keep its identity and discovered
    // models when the verified route differs from the initial selection.
    setProviderBaseUrl(resolveProviderDraftBaseUrl(
      routeAdjustment,
      profileUrl,
      configUrl,
      selectedProviderRouteDefaultBaseUrl
    ));
    setProviderApiKey("");
  }, [
    hasSelectedProviderRoute,
    configUrl,
    profileUrl,
    selectedProviderRouteDefaultBaseUrl,
    routeAdjustment,
  ]);

  const toggleCustomModelForm = () => {
    setIsAddingCustomModel((value) => !value);
    setCustomModelId("");
  };

  const submitCustomModel = (add: (id: string) => boolean): void => {
    if (add(customModelId)) resetCustomModelForm();
  };

  return { providerBaseUrl, setProviderBaseUrl, providerApiKey, setProviderApiKey, isAddingCustomModel, toggleCustomModelForm, customModelId, setCustomModelId, resetCustomModelForm, submitCustomModel, canSubmitCustomModel: canAddCustomModel(customModelId) };
};
