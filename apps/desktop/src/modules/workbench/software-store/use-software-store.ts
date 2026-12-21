import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import type {
  ComponentUpdateChannel,
  ComponentUpdateProgress,
  ComponentSummary,
  UiuxListPacksResponse
} from "../../../shared/desktop-bridge";
import {
  loadInstalledWorkspaceAppModule,
  readWorkspaceAppActiveModule
} from "../workspace-apps";
import type { WorkbenchUiPackId } from "../ui-platform";
import {
  createItemKey,
  createUiuxItems,
  findBuiltinApp,
  matchesQuery,
  toUserError,
  type BuiltinSoftwareItem,
  type ComponentSoftwareItem,
  type SoftwareStoreItem,
  type UiuxSoftwareItem
} from "./catalog-model";
import {
  softwareStoreDetailKey,
  subscribeSoftwareStoreDetailRequests
} from "./service";
import type {
  SoftwareStoreSurfaceProps
} from "./types";
import { useAppUpdate } from "./use-app-update";
import { createComponentVersionOperations, SOFTWARE_STORE_OPERATION_CANCELLED } from "./component-version-operations";

type SoftwareStoreSectionId = "builtin" | "component" | "uiux";

export const useSoftwareStore = ({
  desktopApi,
  labels,
  softwareCapabilities,
  activeUiPackId,
  onUiPackIdChange,
  onOpenBuiltinApp,
  onHeadingChange,
  onOpenSettingsRoute,
  onExecuteModuleCommand
}: SoftwareStoreSurfaceProps) => {
  const [packs, setPacks] = useState<UiuxListPacksResponse | null>(null);
  const [components, setComponents] = useState<readonly ComponentSummary[]>([]);
  const [query, setQuery] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [pendingOperation, setPendingOperation] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<SoftwareStoreSectionId>("builtin");
  const [updateChannel, setUpdateChannel] = useState<ComponentUpdateChannel>("preview");
  const [updateProgress, setUpdateProgress] = useState<ComponentUpdateProgress | null>(null);
  const [componentUpdateRunning, setComponentUpdateRunning] = useState(false);
  const appUpdate = useAppUpdate(desktopApi);
  const updateCancellationRequested = useRef(false);
  const [, setModuleRegistryRevision] = useState(0);

  const refreshPacks = useCallback(async (): Promise<void> => {
    if (desktopApi?.uiux === undefined) {
      setPacks(null);
      setError(labels.unavailable);
      return;
    }
    setError(null);
    try {
      const response = await desktopApi.uiux.listPacks();
      setPacks(response);
    } catch (loadError: unknown) {
      console.warn("[lyra-software-store] failed to refresh UIUX packs", loadError);
      setPacks(null);
      setError(toUserError(loadError));
    }
  }, [desktopApi, labels.unavailable]);

  const refreshComponents = useCallback(async (): Promise<void> => {
    if (desktopApi?.components === undefined) {
      setComponents([]);
      return;
    }
    try {
      setComponents(await desktopApi.components.list());
    } catch (loadError: unknown) {
      console.warn("[lyra-software-store] failed to refresh components", loadError);
      setComponents([]);
      setError(toUserError(loadError));
    }
  }, [desktopApi]);

  const refreshAll = useCallback(async (): Promise<void> => {
    await Promise.all([
      refreshPacks(),
      refreshComponents(),
      softwareCapabilities.refresh()
    ]);
  }, [refreshComponents, refreshPacks, softwareCapabilities]);

  useEffect(() => {
    let cancelled = false;
    if (desktopApi?.uiux === undefined) {
      setPacks(null);
      setError(labels.unavailable);
      return undefined;
    }
    void desktopApi.uiux.listPacks()
      .then((response) => {
        if (cancelled) {
          return;
        }
        setPacks(response);
        setError(null);
      })
      .catch((loadError: unknown) => {
        if (cancelled) {
          return;
        }
        console.warn("[lyra-software-store] failed to list UIUX packs", loadError);
        setPacks(null);
        setError(toUserError(loadError));
      });
    return () => {
      cancelled = true;
    };
  }, [desktopApi, labels.unavailable]);

  useEffect(() => {
    let cancelled = false;
    if (desktopApi?.components === undefined) {
      setComponents([]);
      return undefined;
    }
    void desktopApi.components.list()
      .then((result) => {
        if (!cancelled) {
          setComponents(result);
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          console.warn("[lyra-software-store] failed to list components", loadError);
          setComponents([]);
          setError(toUserError(loadError));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [desktopApi]);

  useEffect(() => {
    if (desktopApi?.components === undefined) {
      return undefined;
    }
    return desktopApi.components.onUpdateProgress((progress) => {
      setUpdateProgress(progress);
    });
  }, [desktopApi]);

  const items = useMemo<readonly SoftwareStoreItem[]>(() => {
    const builtinItems = softwareCapabilities.software.map((software): BuiltinSoftwareItem => ({
      kind: "software",
      key: createItemKey("software", software.id),
      software
    }));
    return [
      ...builtinItems,
      ...components.map((component): ComponentSoftwareItem => ({
        kind: "component",
        key: createItemKey("component", component.componentId),
        component
      })),
      ...createUiuxItems(packs, activeUiPackId, labels)
    ];
  }, [activeUiPackId, components, labels, packs, softwareCapabilities.software]);

  const normalizedQuery = query.trim().toLowerCase();
  const filteredItems = useMemo(
    () =>
      items.filter((item) => matchesQuery(item, normalizedQuery)),
    [items, normalizedQuery]
  );

  useEffect(() => {
    if (selectedKey === null || items.some((item) => item.key === selectedKey)) {
      return;
    }
    if (selectedKey.startsWith("uiux:") && packs === null) {
      return;
    }
    setSelectedKey(null);
  }, [items, packs, selectedKey]);

  useEffect(
    () => subscribeSoftwareStoreDetailRequests((request) => {
      setQuery("");
      setSelectedKey(softwareStoreDetailKey(request));
      // Jump straight to the owning section so a detail request (repair flow,
      // store navigation) never lands on a hidden list.
      if (request.kind === "component") {
        setActiveSection("component");
      } else if (request.kind === "uiux") {
        setActiveSection("uiux");
      } else if (request.kind === "software") {
        setActiveSection("builtin");
      }
    }),
    []
  );

  const selectedItem = useMemo(
    () => items.find((item) => item.key === selectedKey) ?? null,
    [items, selectedKey]
  );

  useEffect(() => {
    onHeadingChange?.(selectedItem === null ? null
      : selectedItem.kind === "component" ? labels.componentsTab
      : selectedItem.kind === "uiux" ? labels.uiuxTab
      : labels.title);
  }, [labels.componentsTab, labels.title, labels.uiuxTab, onHeadingChange, selectedItem]);

  const runOperation = async (
    operationLabel: string,
    operation: () => Promise<string | void | typeof SOFTWARE_STORE_OPERATION_CANCELLED>
  ): Promise<void> => {
    setPendingOperation(operationLabel);
    setMessage(null);
    setError(null);
    try {
      const operationMessage = await operation();
      if (operationMessage === SOFTWARE_STORE_OPERATION_CANCELLED) {
        return;
      }
      await refreshAll();
      setModuleRegistryRevision((revision) => revision + 1);
      setMessage(operationMessage ?? labels.operationSucceeded);
    } catch (operationError: unknown) {
      console.warn("[lyra-software-store] operation failed", operationError);
      setError(`${labels.operationFailed}: ${toUserError(operationError)}`);
    } finally {
      setPendingOperation(null);
    }
  };

  const installLocal = (): void => {
    void runOperation(labels.installLocal, async () => {
      if (desktopApi?.uiux === undefined || desktopApi.files === undefined) {
        throw new Error(labels.unavailable);
      }
      const directories = await desktopApi.files.selectDirectories();
      const sourcePath = directories[0]?.path;
      if (sourcePath === undefined) {
        return;
      }
      await desktopApi.uiux.installFromLocal({ sourcePath });
    });
  };

  const stageComponentUpdates = (): void => {
    if (componentUpdateRunning) {
      return;
    }
    void (async () => {
      setPendingOperation(labels.checkAndStageUpdates);
      setComponentUpdateRunning(true);
      setUpdateProgress(null);
      setMessage(null);
      setError(null);
      updateCancellationRequested.current = false;
      try {
        if (desktopApi?.components === undefined) {
          throw new Error(labels.unavailable);
        }
        const report = await desktopApi.components.stageUpdate({ channel: updateChannel });
        if (updateCancellationRequested.current) {
          setMessage(labels.updateCancelled);
          return;
        }
        await refreshAll();
        setMessage(
          `${labels.updateReady} ${report.releaseVersion} · ${report.stagedComponents.length}`
        );
      } catch (updateError: unknown) {
        if (updateCancellationRequested.current) {
          setMessage(labels.updateCancelled);
        } else {
          console.warn("[lyra-software-store] component update failed", updateError);
          setError(`${labels.operationFailed}: ${toUserError(updateError)}`);
        }
      } finally {
        setPendingOperation(null);
        setComponentUpdateRunning(false);
      }
    })();
  };

  const cancelComponentUpdate = (): void => {
    if (!componentUpdateRunning || desktopApi?.components === undefined) {
      return;
    }
    updateCancellationRequested.current = true;
    void desktopApi.components.cancelUpdate().catch((cancelError: unknown) => {
      setError(`${labels.operationFailed}: ${toUserError(cancelError)}`);
    });
  };

  const installFromInput = (): void => {
    const input = query.trim();
    if (input.length === 0) {
      return;
    }
    // Detect git URL
    if (/^(https?:\/\/|git@|ssh:\/\/|git:\/\/)/iu.test(input) || /\.git(?:$|[?#/])/iu.test(input)) {
      try {
        const url = new URL(input.startsWith("github.com/") ? `https://${input}` : input);
        const ref = url.searchParams.get("ref") ?? null;
        const subdir = url.searchParams.get("subdir") ?? url.searchParams.get("path") ?? null;
        void runOperation(labels.installGit, async () => {
          if (desktopApi?.uiux === undefined) {
            throw new Error(labels.unavailable);
          }
          await desktopApi.uiux.installFromGit({
            url: input,
            ...(ref === null ? {} : { ref }),
            ...(subdir === null ? {} : { subdir })
          });
          setQuery("");
        });
        return;
      } catch {
        // not a valid URL, try as git shorthand
      }
      void runOperation(labels.installGit, async () => {
        if (desktopApi?.uiux === undefined) {
          throw new Error(labels.unavailable);
        }
        await desktopApi.uiux.installFromGit({ url: input });
        setQuery("");
      });
      return;
    }
    // Detect npm package: npm:name or @scope/name
    if (input.startsWith("npm:") || /^@[\w.-]+\/[\w.-]+$/u.test(input)) {
      const packageName = input.startsWith("npm:") ? input.slice(4) : input;
      void runOperation(labels.installNpm, async () => {
        if (desktopApi?.uiux === undefined) {
          throw new Error(labels.unavailable);
        }
        await desktopApi.uiux.installFromNpm({ packageName });
        setQuery("");
      });
      return;
    }
    // Treat as local path only if it looks like a path
    if (/^(\/|\.\.?\/|~\/)/u.test(input)) {
      void runOperation(labels.installLocal, async () => {
        if (desktopApi?.uiux === undefined) {
          throw new Error(labels.unavailable);
        }
        await desktopApi.uiux.installFromLocal({ sourcePath: input });
        setQuery("");
      });
    }
  };

  const setTrustState = (
    item: UiuxSoftwareItem,
    trustState: "trusted" | "revoked"
  ): void => {
    if (trustState === "trusted" && !globalThis.confirm(labels.trustConfirmation)) {
      return;
    }
    void runOperation(trustState === "trusted" ? labels.trust : labels.revokeTrust, async () => {
      if (desktopApi?.uiux === undefined) {
        throw new Error(labels.unavailable);
      }
      await desktopApi.uiux.setTrustState({
        packId: item.id,
        trustState,
        ...(trustState === "trusted" ? { acknowledgeTrustedDesktopCode: true } : {})
      });
    });
  };

  const activateUiuxPack = (item: UiuxSoftwareItem): void => {
    void runOperation(labels.activate, async () => {
      if (desktopApi?.uiux === undefined) {
        throw new Error(labels.unavailable);
      }
      const response = await desktopApi.uiux.requestActivation({ packId: item.id });
      onUiPackIdChange(response.packId as WorkbenchUiPackId);
      if (response.reloadRequired) {
        return labels.reloadRequired;
      }
    });
  };

  const { activateComponent, rollbackComponent } = createComponentVersionOperations({
    desktopApi, labels, runOperation, confirm: (message) => globalThis.confirm(message)
  });

  const repairComponent = (item: ComponentSoftwareItem): void => {
    void runOperation(labels.repairModule, async () => {
      if (desktopApi?.components === undefined) {
        throw new Error(labels.unavailable);
      }
      const activeVersion = item.component.active;
      if (item.component.kind !== "app" || activeVersion === undefined) {
        throw new Error(labels.moduleMissing);
      }
      await loadInstalledWorkspaceAppModule({
        components: desktopApi.components,
        componentId: item.component.componentId,
        version: activeVersion
      });
      const loaded = readWorkspaceAppActiveModule(item.component.componentId);
      if (
        loaded?.version !== activeVersion
        || loaded.moduleState !== "loaded"
        || !loaded.surfaceCapable
      ) {
        throw new Error(labels.moduleVersionMismatch);
      }
      return labels.repairCompleted;
    });
  };

  const runModuleCommand = (commandId: string): void => {
    void runOperation(labels.runCommand, async () => {
      if (onExecuteModuleCommand === undefined) {
        throw new Error(labels.unavailable);
      }
      await onExecuteModuleCommand(commandId);
      return labels.commandCompleted;
    });
  };

  const openModuleSettings = (route: string): void => {
    setMessage(null);
    setError(null);
    try {
      onOpenSettingsRoute(route);
    } catch (routeError: unknown) {
      setError(`${labels.operationFailed}: ${toUserError(routeError)}`);
    }
  };

  const canInstall = desktopApi?.uiux !== undefined;
  const isBusy = pendingOperation !== null;
  const software = selectedItem?.kind === "software" ? selectedItem.software : null;
  const app = software === null ? undefined : findBuiltinApp(labels, software);
  const open = software?.source === "builtin" && app?.openable === true
    ? () => onOpenBuiltinApp(app.id)
    : undefined;
  const builtinAction = {
    open,
    title: app?.openDisabledReason ?? labels.openBuiltin,
    label: open === undefined ? labels.openUnavailable : labels.openBuiltin
  };
  const component = selectedItem?.kind === "component" ? selectedItem.component : undefined;
  const rendererSnapshot = component?.kind === "app" ? readWorkspaceAppActiveModule(component.componentId) : undefined;
  const activeSnapshot = rendererSnapshot?.version === component?.active ? rendererSnapshot : undefined;
  const independentlyLoaded = activeSnapshot?.moduleState === "loaded" && activeSnapshot.surfaceCapable;
  const moduleDetail = {
    statusLabel: component?.pending === undefined
      ? labels.activeBadge : `${labels.pendingBadge}: ${component.pending}`,
    showRepair: component?.kind === "app",
    showRollback: component?.kind !== "core",
    restartToApply: component?.kind === "core",
    rendererStatus: rendererSnapshot !== undefined && activeSnapshot === undefined
      ? labels.moduleVersionMismatch
      : activeSnapshot?.moduleState === "compatibility-fallback"
        ? labels.moduleFallback
        : independentlyLoaded ? labels.moduleLoaded : labels.moduleMissing,
    canRepair: !isBusy && component?.kind === "app" && component.active !== undefined && !independentlyLoaded,
    canRollback: !isBusy && component?.previous !== undefined,
    canActivate: !isBusy && component?.pending !== undefined
  };
  const componentActions = selectedItem?.kind === "component" ? {
    onActivate: () => activateComponent(selectedItem),
    onRollback: () => rollbackComponent(selectedItem),
    onRepair: () => repairComponent(selectedItem)
  } : null;
  const uiuxActions = selectedItem?.kind === "uiux" ? {
    statusLabel: selectedItem.pending ? labels.pendingBadge
      : selectedItem.active ? labels.activeBadge
      : selectedItem.installed?.trustState ?? labels.builtinBadge,
    canChangeTrust: !isBusy,
    canActivate: !isBusy && !selectedItem.active && !selectedItem.pending
      && (selectedItem.installed === undefined || selectedItem.installed.trustState === "trusted"),
    onTrust: selectedItem.installed !== undefined && selectedItem.installed.trustState !== "trusted"
      ? () => setTrustState(selectedItem, "trusted") : undefined,
    onRevoke: selectedItem.installed?.trustState === "trusted"
      ? () => setTrustState(selectedItem, "revoked") : undefined,
    onActivate: () => activateUiuxPack(selectedItem)
  } : null;
  const builtinItems = useMemo(
    () => filteredItems.filter((item) => item.kind === "software"),
    [filteredItems]
  );
  const uiuxItems = useMemo(
    () => filteredItems.filter((item) => item.kind === "uiux"),
    [filteredItems]
  );
  const componentItems = useMemo(
    () => filteredItems.filter((item) => item.kind === "component"),
    [filteredItems]
  );

  // The address-bar switcher owns the visible section; land on the first
  // section that actually has content so a component-only install never opens
  // to an empty builtin list.
  useEffect(() => {
    setActiveSection((current) => {
      if (current === "component") return current;
      if (current === "uiux" && uiuxItems.length > 0) return current;
      if (current === "builtin" && builtinItems.length > 0) return current;
      if (componentItems.length > 0) return "component";
      if (uiuxItems.length > 0) return "uiux";
      return current;
    });
  }, [builtinItems.length, componentItems.length, uiuxItems.length]);

  const catalogSections = useMemo(() => ([
    { id: "builtin", title: labels.builtinTab, items: builtinItems },
    { id: "component", title: labels.componentsTab, items: componentItems },
    { id: "uiux", title: labels.uiuxTab, items: uiuxItems }
  ] as const).filter((section) => section.id === "component" || section.items.length > 0),
  [labels.builtinTab, labels.componentsTab, labels.uiuxTab, builtinItems, componentItems, uiuxItems]);
  const activeCatalogSection = catalogSections.find((section) => section.id === activeSection);

  const componentUpdatePanel = {
    canStage: desktopApi?.components !== undefined && !componentUpdateRunning,
    channel: updateChannel,
    progressText: updateProgress === null ? null
      : `${labels.updateProgressLabel}: ${updateProgress.phase} · ${updateProgress.completedComponents}/${updateProgress.totalComponents}`,
    onChannelChange: setUpdateChannel,
    onStage: stageComponentUpdates,
    onCancel: componentUpdateRunning ? cancelComponentUpdate : undefined
  };
  const { status } = appUpdate;
  const state = status?.state ?? "unsupported";
  const busy = appUpdate.busy || state === "checking" || state === "downloading";
  const appUpdatePanel = {
    canCheck: desktopApi?.appUpdate !== undefined && status?.state !== "unsupported" && !busy,
    checkLabel: state === "error" ? labels.appUpdateRetry : labels.appUpdateCheck,
    downloadDisabled: busy,
    currentVersion: status?.currentVersion ?? "-",
    failed: state === "error",
    description: state === "checking" ? labels.appUpdateChecking
      : state === "downloading" ? `${labels.appUpdateDownloading}${status?.progress === undefined ? "" : ` ${status.progress}%`}`
      : state === "ready" ? labels.appUpdateReady
      : state === "error" ? `${labels.appUpdateFailed}${status?.error === undefined ? "" : `: ${status.error}`}`
      : state === "unsupported" ? labels.appUpdateUnavailable
      : state === "available" ? `${labels.appUpdateAvailableVersion}: ${status?.availableVersion ?? "-"}`
      : labels.appUpdateLatest,
    onCheck: appUpdate.check,
    onDownload: state === "available" ? appUpdate.download : undefined,
    onInstall: state === "ready" ? appUpdate.install : undefined
  };
  const onRefresh = useCallback(() => void refreshAll(), [refreshAll]);
  return {
    canInstallLocal: canInstall && !isBusy, isBusy, catalogSections, activeCatalogSection, activeSection, setActiveSection,
    itemCount: items.length, onRefresh, selectedItem, installLocal, installFromInput, query, setQuery,
    componentUpdatePanel, appUpdatePanel, catalogEmpty: filteredItems.length === 0,
    onSelectItem: setSelectedKey, onCloseDetail: () => setSelectedKey(null),
    builtinAction, componentActions, moduleDetail, activeSnapshot, runModuleCommand, openModuleSettings, uiuxActions,
    operationStatusText: isBusy ? labels.activating : null, message, error
  };
};
