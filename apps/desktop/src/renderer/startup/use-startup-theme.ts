import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  normalizeUiFontSizePx,
  observeSystemPrefersDark,
  readSystemPrefersDark,
  resolveThemeVars as resolveThemeVariables,
  resolveWorkbenchThemeId,
  syncCssVarsToDocumentRoot,
  syncDocumentThemeTone,
  syncWindowThemeSource,
  type WorkbenchThemeId
} from "@workbench/theme";
import type { LyraDesktopApi } from "../../shared/desktop-bridge";
import { readStoredUiFontSizePx } from "./startup-preferences";

export type StartupAudioState = {
  readonly isEnabled: boolean;
  readonly manuallyToggled: boolean;
  readonly autoplayFailed: boolean;
};

export const useStartupTheme = (
  theme: WorkbenchThemeId,
  desktopApi: LyraDesktopApi | null
): void => {
  const [prefersDark, setPrefersDark] = useState(readSystemPrefersDark);
  useEffect(() => observeSystemPrefersDark(setPrefersDark), []);
  useLayoutEffect(() => {
    const vars = resolveThemeVariables(theme, prefersDark);
    const resolvedTheme = resolveWorkbenchThemeId(theme, prefersDark);
    syncCssVarsToDocumentRoot({
      ...vars,
      "--lyra-ui-font-size": `${normalizeUiFontSizePx(readStoredUiFontSizePx())}px`
    });
    syncDocumentThemeTone(resolvedTheme);
    syncWindowThemeSource(desktopApi, theme);
  }, [desktopApi, prefersDark, theme]);
};

export const useStartupAudio = (onStateChange: (state: StartupAudioState) => void) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isEnabled, setIsEnabled] = useState(true);
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;

  const updateState = (next: StartupAudioState): void => {
    setIsEnabled(next.isEnabled);
    onStateChangeRef.current(next);
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (audio === null) {
      return;
    }
    audio.volume = 0.18;
    void audio.play().then(
      () => updateState({ isEnabled: true, manuallyToggled: false, autoplayFailed: false }),
      () => updateState({ isEnabled: false, manuallyToggled: false, autoplayFailed: true })
    );
    return () => {
      audio.pause();
      audio.currentTime = 0;
    };
  }, []);

  const toggleAudio = (): void => {
    const audio = audioRef.current;
    if (audio === null) {
      return;
    }
    if (audio.paused) {
      void audio.play().then(
        () => updateState({ isEnabled: true, manuallyToggled: true, autoplayFailed: false }),
        () => updateState({ isEnabled: false, manuallyToggled: true, autoplayFailed: true })
      );
      return;
    }
    audio.pause();
    updateState({ isEnabled: false, manuallyToggled: true, autoplayFailed: false });
  };

  return { audioRef, isEnabled, toggleAudio };
};
