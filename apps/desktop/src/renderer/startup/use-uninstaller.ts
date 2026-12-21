import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LyraDesktopApi, ProductUninstallProgress } from "../../shared/desktop-bridge";
import { dismissLyraBootstrapScreen } from "./bootstrap-screen";
import {
  useStartupTheme
} from "./use-startup-theme";
import { formatPercent, INSTALLER_COMPLETE_KEY } from "./installer-copy";
import {
  statusPoolForUninstall,
  UNINSTALL_COMPLETE_STATUS,
  UNINSTALL_ROTATE_MS,
  uninstallProgressFraction
} from "./uninstaller-copy";

type UninstallerGateProps = {
  readonly desktopApi?: LyraDesktopApi | null;
};

export const useUninstaller = ({ desktopApi = null }: UninstallerGateProps = {}) => {
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removeUserData, setRemoveUserData] = useState(false);
  const [progress, setProgress] = useState<ProductUninstallProgress | null>(null);
  const [statusIndex, setStatusIndex] = useState(0);
  const startingRef = useRef(false);

  useStartupTheme("lyra-system", desktopApi);

  useLayoutEffect(() => {
    dismissLyraBootstrapScreen();
  }, []);

  useLayoutEffect(() => {
    const windowMaterialMode = desktopApi?.appMeta.windowMaterialMode ?? "opaque";
    document.documentElement.dataset.lyraWindowMaterial = windowMaterialMode;
    document.documentElement.dataset.lyraMaterialEnabled =
      windowMaterialMode === "native" ? "true" : "false";
  }, [desktopApi]);

  useEffect(() => {
    if (desktopApi?.productUninstall === undefined) {
      return;
    }
    return desktopApi.productUninstall.onProgress(setProgress);
  }, [desktopApi]);

  const statusPool = useMemo(
    () => statusPoolForUninstall(progress, running, failed, finished),
    [failed, finished, progress, running]
  );

  useEffect(() => {
    setStatusIndex(0);
  }, [statusPool]);

  useEffect(() => {
    if (statusPool.length < 2) {
      return;
    }
    const timer = window.setInterval(() => {
      setStatusIndex((current) => (current + 1) % statusPool.length);
    }, UNINSTALL_ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [statusPool]);

  const statusText = statusPool[statusIndex] ?? statusPool[0] ?? UNINSTALL_COMPLETE_STATUS;
  const installPath = desktopApi?.appMeta.componentInstallRoot ?? "";
  const fraction = uninstallProgressFraction(progress);
  const percentText = running || finished ? formatPercent(finished ? 1 : fraction) : "";
  const busy = running;

  const startUninstall = useCallback(async (): Promise<void> => {
    if (startingRef.current || desktopApi?.productUninstall === undefined) {
      return;
    }
    startingRef.current = true;
    setRunning(true);
    setFailed(false);
    setFinished(false);
    setError(null);
    setProgress(null);
    try {
      await desktopApi.productUninstall.run({ removeUserData });
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(INSTALLER_COMPLETE_KEY);
      }
      setFinished(true);
      setProgress((current) => current ?? {
        phase: "complete",
        completed: 1,
        total: 1
      });
    } catch (uninstallError: unknown) {
      setFailed(true);
      setError(uninstallError instanceof Error ? uninstallError.message : String(uninstallError));
    } finally {
      setRunning(false);
      startingRef.current = false;
    }
  }, [desktopApi, removeUserData]);

  const revealInstallPath = (): void => {
    if (installPath.length === 0) {
      return;
    }
    void desktopApi?.revealInFolder(installPath);
  };

  return { running, finished, failed, error, removeUserData, setRemoveUserData, statusText, installPath, percentText, busy, startUninstall, revealInstallPath, fraction, progress, close: () => { void desktopApi?.windowControls.close(); } };
};
