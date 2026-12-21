import { useCallback, useState } from "react";
import type { BrowserSettingsCategoryFocusRequest } from "../browser-tabs/settings-surface";

export const useWorkbenchSettingsNavigation = (openSettingsTab: () => unknown) => {
  const [settingsFocusRequest, setSettingsFocusRequest] =
    useState<BrowserSettingsCategoryFocusRequest | null>(null);
  const openSettingsSectionFromCapability = useCallback((categoryId: BrowserSettingsCategoryFocusRequest["categoryId"]): void => {
    setSettingsFocusRequest((current) => ({
      categoryId,
      requestId: (current?.requestId ?? 0) + 1
    }));
    openSettingsTab();
  }, [openSettingsTab]);
  const onOpenAgentModelSettings = useCallback(() => openSettingsSectionFromCapability("models"), [openSettingsSectionFromCapability]);
  return { settingsFocusRequest, openSettingsSectionFromCapability, onOpenAgentModelSettings };
};
