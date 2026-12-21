import {
  CircleAlert,
  PanelBottom,
  PanelTop,
  Pin,
  Plus,
  SplitSquareHorizontal,
  SplitSquareVertical,
  SquareTerminal,
  Star,
  X
} from "@lyra/icons";
import {
  useCallback,
  useState,
  type DragEvent as ReactDragEvent,
  type ReactNode
} from "react";
import "xterm/css/xterm.css";

import {
  clearTerminalTabDragPayload,
  readTerminalTabDragPayload,
  setTerminalTabDragImage,
  writeTerminalTabDragPayload
} from "./drag-transfer";
import { TerminalPaneSurface, type TerminalPaneSurfaceProps } from "./pane-surface";
import type { TerminalDockProps } from "./types";
import { createDockActions, useDockProblems } from "./dock-actions";
import { IdentityIconView, type ResolvedIdentityIcon } from "../identity";
import { LyraLogo } from "@renderer/ui/app";
import { AppButton, AppIconButton } from "@renderer/ui/components";
import { cn } from "@renderer/ui/utils";
import { isMiddleClick } from "../ui-primitives";
import { ProblemsList } from "../bottom-aux/problems-list";

const terminalTabDisplayTitles = (
  tabs: readonly { readonly id: string; readonly title: string }[]
): Readonly<Record<string, string>> => {
  const totals = new Map<string, number>();
  for (const tab of tabs) {
    totals.set(tab.title, (totals.get(tab.title) ?? 0) + 1);
  }
  const seen = new Map<string, number>();
  const titles: Record<string, string> = {};
  for (const tab of tabs) {
    const nextSeen = (seen.get(tab.title) ?? 0) + 1;
    seen.set(tab.title, nextSeen);
    titles[tab.id] =
      (totals.get(tab.title) ?? 0) > 1 && nextSeen > 1
        ? `${tab.title} ${nextSeen}`
        : tab.title;
  }
  return titles;
};

const TerminalTabIcon = ({
  icon
}: {
  readonly icon?: ResolvedIdentityIcon | undefined;
}) => (
  <IdentityIconView
    className="lyra-terminal-tab-icon"
    imageClassName="lyra-terminal-tab-icon-image"
    iconUrl={icon?.url ?? null}
    label={icon?.label}
    fallback={
      icon?.renderHint === "lyra-logo"
        ? <LyraLogo className="lyra-terminal-tab-lyra-logo" alt="" />
        : <SquareTerminal size={13} />
    }
  />
);

export const TerminalDock = ({
  desktopApi,
  model,
  problems,
  onDropWorkspaceTerminalTab,
  ...props
}: TerminalDockProps) => {
  const problemsList = useDockProblems(desktopApi, problems);
  return (
    <TerminalDockView
      {...props}
      canDropWorkspaceTerminalTab={onDropWorkspaceTerminalTab !== undefined}
      problems={problems === undefined ? undefined : {
        tabs: problems.tabs,
        activeId: problems.activeId,
        onCloseTab: problems.onCloseTab,
        onSelectTab: problems.onSelectTab
      }}
      problemsContent={problemsList === null ? null : <ProblemsList {...problemsList} />}
      activeDockTab={model.activeDockTab}
      dockTabs={model.dockTabs}
      activeDockPanes={model.activeDockPanes}
      {...createDockActions(model, problems, onDropWorkspaceTerminalTab, props.labels.renameTab)}
      renderPane={(paneProps) => (
        <TerminalPaneSurface key={paneProps.pane.id} {...paneProps} desktopApi={desktopApi} />
      )}
    />
  );
};

type TerminalDockViewProps = Omit<TerminalDockProps, "desktopApi" | "model" | "problems" | "onDropWorkspaceTerminalTab"> &
  Pick<TerminalDockProps["model"],
    "activeDockTab" | "dockTabs" | "activeDockPanes"
  > & ReturnType<typeof createDockActions> & {
  readonly problemsContent: ReactNode;
  readonly canDropWorkspaceTerminalTab: boolean;
  readonly problems: Pick<NonNullable<TerminalDockProps["problems"]>,
    "tabs" | "activeId" | "onCloseTab" | "onSelectTab"
  > | undefined;
  readonly renderPane: (props: Omit<TerminalPaneSurfaceProps, "desktopApi">) => ReactNode;
};

const TerminalDockView = ({
  problemsContent,
  renderPane,
  labels,
  themeSignature,
  uiThemeId,
  activeDockTab,
  dockTabs,
  activeDockPanes,
  onDropTerminalTab,
  setActiveTab,
  requestRenameTab,
  openTab,
  splitActivePane,
  closePane,
  focusPane,
  terminalIdentityByTabId = {},
  terminalPanelSide,
  onRequestCloseTab,
  onRequestTabContextMenu,
  onToggleTerminalPanelSide,
  canDropWorkspaceTerminalTab,
  problems
}: TerminalDockViewProps) => {
  const problemsTabs = problems?.tabs ?? [];
  const problemsActive = problemsContent !== null;
  const displayTitleByTabId = terminalTabDisplayTitles([...dockTabs, ...problemsTabs]);
  const [isWorkspaceDropActive, setIsWorkspaceDropActive] = useState(false);
  const [dockDropIndex, setDockDropIndex] = useState<number | null>(null);

  const clearDragUiState = useCallback((): void => {
    setIsWorkspaceDropActive(false);
    setDockDropIndex(null);
  }, []);

  const resolveDockDropIndex = useCallback(
    (event: ReactDragEvent<HTMLElement>): number => {
      const host = event.currentTarget;
      const tabsHost = host.querySelector<HTMLElement>(".lyra-terminal-tabs");
      if (tabsHost === null) {
        return dockTabs.length;
      }

      const tabsRect = tabsHost.getBoundingClientRect();
      const inTabsArea =
        event.clientX >= tabsRect.left &&
        event.clientX <= tabsRect.right &&
        event.clientY >= tabsRect.top &&
        event.clientY <= tabsRect.bottom;
      if (inTabsArea === false) {
        return dockTabs.length;
      }

      const tabElements = Array.from(
        tabsHost.querySelectorAll<HTMLElement>(".lyra-terminal-tab[data-lyra-terminal-tab-id]")
      );
      if (tabElements.length === 0) {
        return 0;
      }

      for (let index = 0; index < tabElements.length; index += 1) {
        const tabElement = tabElements[index];
        if (tabElement === undefined) {
          continue;
        }
        const rect = tabElement.getBoundingClientRect();
        if (event.clientY < rect.top + rect.height / 2) {
          return index;
        }
      }

      return tabElements.length;
    },
    [dockTabs.length]
  );

  const onDockTabDragStart = useCallback(
    (event: ReactDragEvent<HTMLElement>, tabId: string): void => {
      writeTerminalTabDragPayload(event.dataTransfer, {
        source: "dock",
        tabId
      });
      setTerminalTabDragImage(
        event.dataTransfer,
        event.currentTarget,
        event.clientX,
        event.clientY
      );
    },
    []
  );

  const onWorkspaceDragOver = useCallback(
    (event: ReactDragEvent<HTMLElement>) => {
      const payload = readTerminalTabDragPayload(event.dataTransfer);
      if (payload === null) {
        clearDragUiState();
        return;
      }
      const nextDropIndex = resolveDockDropIndex(event);
      if (payload.source === "workspace") {
        if (!canDropWorkspaceTerminalTab) {
          clearDragUiState();
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setDockDropIndex(nextDropIndex);
        if (isWorkspaceDropActive === false) {
          setIsWorkspaceDropActive(true);
        }
        return;
      }
      if (payload.source === "dock") {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setDockDropIndex(nextDropIndex);
        if (isWorkspaceDropActive) {
          setIsWorkspaceDropActive(false);
        }
        return;
      }

      clearDragUiState();
    },
    [
      clearDragUiState,
      isWorkspaceDropActive,
      canDropWorkspaceTerminalTab,
      resolveDockDropIndex
    ]
  );

  const onWorkspaceDragLeave = useCallback((event: ReactDragEvent<HTMLElement>) => {
    const currentTarget = event.currentTarget;
    if (currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }
    clearDragUiState();
  }, [clearDragUiState]);

  const onWorkspaceDrop = useCallback(
    (event: ReactDragEvent<HTMLElement>) => {
      const dropIndex = resolveDockDropIndex(event);
      const payload = readTerminalTabDragPayload(event.dataTransfer);
      clearDragUiState();
      clearTerminalTabDragPayload();
      if (payload === null) {
        return;
      }
      event.preventDefault();
      onDropTerminalTab(payload, dropIndex);
    },
    [
      clearDragUiState,
      onDropTerminalTab,
      resolveDockDropIndex
    ]
  );

  return (
    <section
      className={cn(
        "lyra-terminal-dock",
        isWorkspaceDropActive && "lyra-terminal-dock-workspace-drop-target"
      )}
      aria-label="terminal-dock"
      onDragOverCapture={onWorkspaceDragOver}
      onDragEnterCapture={onWorkspaceDragOver}
      onDragLeaveCapture={onWorkspaceDragLeave}
      onDropCapture={onWorkspaceDrop}
    >
      <aside className="lyra-terminal-side" aria-label="terminal-tabs-side">
        <nav
          className={cn(
            "lyra-terminal-tabs",
            dockDropIndex !== null && dockDropIndex >= dockTabs.length
              && "lyra-terminal-tabs-drop-end"
          )}
          aria-label="terminal-tabs"
        >
          {dockTabs.map((tab, index) => (
            <div
              key={tab.id}
              className={cn(
                "lyra-tab-item",
                "lyra-terminal-tab",
                "lyra-allow-web-drag",
                problemsActive === false && tab.id === activeDockTab?.id && "lyra-tab-item-active",
                problemsActive === false && tab.id === activeDockTab?.id && "lyra-terminal-tab-active",
                dockDropIndex !== null && dockDropIndex === index
                  && "lyra-terminal-tab-drop-target-before"
              )}
              data-lyra-tab-id={tab.id}
              data-lyra-terminal-tab-id={tab.id}
              data-lyra-allow-web-drag="true"
              draggable
              onMouseDown={(event) => {
                if (isMiddleClick(event)) {
                  event.preventDefault();
                  onRequestCloseTab(tab.id);
                }
              }}
              onAuxClick={(event) => {
                if (isMiddleClick(event)) {
                  event.preventDefault();
                  onRequestCloseTab(tab.id);
                }
              }}
              onDragStart={(event: ReactDragEvent<HTMLDivElement>) => {
                onDockTabDragStart(event, tab.id);
              }}
              onDragEnd={() => {
                clearTerminalTabDragPayload();
                clearDragUiState();
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                onRequestTabContextMenu({
                  tabId: tab.id,
                  anchorX: event.clientX,
                  anchorY: event.clientY
                });
              }}
            >
              <AppButton
                className="lyra-tab-main lyra-terminal-tab-main"
                variant="ghost"
                size="sm"
                data-lyra-allow-web-drag="true"
                draggable
                aria-label={displayTitleByTabId[tab.id] ?? tab.title}
                onDragStart={(event: ReactDragEvent<HTMLButtonElement>) => {
                  onDockTabDragStart(event, tab.id);
                }}
                onDragEnd={() => {
                  clearTerminalTabDragPayload();
                  clearDragUiState();
                }}
                onClick={() => {
                  setActiveTab(tab.id);
                }}
                onDoubleClick={() => requestRenameTab(tab.id, tab.title)}
              >
                <TerminalTabIcon icon={terminalIdentityByTabId[tab.id]} />
                <span className="lyra-tab-title lyra-terminal-tab-title">{displayTitleByTabId[tab.id] ?? tab.title}</span>
                {tab.pinned ? (
                  <span className="lyra-terminal-tab-badge" title={labels.unpinTab} aria-hidden="true">
                    <Pin size={10} />
                  </span>
                ) : null}
                {tab.favorite ? (
                  <span className="lyra-terminal-tab-badge" title={labels.unfavoriteTab} aria-hidden="true">
                    <Star size={10} />
                  </span>
                ) : null}
              </AppButton>
              <AppIconButton
                className="lyra-tab-close lyra-terminal-tab-close"
                aria-label={labels.closeTab}
                title={labels.closeTab}
                onClick={() => {
                  onRequestCloseTab(tab.id);
                }}
              >
                <X size={12} aria-hidden="true" />
              </AppIconButton>
            </div>
          ))}
          {problemsTabs.map((tab) => (
            <div
              key={tab.id}
              className={cn(
                "lyra-tab-item",
                "lyra-terminal-tab",
                tab.id === problems?.activeId && "lyra-tab-item-active",
                tab.id === problems?.activeId && "lyra-terminal-tab-active"
              )}
              data-lyra-problems-tab-id={tab.id}
              onMouseDown={(event) => {
                if (isMiddleClick(event)) {
                  event.preventDefault();
                  problems?.onCloseTab(tab.id);
                }
              }}
              onAuxClick={(event) => {
                if (isMiddleClick(event)) {
                  event.preventDefault();
                  problems?.onCloseTab(tab.id);
                }
              }}
            >
              <AppButton
                className="lyra-tab-main lyra-terminal-tab-main"
                variant="ghost"
                size="sm"
                aria-label={displayTitleByTabId[tab.id] ?? tab.title}
                onClick={() => {
                  problems?.onSelectTab(tab.id);
                }}
              >
                <span className="lyra-terminal-tab-icon" aria-hidden="true">
                  <CircleAlert size={13} />
                </span>
                <span className="lyra-tab-title lyra-terminal-tab-title">{displayTitleByTabId[tab.id] ?? tab.title}</span>
              </AppButton>
              <AppIconButton
                className="lyra-tab-close lyra-terminal-tab-close"
                aria-label={labels.closeTab}
                title={labels.closeTab}
                onClick={() => {
                  problems?.onCloseTab(tab.id);
                }}
              >
                <X size={12} aria-hidden="true" />
              </AppIconButton>
            </div>
          ))}
        </nav>
        <div className="lyra-terminal-toolbar-actions">
          <AppIconButton
            aria-label={labels.newTab}
            title={labels.newTab}
            onClick={() => {
              openTab();
            }}
          >
            <Plus size={14} aria-hidden="true" />
          </AppIconButton>
          <AppIconButton
            aria-label={labels.splitHorizontal}
            disabled={activeDockTab === null || problemsActive}
            onClick={() => {
              splitActivePane("horizontal");
            }}
          >
            <SplitSquareVertical size={14} aria-hidden="true" />
          </AppIconButton>
          <AppIconButton
            aria-label={labels.splitVertical}
            disabled={activeDockTab === null || problemsActive}
            onClick={() => {
              splitActivePane("vertical");
            }}
          >
            <SplitSquareHorizontal size={14} aria-hidden="true" />
          </AppIconButton>
          <AppIconButton
            aria-label={
              terminalPanelSide === "top"
                ? labels.moveTerminalToBottom
                : labels.moveTerminalToTop
            }
            onClick={onToggleTerminalPanelSide}
          >
            {terminalPanelSide === "top" ? (
              <PanelBottom size={14} aria-hidden="true" />
            ) : (
              <PanelTop size={14} aria-hidden="true" />
            )}
          </AppIconButton>
        </div>
      </aside>

      <section className="lyra-terminal-stage">
        {activeDockTab === null ? (
          <section className="lyra-terminal-empty" />
        ) : (
          <section
            className={cn(
              activeDockTab.orientation === "vertical"
                ? "lyra-terminal-panes lyra-terminal-panes-vertical"
                : "lyra-terminal-panes lyra-terminal-panes-horizontal",
              problemsActive && "lyra-bottom-aux-terminal-inactive"
            )}
            aria-hidden={problemsActive}
          >
            {activeDockPanes.map((pane) => renderPane({
              pane,
              terminalTabId: activeDockTab.id,
              active: pane.id === activeDockTab.activePaneId,
              labels,
              themeSignature,
              uiThemeId,
              canClose: activeDockPanes.length > 1,
              onClose: () => closePane(activeDockTab.id, pane.id),
              onFocus: () => focusPane(activeDockTab.id, pane.id)
            }))}
          </section>
        )}
        {problemsContent}
      </section>
    </section>
  );
};
