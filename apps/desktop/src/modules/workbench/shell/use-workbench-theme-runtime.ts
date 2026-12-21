import { useEffect, useMemo, useState } from "react";
import type { WorkbenchUiRuntime } from "../ui-platform/types";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { syncCssVarsToDocumentRoot, syncDocumentThemeTone, syncWindowThemeSource } from "./service";

export const resolveWorkbenchWindowAppearance = (desktopApi: LyraDesktopApi | null, materialEnabled: boolean) => {
  const windowMaterialMode = desktopApi?.appMeta.windowMaterialMode ?? "opaque";
  return {
    windowMaterialMode,
    materialThemeEnabled: windowMaterialMode === "native" && materialEnabled,
    isMac: desktopApi?.appMeta.platform === "darwin"
  };
};

export const useWorkbenchThemeSync = (
  desktopApi: LyraDesktopApi | null,
  theme: Parameters<typeof syncWindowThemeSource>[1],
  resolvedThemeId: Parameters<typeof syncDocumentThemeTone>[0],
  rootVars: Parameters<typeof syncCssVarsToDocumentRoot>[0],
  materialEnabled: boolean,
  windowMaterialMode: ReturnType<typeof resolveWorkbenchWindowAppearance>["windowMaterialMode"]
) => {
  useEffect(() => {
    syncCssVarsToDocumentRoot(rootVars);
    syncWindowThemeSource(desktopApi, theme);
    syncDocumentThemeTone(resolvedThemeId);
    document.documentElement.dataset.lyraWindowMaterial = windowMaterialMode;
    document.documentElement.dataset.lyraMaterialEnabled = materialEnabled ? "true" : "false";
  }, [desktopApi, theme, resolvedThemeId, rootVars, materialEnabled, windowMaterialMode]);
};

import {
  observeSystemPrefersDark,
  normalizeUiFontSizePx,
  readSystemPrefersDark,
  resolveMaterialThemeVars,
  resolveThemeVars,
  resolveWorkbenchThemeId,
  type WorkbenchThemeId,
  type WorkbenchThemeVars
} from "../theme";

export const useWorkbenchRootThemeVars = (
  themeVars: WorkbenchThemeVars,
  uiVars: WorkbenchUiRuntime["vars"],
  materialEnabled: boolean,
  resolvedThemeId: ReturnType<typeof resolveWorkbenchThemeId>,
  fontSize: number
) => useMemo(() => {
  const merged: WorkbenchThemeVars = { ...themeVars };
  for (const [name, value] of Object.entries(uiVars)) {
    if (value !== undefined) merged[name as keyof WorkbenchThemeVars] = value;
  }
  return {
    ...resolveMaterialThemeVars(merged, materialEnabled, resolvedThemeId.endsWith("-dark") ? "dark" : "light"),
    "--lyra-ui-font-size": `${normalizeUiFontSizePx(fontSize)}px`
  };
}, [themeVars, uiVars, materialEnabled, resolvedThemeId, fontSize]);

type WorkbenchThemeRuntime = {
  readonly systemPrefersDark: boolean;
  readonly themeVars: ReturnType<typeof resolveThemeVars>;
  readonly resolvedThemeId: ReturnType<typeof resolveWorkbenchThemeId>;
};

export const useWorkbenchThemeRuntime = (
  theme: WorkbenchThemeId,
): WorkbenchThemeRuntime => {
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    readSystemPrefersDark()
  );
  const themeVars = useMemo(
    () => resolveThemeVars(theme, systemPrefersDark),
    [theme, systemPrefersDark]
  );
  const resolvedThemeId = useMemo(
    () => resolveWorkbenchThemeId(theme, systemPrefersDark),
    [theme, systemPrefersDark]
  );

  useEffect(() => {
    const unsubscribe = observeSystemPrefersDark((prefersDark) => {
      setSystemPrefersDark(prefersDark);
    });
    return () => {
      unsubscribe();
    };
  }, []);

  return {
    systemPrefersDark,
    themeVars,
    resolvedThemeId,
  };
};
