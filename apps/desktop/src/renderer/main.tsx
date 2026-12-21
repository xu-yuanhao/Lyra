import * as React from "react";
import { lazy, Suspense, useLayoutEffect } from "react";
import * as ReactDomClient from "react-dom/client";
import { createRoot } from "react-dom/client";
import * as ReactJsxRuntime from "react/jsx-runtime";

import { installFirstPartyUiRuntime } from "@lyra/workbench-ui-runtime/host";

import {
  createFirstPartyCodeEditorService,
  synchronizeInstalledWorkspaceAppModules
} from "@workbench/workspace-apps";
import { WorkbenchI18nProvider, t } from "@workbench/i18n";
import { ProviderIconResolverProvider } from "@workbench/use-provider-site-icon";
import type { LyraDesktopApi } from "../shared/desktop-bridge";
import { AppErrorBoundary, AppStatusProvider } from "@renderer/ui/components";
import { InstallerGate } from "./startup/InstallerGate";
import { UninstallerGate } from "./startup/UninstallerGate";
import { StartupGate } from "./startup/StartupGate";
import {
  dismissLyraBootstrapScreen,
  revealLyraBootstrapScreen
} from "./startup/bootstrap-screen";
import { useRendererStartup } from "./use-renderer-startup";
import { isIgnoredWorkbenchWindowError } from "./window-error-filter";

import "@fontsource/geist-sans/latin.css";
import "@fontsource/geist-mono/latin.css";
import "@fontsource-variable/noto-sans-sc/wght.css";
import "@fontsource/zen-dots/latin.css";
import "./styles/index.scss";

const workbenchShellPromise = import("@workbench/shell");
const WorkbenchShell = lazy(async () => {
  const module = await workbenchShellPromise;
  return { default: module.WorkbenchShell };
});

const WorkbenchShellReady = ({
  desktopApi,
  onSignedOut
}: {
  readonly desktopApi: LyraDesktopApi | null;
  readonly onSignedOut: () => void;
}) => {
  useLayoutEffect(() => {
    dismissLyraBootstrapScreen();
  }, []);
  return <WorkbenchShell desktopApi={desktopApi} onSignedOut={onSignedOut} />;
};

const rootElement = document.getElementById("app");
if (rootElement === null) {
  throw new Error("renderer root #app is missing");
}

const desktopApi: LyraDesktopApi | null = window.lyraDesktop ?? null;
const resolveProviderIcon = desktopApi?.agent?.resolveProviderIcon === undefined
  ? null
  : (request: Parameters<NonNullable<LyraDesktopApi["agent"]>["resolveProviderIcon"]>[0]) =>
      desktopApi.agent!.resolveProviderIcon(request);

installFirstPartyUiRuntime({
  react: React,
  reactDomClient: ReactDomClient,
  jsxRuntime: ReactJsxRuntime,
  services: {
    codeEditor: createFirstPartyCodeEditorService()
  }
});

const workspaceAppModulesReady = desktopApi === null
  ? Promise.resolve([])
  : synchronizeInstalledWorkspaceAppModules({
      components: desktopApi.components
    });

const RendererRoot = () => {
  const { phase, handleStartupReady, handleSignedOut, handleInstallComplete } = useRendererStartup(
    workspaceAppModulesReady,
    desktopApi
  );
  useLayoutEffect(() => {
    if (phase === "boot" || phase === "startup" || phase === "uninstall") {
      revealLyraBootstrapScreen();
    }
  }, [phase]);
  return (
    <WorkbenchI18nProvider>
      <ProviderIconResolverProvider value={resolveProviderIcon}>
        <AppStatusProvider
          captureWindowErrors
          defaultErrorTitle={() => t("appStatus.operationFailed")}
          unexpectedErrorTitle={() => t("appStatus.unexpectedErrorTitle")}
          shouldIgnoreWindowError={isIgnoredWorkbenchWindowError}
        >
          <AppErrorBoundary
            className="lyra-app-root-error"
            title={t("appStatus.unexpectedErrorTitle")}
            description={t("appStatus.unexpectedErrorDescription")}
            onError={dismissLyraBootstrapScreen}
          >
            {phase === "ready"
              ? (
                <Suspense fallback={null}>
                  <WorkbenchShellReady desktopApi={desktopApi} onSignedOut={handleSignedOut} />
                </Suspense>
              )
              : phase === "uninstall"
                ? <UninstallerGate desktopApi={desktopApi} />
                : phase === "install"
                  ? <InstallerGate desktopApi={desktopApi} onComplete={handleInstallComplete} />
                  : phase === "startup"
                    ? <StartupGate desktopApi={desktopApi} onReady={handleStartupReady} />
                    : null}
          </AppErrorBoundary>
        </AppStatusProvider>
      </ProviderIconResolverProvider>
    </WorkbenchI18nProvider>
  );
};

createRoot(rootElement).render(<RendererRoot />);
