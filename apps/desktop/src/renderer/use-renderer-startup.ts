import { useLayoutEffect, useState } from "react";
import type { synchronizeInstalledWorkspaceAppModules } from "@workbench/workspace-apps";
import type { LyraDesktopApi } from "../shared/desktop-bridge";
import {
  hasCompletedInstaller,
  hasInstalledRelease,
  readInstallerForceFromSearch,
  shouldRunInstaller
} from "./startup/installer-copy";
import { readUninstallerForceFromSearch } from "./startup/uninstaller-copy";
import { clearLocalStartupComplete } from "./startup/startup-preferences";

type RendererPhase = "boot" | "uninstall" | "install" | "startup" | "ready";

export const useRendererStartup = (
  workspaceAppModulesReady: ReturnType<typeof synchronizeInstalledWorkspaceAppModules>,
  desktopApi: LyraDesktopApi | null
) => {
  const [phase, setPhase] = useState<RendererPhase>("boot");
  const handleStartupReady = (): void => {
    void workspaceAppModulesReady
      .then((issues) => {
        for (const issue of issues) {
          console.error(
            `[lyra-workspace-apps] ${issue.componentId} could not be restored: ${issue.message}`
          );
        }
      })
      .catch((error: unknown) => {
        console.error("[lyra-workspace-apps] component registry synchronization failed", error);
      })
      .finally(() => setPhase("ready"));
  };
  const handleSignedOut = (): void => {
    clearLocalStartupComplete();
    setPhase("startup");
  };
  useLayoutEffect(() => {
    if (desktopApi === null) {
      setPhase("startup");
      return;
    }
    let cancelled = false;
    const openUninstaller = (): void => {
      if (!cancelled) {
        setPhase("uninstall");
      }
    };
    const unsubscribeOpen = desktopApi.productUninstall.onOpenRequested(openUninstaller);
    void (async () => {
      const forceUninstaller = desktopApi.appMeta.forceUninstaller === true
        || readUninstallerForceFromSearch(window.location.search);
      if (forceUninstaller) {
        openUninstaller();
        return;
      }
      const force = desktopApi.appMeta.forceInstaller === true
        || readInstallerForceFromSearch(window.location.search);
      let installed = false;
      try {
        installed = hasInstalledRelease(await desktopApi.components.list());
      } catch {
        installed = false;
      }
      if (cancelled) {
        return;
      }
      setPhase(shouldRunInstaller({
        isPackaged: desktopApi.appMeta.isPackaged,
        force,
        hasCompletedMarker: hasCompletedInstaller(),
        hasInstalledRelease: installed
      })
        ? "install"
        : "startup");
    })();
    return () => {
      cancelled = true;
      unsubscribeOpen();
    };
  }, [desktopApi]);
  const handleInstallComplete = () => setPhase("startup");
  return { phase, handleStartupReady, handleSignedOut, handleInstallComplete };
};
