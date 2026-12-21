import { Plus, X } from "@lyra/icons";
import {
  useCallback,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from "react";

import {
  AppButton,
  AppIconButton,
  AppPanel,
  AppStatusMessage
} from "@renderer/ui/components";
import { LyraLogo } from "@renderer/ui/app";
import { cn } from "@renderer/ui/utils";
import { IdentityIconView, useSessionIdentityIcon } from "../identity";
import { LyraAgentsApp } from "./lyra-agents/LyraAgentsApp";
import { t, formatMessage } from "@workbench/i18n";
import { HeaderControls } from "./lyra-agents/features/header/Header";
import { MessageCitationText } from "./lyra-agents/features/chat/MessageCitationText";
import { useSessionTabRows } from "./use-session-tab-references";
import { useActiveDraftTab, type AiPanelSessionTab } from "./session-tabs";
import type { AiPanelSurfaceProps } from "./types";
import { useLyraAgentDataProvider } from "./use-lyra-agent-data-provider";
import {
  handleChromeTabCloseClick,
  handleChromeTabClosePointerDown,
  isMiddleClick,
  useChromeTabStripCloseLock
} from "../ui-primitives";

const AI_SESSION_TAB_DRAG_THRESHOLD_PX = 4;
const AI_SESSION_TAB_FLEX_MIN_PX = 60;

type AiSessionTabDragState = {
  readonly tabId: string;
  readonly pointerId: number;
  readonly startClientX: number;
  readonly originIndex: number;
  readonly tabWidth: number;
  readonly lastTargetIndex: number;
  readonly moved: boolean;
};

type AiSessionTabDragVisualState = {
  readonly tabId: string;
  readonly dx: number;
};

const SessionTabIdentityIcon = ({
  desktopApi,
  workingDir
}: {
  readonly desktopApi: AiPanelSurfaceProps["desktopApi"];
  readonly workingDir?: string | null;
}) => {
  const icon = useSessionIdentityIcon(desktopApi, workingDir);
  return (
    <IdentityIconView
      className="lyra-agents-session-tab-icon"
      imageClassName="lyra-agents-session-tab-image"
      iconUrl={icon.url}
      label={icon.label}
      fallback={<LyraLogo className="lyra-agents-session-tab-logo" alt="" />}
    />
  );
};

const AiPanelTabsHeader = ({
  desktopApi,
  tabs,
  activeSessionTabId,
  activeSessionId,
  onActivateSessionTab,
  onCloseSessionTab,
  onReorderSessionTabs,
  aiPanelSide,
  onToggleAiPanelSide,
  movePanelToLeftLabel,
  movePanelToRightLabel
}: {
  readonly desktopApi: AiPanelSurfaceProps["desktopApi"];
  readonly tabs: readonly AiPanelSessionTab[];
  readonly activeSessionTabId: string | null;
  readonly activeSessionId: string | null;
  readonly onActivateSessionTab?: (sessionId: string) => void;
  readonly onCloseSessionTab?: (sessionId: string) => void;
  readonly onReorderSessionTabs?: (sourceTabId: string, targetTabId: string) => void;
  readonly aiPanelSide?: AiPanelSurfaceProps["aiPanelSide"];
  readonly onToggleAiPanelSide?: () => void;
  readonly movePanelToLeftLabel?: string;
  readonly movePanelToRightLabel?: string;
}) => {
  const dragRef = useRef<AiSessionTabDragState | null>(null);
  const suppressNextClickRef = useRef<string | null>(null);
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null);
  const [dragVisual, setDragVisual] = useState<AiSessionTabDragVisualState | null>(null);
  const { visibleTabs, effectiveActiveTabId, getTabRow, createSession } = useSessionTabRows(
    tabs, activeSessionId, activeSessionTabId, t("aiPanel.defaultSessionTitle")
  );
  const closeLock = useChromeTabStripCloseLock({
    tabCount: visibleTabs.length,
    onCloseTab: (tabId) => {
      onCloseSessionTab?.(tabId);
    }
  });

  const onTabPointerDown = useCallback((
    tab: AiPanelSessionTab,
    index: number,
    event: ReactPointerEvent<HTMLElement>
  ): void => {
    if (event.button !== 0 || onReorderSessionTabs === undefined) return;
    const tabWidth = Math.max(event.currentTarget.offsetWidth, AI_SESSION_TAB_FLEX_MIN_PX);
    dragRef.current = {
      tabId: tab.tabId,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      originIndex: index,
      tabWidth,
      lastTargetIndex: index,
      moved: false
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [onReorderSessionTabs]);

  const onTabPointerMove = useCallback((
    event: ReactPointerEvent<HTMLElement>
  ): void => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - drag.startClientX;
    if (!drag.moved && Math.abs(deltaX) < AI_SESSION_TAB_DRAG_THRESHOLD_PX) return;
    setDraggingTabId(drag.tabId);
    setDragVisual({ tabId: drag.tabId, dx: deltaX });
    event.preventDefault();
    const steps = Math.round(deltaX / drag.tabWidth);
    const destinationIndex = Math.min(
      visibleTabs.length - 1,
      Math.max(0, drag.originIndex + steps)
    );
    dragRef.current = {
      ...drag,
      moved: true,
      lastTargetIndex: destinationIndex
    };
  }, [visibleTabs.length]);

  const onTabPointerUp = useCallback((
    event: ReactPointerEvent<HTMLElement>
  ): void => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDraggingTabId(null);
    setDragVisual(null);
    if (drag.moved) {
      const destination = visibleTabs[drag.lastTargetIndex];
      if (destination !== undefined && destination.tabId !== drag.tabId) {
        onReorderSessionTabs?.(drag.tabId, destination.tabId);
      }
      suppressNextClickRef.current = drag.tabId;
      window.setTimeout(() => {
        if (suppressNextClickRef.current === drag.tabId) {
          suppressNextClickRef.current = null;
        }
      }, 0);
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, [onReorderSessionTabs, visibleTabs]);

  return (
    <header
      className="lyra-agents-header lyra-agents-session-tabs-header"
      onPointerLeave={closeLock.onClearCloseLock}
    >
      <div
        className={cn(
          "lyra-tab-strip",
          "lyra-agents-session-tab-strip",
          dragVisual !== null && "lyra-agents-session-tab-strip-sorting",
          closeLock.closeLockedTabWidth !== null && "lyra-tab-strip-close-lock"
        )}
        role="tablist"
        aria-label={t("aiPanel.sessionTabsAriaLabel")}
      >
        <div className="lyra-agents-session-tab-list">
          {visibleTabs.map((tab, index) => {
            const active = tab.tabId === effectiveActiveTabId;
            const { rawTitle, records, title, running, workingDir } = getTabRow(tab);
            const tabStyle = dragVisual?.tabId === tab.tabId
              ? { transform: `translate3d(${Math.round(dragVisual.dx)}px, 0, 0)` }
              : undefined;
            return (
              <div
                key={tab.tabId}
                className={cn(
                  "lyra-tab-item",
                  "lyra-agents-session-tab-item",
                  active && "lyra-tab-item-active",
                  active && "lyra-agents-session-tab-item-active",
                  running && "lyra-agents-session-tab-item-running",
                  draggingTabId === tab.tabId && "lyra-agents-session-tab-item-dragging"
                )}
                style={tabStyle}
                data-lyra-tab-id={tab.tabId}
                data-ai-session-tab-id={tab.tabId}
                onPointerMove={onTabPointerMove}
                onPointerUp={onTabPointerUp}
                onPointerCancel={onTabPointerUp}
                onMouseDown={(event) => {
                  if (isMiddleClick(event)) {
                    event.preventDefault();
                    closeLock.onCloseTab(tab.tabId, event);
                  }
                }}
                onAuxClick={(event) => {
                  if (isMiddleClick(event)) {
                    event.preventDefault();
                    closeLock.onCloseTab(tab.tabId, event);
                  }
                }}
              >
                <AppButton
                  className="lyra-tab-main lyra-agents-session-tab-main"
                  variant="ghost"
                  size="sm"
                  role="tab"
                  aria-selected={active}
                  aria-label={title}
                  title={title}
                  draggable={false}
                  onPointerDown={(event) => {
                    if (event.button === 1) {
                      event.preventDefault();
                      return;
                    }
                    onTabPointerDown(tab, index, event);
                  }}
                  onClick={() => {
                    if (suppressNextClickRef.current === tab.tabId) {
                      suppressNextClickRef.current = null;
                      return;
                    }
                    onActivateSessionTab?.(tab.tabId);
                  }}
                >
                  <SessionTabIdentityIcon desktopApi={desktopApi} workingDir={workingDir} />
                  <span className="lyra-tab-title lyra-agents-session-tab-title">
                    <MessageCitationText
                      text={rawTitle.trim().length > 0 ? rawTitle : title}
                      transcriptCitations={records.transcriptCitations}
                      pageCitations={records.pageCitations}
                      inlineImages={records.inlineImages}
                      fileAttachments={records.fileAttachments}
                    />
                  </span>
                </AppButton>
                <AppIconButton
                  className="lyra-tab-close lyra-agents-session-tab-close"
                  aria-label={formatMessage("aiPanel.closeSessionTabAriaLabel", { title })}
                  title={formatMessage("aiPanel.closeSessionTabAriaLabel", { title })}
                  onPointerDown={(event) => {
                    handleChromeTabClosePointerDown(event, (closeEvent) => {
                      closeLock.onCloseTab(tab.tabId, closeEvent);
                    });
                  }}
                  onMouseDown={(event) => {
                    event.stopPropagation();
                  }}
                  onClick={(event) => {
                    handleChromeTabCloseClick(event, (closeEvent) => {
                      closeLock.onCloseTab(tab.tabId, closeEvent);
                    });
                  }}
                >
                  <X size={12} aria-hidden="true" />
                </AppIconButton>
              </div>
            );
          })}
        </div>
        <AppIconButton
          className="lyra-tab-add lyra-agents-session-tab-add"
          aria-label={t("header.newSession")}
          title={t("header.newSession")}
          onClick={() => {
            void createSession();
          }}
        >
          <Plus size={14} aria-hidden="true" />
        </AppIconButton>
      </div>
      <HeaderControls
        showNewSessionButton={false}
        {...(aiPanelSide === undefined ? {} : { aiPanelSide })}
        {...(onToggleAiPanelSide === undefined ? {} : { onToggleAiPanelSide })}
        {...(movePanelToLeftLabel === undefined ? {} : { movePanelToLeftLabel })}
        {...(movePanelToRightLabel === undefined ? {} : { movePanelToRightLabel })}
      />
    </header>
  );
};

export const AiPanelSurface = ({
  variant: _variant,
  desktopApi,
  settingsAiModel,
  activeSessionTabId = null,
  activeSessionId = null,
  onActiveSessionChange,
  sessionTabs = [],
  onActivateSessionTab,
  onCloseSessionTab,
  onReorderSessionTabs,
  onCreateDraftSessionTab,
  onCreateSessionTab,
  onMissingSession,
  onSessionSnapshotChange,
  onRequestProjectBind,
  onUpdateDraftWorkingDir,
  onOpenProjectTree,
  onOpenPlanBoard,
  onOpenProjectPlanManager,
  onOpenAgentGit,
  onOpenSubagent,
  onRevealProjectPath,
  onOpenModelSettings,
  onOpenUrlInWorkbench,
  onOpenTerminalLiveSession,
  onOpenFile,
  onRevealPathInWorkbench,
  openDialog,
  title,
  aiPanelSide,
  onToggleAiPanelSide,
  movePanelToLeftLabel,
  movePanelToRightLabel,
  composerCitationSinkRef,
  onSetActiveBrowserTab,
  resolveActiveWorkspaceTab,
  onPickFileFromFileManager,
  listWorkspaceTabs,
  listTerminalTabs,
  getTerminalTabPanes,
  onCloseTerminalTab,
  onFocusTerminalTabInDock,
  aiRichRenderingEnabled = true
}: AiPanelSurfaceProps) => {
  const activeDraft = useActiveDraftTab(
    sessionTabs, activeSessionTabId, activeSessionId, onUpdateDraftWorkingDir
  );
  const provider = useLyraAgentDataProvider(
    desktopApi,
    settingsAiModel,
    activeSessionId,
    activeDraft.workingDir,
    sessionTabs.length > 0,
    {
      onActiveSessionChange,
      onSessionSnapshotChange,
      onCreateDraftSessionTab,
      onCreateSessionTab,
      onMissingSession,
      onRequestProjectBind,
      onUpdateDraftWorkingDir: activeDraft.updateWorkingDir,
      onOpenProjectTree,
      onOpenPlanBoard,
      onOpenProjectPlanManager,
      ...(onOpenAgentGit === undefined ? {} : { onOpenAgentGit }),
      ...(onOpenSubagent === undefined ? {} : { onOpenSubagent }),
      onRevealProjectPath,
      onOpenModelSettings,
      onOpenUrlInWorkbench,
      onOpenFile,
      onRevealPathInWorkbench,
      onOpenTerminalLiveSession,
      openDialog,
      composerCitationSinkRef,
      onSetActiveBrowserTab,
      resolveActiveWorkspaceTab,
      onPickFileFromFileManager,
      listWorkspaceTabs,
      listTerminalTabs,
      getTerminalTabPanes,
      onCloseTerminalTab,
      onFocusTerminalTabInDock,
      aiRichRenderingEnabled
    }
  );

  return (
    <AppPanel placement="right" className="lyra-ai-panel-shell" aria-label={title}>
      {provider.error === null ? null : (
        <AppStatusMessage className="lyra-ai-panel-error" role="status" tone="error">
          {provider.error}
        </AppStatusMessage>
      )}
      <div className="lyra-agents-host">
        <LyraAgentsApp
          data={provider.data}
          desktopApi={desktopApi}
          headerSlot={
            <AiPanelTabsHeader
              desktopApi={desktopApi}
              tabs={sessionTabs}
              activeSessionTabId={activeSessionTabId ?? null}
              activeSessionId={activeSessionId}
              {...(onActivateSessionTab === undefined ? {} : { onActivateSessionTab })}
              {...(onCloseSessionTab === undefined ? {} : { onCloseSessionTab })}
              {...(onReorderSessionTabs === undefined ? {} : { onReorderSessionTabs })}
              {...(aiPanelSide === undefined ? {} : { aiPanelSide })}
              {...(onToggleAiPanelSide === undefined ? {} : { onToggleAiPanelSide })}
              {...(movePanelToLeftLabel === undefined ? {} : { movePanelToLeftLabel })}
              {...(movePanelToRightLabel === undefined ? {} : { movePanelToRightLabel })}
            />
          }
        />
      </div>
    </AppPanel>
  );
};
