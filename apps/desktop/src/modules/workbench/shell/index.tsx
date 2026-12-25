import {
  useCallback,
  useRef,
  type CSSProperties,
  type DragEvent as ReactDragEvent
} from "react";

import { WORKBENCH_CONFIG } from "../config";
import { useContextMenuModel } from "../context-menu";
import { useWorkbenchNotificationModel } from "../notifications";
import { useWorkbenchUiRuntime } from "../ui-platform";
import { cx } from "../ui-primitives";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";

import { useBrowserSearchModel } from "../browser-search";
import {
  useBrowserPageContextMenu,
  type ComposerCitationSink
} from "./use-browser-page-context-menu";
import { usePageDragCitationBridge } from "./use-page-drag-citation-bridge";
import { useFocusTerminalTabInDock, useOpenTerminalCommand } from "./use-open-terminal-at-directory";
import { useWorkbenchBrowserTabs } from "./use-workbench-browser-tabs-options";
import { useWorkbenchHistory } from "./use-workbench-history";
import { useWorkbenchAiSessionTabs } from "../ai-panel/session-tabs";
import { useAgentPlanBoardModel } from "../agent-plan-board";
import { useAgentSubagentModel } from "../agent-subagent";
import { useWorkbenchSettingsNavigation } from "./use-workbench-settings-navigation";
import { useBrowserLayoutAnimationSync } from "./use-browser-layout-animation-sync";
import { useDownloadNotifications } from "./use-download-notifications";
import { useLspNotifications } from "./use-lsp-notifications";
import { useWorkspaceProblemScan } from "./use-workspace-problem-scan";
import { useWorkbenchActiveAppContext } from "./use-workbench-active-app-context";
import { useWorkbenchAppRestoration } from "./use-workbench-app-restoration";
import { useWorkbenchEmbeddedPages } from "./use-embedded-browser-pages";
import { useWorkbenchBrowserRuntime } from "./use-workbench-browser-runtime";
import { useWorkbenchActionApi } from "./use-workbench-action-api";
import { usePanelLayoutModel } from "./use-panel-layout";
import { useOpenTerminalLiveSession } from "./use-open-terminal-live-session";
import { useSoftwareStoreBuiltinAppOpener } from "./use-software-store-builtin-app-opener";
import { useScrollbarVisibilityGuard } from "./use-scrollbar-visibility-guard";
import { useTerminalWorkspaceActions } from "./use-terminal-workspace-actions";
import { useWorkbenchTerminalDock } from "./use-terminal-identity-projection";
import { useWorkspaceAppIdentityProjection } from "./use-workspace-app-identity-projection";
import { useWorkbenchFileAppModels } from "./use-workbench-file-app-models";
import { useWorkbenchFileActions } from "./use-workbench-file-actions";
import { useWorkbenchJsReplSetting } from "./use-workbench-js-repl-setting";
import { useWorkbenchLocalization } from "./use-workbench-labels";
import { useWorkbenchLinuxCompatNotice } from "./use-workbench-linux-compat-notice";
import { useWorkbenchCredentialStorageNotifications } from "./use-workbench-credential-storage-notifications";
import { useWorkbenchObservationBridge } from "./use-workbench-observation-bridge";
import { useWorkbenchFileAttachChooser } from "./use-workbench-file-attach-chooser";
import { useResolveWorkbenchFileChooser, useSelectNativeDirectory, useWorkbenchDirectoryChooser } from "./use-workbench-directory-chooser";
import { useWorkbenchSearchSettings } from "./use-workbench-search-settings";
import { useWorkbenchAgentAppOpeners } from "./use-workbench-agent-app-openers";
import { useAgentProtocolContractCheck } from "./use-agent-protocol-contract-check";
import { useWorkbenchSettingsSurfaceProps } from "./use-workbench-settings-surface-props";
import { useSidebarAiTabQueries, useWorkbenchSidebarAiSurfaceProps } from "./use-workbench-sidebar-ai-surface-props";
import { useSoftwareCapabilitiesRegistry } from "../software-capabilities";
import { useWorkbenchProviderFaultNotifications } from "./use-workbench-provider-fault-notifications";
import { useWorkbenchAppUpdateNotifications } from "./use-workbench-app-update-notifications";
import { useWorkbenchProductAnnouncements } from "./use-workbench-product-announcements";
import {
  useWorkbenchSystemNotificationPermissionGuard,
  useWorkbenchSystemNotificationPublisher
} from "./use-workbench-system-notifications";
import { resolveWorkbenchWindowAppearance, useWorkbenchRootThemeVars, useWorkbenchThemeRuntime, useWorkbenchThemeSync } from "./use-workbench-theme-runtime";
import { useWorkbenchWindowState } from "./use-workbench-window-state";
import {
  useFilesFavoriteOpener,
  useWorkspaceAgentCommandBus,
  useWorkspaceCoreCommandBus
} from "./workspace-command-buses";
import { useWorkbenchNotificationNavigation } from "./use-workbench-notification-navigation";
import { useWorkbenchShellPreferences } from "./workbench-shell-defaults";
import { WorkbenchShellStage } from "./workbench-shell-stage";
import { useWorkbenchGlobalDialog } from "./use-browser-modal-occlusion";
import { useThemeTransition } from "./use-theme-transition";
import { useWorkbenchChromeLabels } from "./use-workbench-chrome-labels";

const WORKBENCH_BROWSER_LAYOUT_ANIMATION_MS = 260;
const WORKBENCH_BROWSER_LAYOUT_ANIMATION_SYNC_INTERVAL_MS = 33;
const AGENT_HISTORY_BROWSER_PREVIEW_TAB_ID = "lyra-agent-history-browser-preview";

type WorkbenchShellProps = {
  readonly desktopApi?: LyraDesktopApi | null;
  readonly onSignedOut?: () => void;
};

export const WorkbenchShell = ({
  desktopApi = null,
  onSignedOut = () => undefined
}: WorkbenchShellProps) => {
  useAgentProtocolContractCheck(desktopApi);

  const preferencesModel = useWorkbenchShellPreferences();
  const { locale, t, labels } = useWorkbenchLocalization();
  const { jsReplEnabled, updateJsReplSetting } = useWorkbenchJsReplSetting(desktopApi);

  const { isMaximized, isFullScreen } = useWorkbenchWindowState(desktopApi);
  const aiSessionTabsModel = useWorkbenchAiSessionTabs(desktopApi);
  const {
    agentHistoryRefreshRequestKey, setAgentHistoryRefreshRequestKey,
    agentHistoryLocateRequest, setAgentHistoryLocateRequest,
    browserHistoryEntries, refreshBrowserHistoryEntries
  } = useWorkbenchHistory();

  const rootRef = useRef<HTMLElement | null>(null);
  const { tabsModel, activeTab, activeTabPageKind, activeBrowserTabId, activePageTabId } = useWorkbenchBrowserTabs(
    desktopApi,
    preferencesModel.preferences.splitOverflowPolicy,
    t
  );
  const { terminalModel, onOpenTerminalAtDirectory, terminalIdentityByTabId } =
    useWorkbenchTerminalDock(desktopApi, tabsModel, aiSessionTabsModel.tabs);
  const workspaceAppIdentityByTabId = useWorkspaceAppIdentityProjection({
    desktopApi,
    tabs: tabsModel.tabs
  });
  const contextMenuModel = useContextMenuModel();
  const composerCitationSinkRef = useRef<ComposerCitationSink | null>(null);
  const panelLayoutModel = usePanelLayoutModel(rootRef);
  const {
themeVars,
resolvedThemeId,
  } = useWorkbenchThemeRuntime(
    preferencesModel.preferences.theme,
  );
  const isThemeTransitioning = useThemeTransition(themeVars, rootRef);

  const { workbenchChromeLabels, historyAppSuggestionLabels } =
    useWorkbenchChromeLabels(t, labels);
  const {
    embeddedBrowserPages, setAgentHistoryBrowserPreviewPage, visibleWorkspaceLayout,
    closeEmbeddedBrowserTab, activateEmbeddedBrowserTab, parkedAgentBrowserPages
  } = useWorkbenchEmbeddedPages(tabsModel);
  const {
    activePageRuntimeState,
    browserAgentVisualState,
    pageNavigationState,
    registerPageHost,
    scheduleBrowserLayoutSync,
    onGoBack,
    onGoForward,
    onReload
  } = useWorkbenchBrowserRuntime({
    desktopApi,
    tabsModel,
    activeBrowserTabId,
    activePageTabId,
    visibleWorkspaceLayout,
    embeddedBrowserPages,
    onBrowserHistoryChange: refreshBrowserHistoryEntries
  });
  const beginBrowserLayoutAnimationSync = useBrowserLayoutAnimationSync({
    panelLayoutModel,
    scheduleBrowserLayoutSync,
    animationDurationMs: WORKBENCH_BROWSER_LAYOUT_ANIMATION_MS,
    animationSyncIntervalMs: WORKBENCH_BROWSER_LAYOUT_ANIMATION_SYNC_INTERVAL_MS
  });
  const searchSettingsFacade = useWorkbenchSearchSettings(preferencesModel.preferences);
  const notificationModel = useWorkbenchNotificationModel();
  const publishNotification = useWorkbenchSystemNotificationPublisher({
    desktopApi,
    notificationModel,
    preferences: preferencesModel.preferences,
    t
  });
  useWorkbenchAppUpdateNotifications({ desktopApi, publishNotification, t });
  useWorkbenchCredentialStorageNotifications({ desktopApi, publishNotification, t });
  const onProviderRouteAdjusted = useWorkbenchProviderFaultNotifications({
    desktopApi,
    notificationModel,
    publishNotification,
    t
  });
  useDownloadNotifications({
    desktopApi,
    publishNotification,
    t
  });
  useLspNotifications({
    desktopApi,
    publishNotification,
    t
  });
  useWorkspaceProblemScan({
    desktopApi,
    sessionTabs: aiSessionTabsModel.tabs,
    workspaceTabs: tabsModel.tabs
  });
  useWorkbenchProductAnnouncements({
    desktopApi,
    notificationModel,
    locale,
    t
  });
  const browserSearchModel = useBrowserSearchModel({
    desktopApi,
    tabsModel,
    searchSettings: searchSettingsFacade.browserSearchSettings
  });
  useBrowserPageContextMenu({
    desktopApi,
    composerCitationSinkRef
  });
  usePageDragCitationBridge({ desktopApi });
  const terminalWorkspaceActions = useTerminalWorkspaceActions({
    desktopApi,
    tabsModel,
    terminalModel,
    contextMenuModel,
    t
  });
  const { settingsFocusRequest, openSettingsSectionFromCapability, onOpenAgentModelSettings } =
    useWorkbenchSettingsNavigation(tabsModel.openSettingsTab);
  const {
    fileManagerModel,
    fileEditorModel,
    imageViewerModel,
    agentProjectTreeModel
  } = useWorkbenchFileAppModels({
    desktopApi,
    contextMenuModel,
    fileManagerLabels: labels.fileManager,
    tabsModel,
    onOpenTerminal: onOpenTerminalAtDirectory
  });
  const agentPlanBoardModel = useAgentPlanBoardModel({
    desktopApi,
    onMetaChange: tabsModel.updateAppTabMeta
  });
  const agentSubagentModel = useAgentSubagentModel({
    onMetaChange: tabsModel.updateAppTabMeta
  });
  const softwareCapabilities = useSoftwareCapabilitiesRegistry({
    desktopApi,
    labels: labels.softwareStore,
    activeUiPackId: preferencesModel.preferences.uiPackId,
    tabsModel,
    fileManagerModel,
    imageViewerModel,
    terminalModel,
    onOpenSettingsSection: openSettingsSectionFromCapability
  });
  const onOpenSoftwareStoreBuiltinApp = useSoftwareStoreBuiltinAppOpener({
    fileManagerModel,
    labels,
    onOpenSettingsSection: openSettingsSectionFromCapability,
    tabsModel
  });
  const uiRuntime = useWorkbenchUiRuntime(
    preferencesModel.preferences.uiPackId,
    desktopApi,
    softwareCapabilities.createUiPackCapabilities
  );
  const workbenchActions = useWorkbenchActionApi({
    desktopApi,
    tabsModel,
    fileManagerModel,
    panelLayoutModel,
    onBeforePanelLayoutAnimation: beginBrowserLayoutAnimationSync,
    docsEntryAddress: WORKBENCH_CONFIG.browser.docsEntryAddress,
    docsTabTitle: t("docs.tabTitle"),
    agentSessionHistoryTitle: t("agentHistory.tabTitle"),
    onOpenSoftwareStore: () => {
      openSettingsSectionFromCapability("softwareStore");
    },
    onOpenLoginManager: () => {
      openSettingsSectionFromCapability("loginManager");
    },
    locale,
    resolvedThemeId
  });
  useWorkbenchObservationBridge({
    desktopApi,
    tabsModel,
    fileEditorModel,
    fileManagerModel,
    imageViewerModel,
    terminalModel,
    embeddedBrowserPages: parkedAgentBrowserPages,
    activateEmbeddedBrowserTab,
    closeEmbeddedBrowserTab
  });
  useWorkbenchSystemNotificationPermissionGuard({
    desktopApi,
    preferencesModel
  });
  const globalDialogModel = useWorkbenchGlobalDialog(desktopApi, t);
  const {
    onOpenFileFromManager,
    onOpenAgentConfigFile,
    onRevealPathInFileManager,
    openDirectoryFromNavigation
  } = useWorkbenchFileActions({
    desktopApi,
    activeTab,
    tabsModel,
    fileManagerModel,
    fileEditorModel,
    imageViewerModel
  });
  const notificationNavigation = useWorkbenchNotificationNavigation({
    tabsModel,
    fileManagerModel,
    fileEditorModel,
    notificationModel,
    openDialog: globalDialogModel.openDialog,
    t
  });
  const onOpenFilesFavorite = useFilesFavoriteOpener({
    openAgentSession: aiSessionTabsModel.openSession,
    openPage: tabsModel.openPageInNewTab,
    isLeftPanelVisible: panelLayoutModel.isLeftPanelVisible,
    beginPanelAnimation: beginBrowserLayoutAnimationSync,
    toggleLeftPanel: panelLayoutModel.toggleLeftPanel
  });
  useWorkspaceCoreCommandBus({
    desktopApi,
    tabsModel,
    notificationModel,
    imageViewerModel,
    fileManagerModel,
    fileEditorModel,
    terminalModel,
    locale,
    resolvedThemeId,
    onOpenFile: onOpenFileFromManager,
    onOpenFilesFavorite,
    onOpenNotificationSource: notificationNavigation.onOpenNotificationSource,
    onRequestClearNotifications: notificationNavigation.onRequestClearNotifications
  });
  useWorkspaceAgentCommandBus({
    desktopApi,
    tabsModel,
    agentProjectTreeModel,
    agentPlanBoardModel
  });
  const {
    activeFileManagerState,
    activeFileEditorState,
    settingsAiModel
  } = useWorkbenchActiveAppContext({
    activeTab,
    desktopApi,
    fileManagerModel,
    fileEditorModel,
    labels,
    onOpenAgentConfigFile,
    onOpenSite: tabsModel.openPageInNewTab,
    onProviderRouteAdjusted,
  });
  const selectProjectDirectory = useSelectNativeDirectory(desktopApi);
  const { requestDirectory: requestDownloadDirectory, resolveFileManagerChooser: resolveDownloadsDirectoryChooser } =
    useWorkbenchDirectoryChooser({
      fileManagerModel,
      tabsModel,
      chooserKind: "downloads-directory",
      confirmLabel: t("settings.downloadsChooseDirectory"),
      promptLabel: t("settings.downloadsDefaultDirectory"),
      selectPlaceholder: labels.fileManager.chooserSelectAnyDirectoryPlaceholder,
      selectDirectory: selectProjectDirectory
    });
  const settingsSurfaceProps = useWorkbenchSettingsSurfaceProps({
    labels,
    desktopApi,
    preferencesModel,
    settingsAiModel,
    softwareCapabilities,
    jsReplEnabled,
    focusCategoryRequest: settingsFocusRequest,
    openDialog: globalDialogModel.openDialog,
    publishNotification,
    onOpenSoftwareStoreBuiltinApp,
    onOpenSettingsSection: openSettingsSectionFromCapability,
    onChooseDownloadDirectory: requestDownloadDirectory,
    onOpenDocs: workbenchActions.openDocs,
    onJsReplChange: updateJsReplSetting,
    onSignedOut
  });
  useWorkbenchLinuxCompatNotice({
    desktopApi,
    labels,
    openDialog: globalDialogModel.openDialog,
    publishNotification
  });
  const { requestDirectory: requestProjectBind, resolveFileManagerChooser: resolveProjectBindChooser } =
    useWorkbenchDirectoryChooser({
      fileManagerModel,
      tabsModel,
      chooserKind: "ai-project-bind",
      confirmLabel: t("ai.bindProjectConfirm"),
      promptLabel: t("ai.bindProjectLabel"),
      selectPlaceholder: labels.fileManager.chooserSelectDirectoryPlaceholder,
      selectDirectory: selectProjectDirectory
    });
  const { requestFileAttach, resolveFileManagerChooser: resolveFileAttachChooser } =
    useWorkbenchFileAttachChooser({
      fileManagerModel,
      tabsModel,
      confirmLabel: t("ai.attachFileConfirm"),
      promptLabel: t("ai.attachFileLabel"),
      selectPlaceholder: t("ai.attachFileSelectPlaceholder")
    });
  const resolveFileManagerChooser = useResolveWorkbenchFileChooser(
    resolveProjectBindChooser,
    resolveDownloadsDirectoryChooser,
    resolveFileAttachChooser
  );
  const sidebarAiTabQueries = useSidebarAiTabQueries(tabsModel, terminalModel);
  const {
    onOpenAgentProjectTree,
    onOpenAgentGit,
    onOpenAgentPlanBoard,
    onOpenAgentProjectPlanManager,
    onRevealAgentProjectPath,
    onOpenAgentSubagent,
    onOpenAgentUrlInWorkbench
  } = useWorkbenchAgentAppOpeners({
    desktopApi,
    tabsModel,
    agentProjectTreeModel,
    agentPlanBoardModel,
    agentSubagentModel
  });
  const onRunTerminalCommand = useOpenTerminalCommand(tabsModel, terminalModel);
  const onOpenTerminalLiveSession = useOpenTerminalLiveSession({
    terminalModel,
    terminalWorkspaceActions
  });
  const onFocusTerminalTabInDock = useFocusTerminalTabInDock(
    terminalModel.setActiveTab,
    panelLayoutModel.isBottomPanelVisible,
    panelLayoutModel.toggleBottomPanel
  );
  const sidebarAiSurfaceProps = useWorkbenchSidebarAiSurfaceProps({
    desktopApi,
    preferences: preferencesModel.preferences,
    settingsAiModel,
    aiPanelSide: panelLayoutModel.aiPanelSide,
    onToggleAiPanelSide: () => {
      beginBrowserLayoutAnimationSync();
      panelLayoutModel.toggleAiPanelSide();
    },
    onRequestProjectBind: requestProjectBind,
    onOpenProjectTree: onOpenAgentProjectTree,
    onOpenPlanBoard: onOpenAgentPlanBoard,
    onOpenSubagent: onOpenAgentSubagent,
    onOpenAgentGit,
    onOpenProjectPlanManager: onOpenAgentProjectPlanManager,
    onRevealProjectPath: onRevealAgentProjectPath,
    onOpenModelSettings: onOpenAgentModelSettings,
    onOpenUrlInWorkbench: onOpenAgentUrlInWorkbench,
    onOpenTerminalLiveSession,
    onOpenFile: onOpenFileFromManager,
    onRevealPathInWorkbench: onRevealPathInFileManager,
    ...sidebarAiTabQueries,
    onPickFileFromFileManager: requestFileAttach,
    getTerminalTabPanes: terminalModel.getTabPanes,
    onCloseTerminalTab: terminalWorkspaceActions.closeTerminalTabEverywhere,
    onFocusTerminalTabInDock,
    openDialog: globalDialogModel.openDialog,
    t
  });
  useScrollbarVisibilityGuard(rootRef);

  const onRootDragStartCapture = useCallback((event: ReactDragEvent<HTMLElement>) => {
    if (uiRuntime.interactions.workbenchDrag.shouldPreventDragStart(event.target)) {
      event.preventDefault();
    }
  }, [uiRuntime.interactions.workbenchDrag]);

  const { windowMaterialMode, materialThemeEnabled, isMac } = resolveWorkbenchWindowAppearance(
    desktopApi, preferencesModel.preferences.windowMaterialEnabled
  );
  const rootVars = useWorkbenchRootThemeVars(
    themeVars, uiRuntime.vars, materialThemeEnabled, resolvedThemeId,
    preferencesModel.preferences.uiFontSizePx
  );
  const rootStyle = rootVars as CSSProperties;

  useWorkbenchThemeSync(
    desktopApi,
    preferencesModel.preferences.theme,
    resolvedThemeId,
    rootVars,
    preferencesModel.preferences.windowMaterialEnabled,
    windowMaterialMode
  );

  useWorkbenchAppRestoration({
    activeTab,
    tabsModel,
    fileManagerModel,
    fileEditorModel,
    imageViewerModel,
    agentProjectTreeModel,
    agentSubagentModel,
    agentPlanBoardModel
  });

  const rootClassName = cx(
    "lyra-root",
    uiRuntime.rootClassName,
    isThemeTransitioning && "lyra-theme-transition",
    isFullScreen && "lyra-root-fullscreen",
    globalDialogModel.state.isOpen && "lyra-root-modal-open"
  );

  return (
    <WorkbenchShellStage
      activeBrowserTabId={activeBrowserTabId}
      activeFileEditorState={activeFileEditorState}
      activeFileManagerState={activeFileManagerState}
      activePageRuntimeState={activePageRuntimeState}
      activeTab={activeTab}
      activeTabPageKind={activeTabPageKind}
      agentHistoryLocateRequest={agentHistoryLocateRequest}
      agentHistoryRefreshRequestKey={agentHistoryRefreshRequestKey}
      agentHistoryBrowserPreviewTabId={AGENT_HISTORY_BROWSER_PREVIEW_TAB_ID}
      agentPlanBoardModel={agentPlanBoardModel}
      agentSubagentModel={agentSubagentModel}
      agentProjectTreeModel={agentProjectTreeModel}
      aiSessionTabsModel={aiSessionTabsModel}
      beginBrowserLayoutAnimationSync={beginBrowserLayoutAnimationSync}
      browserAgentVisualState={browserAgentVisualState}
      browserHistoryEntries={browserHistoryEntries}
      browserSearchModel={browserSearchModel}
      composerCitationSinkRef={composerCitationSinkRef}
      contextMenuModel={contextMenuModel}
      desktopApi={desktopApi}
      windowMaterialMode={windowMaterialMode}
      isMac={isMac}
      fileEditorModel={fileEditorModel}
      fileManagerModel={fileManagerModel}
      globalDialogModel={globalDialogModel}
      historyAppSuggestionLabels={historyAppSuggestionLabels}
      imageViewerModel={imageViewerModel}
      isFullScreen={isFullScreen}
      isMaximized={isMaximized}
      labels={labels}
      locale={locale}
      notificationModel={notificationModel}
      notificationNavigation={notificationNavigation}
      onGoBack={onGoBack}
      onGoForward={onGoForward}
      onOpenAgentGit={onOpenAgentGit}
      onOpenAgentSubagent={onOpenAgentSubagent}
      onOpenFileFromManager={onOpenFileFromManager}
      onReload={onReload}
      onRevealPathInFileManager={onRevealPathInFileManager}
      onRootDragStartCapture={onRootDragStartCapture}
      onRunTerminalCommand={onRunTerminalCommand}
      openDirectoryFromNavigation={openDirectoryFromNavigation}
      openSettingsSectionFromCapability={openSettingsSectionFromCapability}
      pageNavigationState={pageNavigationState}
      parkedAgentBrowserPages={parkedAgentBrowserPages}
      panelLayoutModel={panelLayoutModel}
      preferencesModel={preferencesModel}
      refreshBrowserHistoryEntries={refreshBrowserHistoryEntries}
      registerPageHost={registerPageHost}
      resolveFileManagerChooser={resolveFileManagerChooser}
      resolvedThemeId={resolvedThemeId}
      rootClassName={rootClassName}
      rootRef={rootRef}
      rootStyle={rootStyle}
      searchSettingsFacade={searchSettingsFacade}
      setAgentHistoryBrowserPreviewPage={setAgentHistoryBrowserPreviewPage}
      setAgentHistoryLocateRequest={setAgentHistoryLocateRequest}
      setAgentHistoryRefreshRequestKey={setAgentHistoryRefreshRequestKey}
      settingsSurfaceProps={settingsSurfaceProps}
      sidebarAiSurfaceProps={sidebarAiSurfaceProps}
      softwareCapabilities={softwareCapabilities}
      t={t}
      tabsModel={tabsModel}
      terminalIdentityByTabId={terminalIdentityByTabId}
      terminalModel={terminalModel}
      terminalWorkspaceActions={terminalWorkspaceActions}
      uiRuntime={uiRuntime}
      visibleWorkspaceLayout={visibleWorkspaceLayout}
      workbenchActions={workbenchActions}
      workbenchChromeLabels={workbenchChromeLabels}
      workspaceAppIdentityByTabId={workspaceAppIdentityByTabId}
    />
  );
};
