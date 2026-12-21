import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent,
  type MouseEvent
} from "react";
import {
  AppButton,
  AppEmptyState,
  AppIconButton,
  AppLoadingState,
  AppObjectRow,
  AppStatusMessage,
  AppToolbarButton,
  AppTooltip
} from "@renderer/ui/components";
import {
  Archive,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Folder,
  GitBranch,
  Pencil,
  Pin,
  Plus,
  Star,
  StarOff,
  Trash2
} from "@lyra/icons";

import { useSessionHistoryDialogs } from "./use-session-history-dialogs";
import { useSessionHistoryData } from "./use-session-history-data";
import { useSessionHistoryLocate } from "./use-session-history-locate";
import { useBrowserHistoryPreview } from "./use-browser-history-preview";
import { BrailleSpinner } from "../ai-panel/lyra-agents/components/BrailleSpinner";
import { MessageCitationText } from "../ai-panel/lyra-agents/features/chat/MessageCitationText";
import type {
  AgentGitStatusSnapshot,
  AgentSessionSummary
} from "../../../shared/desktop-bridge";
import { t } from "@workbench/i18n";
import { useWorkbenchTitlebarContribution } from "../shell/titlebar-context";
import { ContextMenuHost, useContextMenuModel } from "../context-menu";
import {
  AgentSessionPreviewPane
} from "./agent-session-preview-pane";
import {
  displayHomeRelativePath,
  fallbackFaviconUrlFromEntry,
  faviconFallbackLabel,
  formatCompactSessionAge,
  hostnameFromUrl,
  sessionAgeSource,
  sessionDisplayTitle,
  sessionRawTitle
} from "./session-history-format";
import { RECENT_SESSION_GROUP_ID, useSessionHistoryLists, type ProjectSessionGroup } from "./use-session-history-lists";
import type {
  AgentSessionHistoryCategory,
  AgentSessionHistorySurfaceProps,
  BrowserHistoryEntry
} from "./types";

const BrowserHistoryFavicon = ({ entry }: { readonly entry: BrowserHistoryEntry }) => {
  const [failed, setFailed] = useState(false);
  const faviconUrl = entry.faviconUrl?.trim() || fallbackFaviconUrlFromEntry(entry);

  useEffect(() => {
    setFailed(false);
  }, [faviconUrl]);

  if (faviconUrl !== undefined && faviconUrl.length > 0 && !failed) {
    return (
      <img
        src={faviconUrl}
        alt=""
        aria-hidden="true"
        className="lyra-agent-history-site-favicon"
        loading="eager"
        decoding="async"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <span className="lyra-agent-history-site-favicon-fallback" aria-hidden="true">
      {faviconFallbackLabel(entry)}
    </span>
  );
};

const isRowActivationKey = (event: KeyboardEvent<HTMLElement>): boolean =>
  event.key === "Enter" || event.key === " ";

const SessionRow = ({
  session,
  labels,
  active,
  selected,
  opening,
  busy,
  running,
  gitStatus,
  onPreview,
  onOpen,
  onContextMenu,
  onToggleSaved,
  onDelete
}: {
  readonly session: AgentSessionSummary;
  readonly labels: AgentSessionHistorySurfaceProps["labels"];
  readonly active: boolean;
  readonly selected: boolean;
  readonly opening: boolean;
  readonly running: boolean;
  readonly busy: boolean;
  readonly gitStatus: AgentGitStatusSnapshot | null | undefined;
  readonly onPreview: (sessionId: string) => void;
  readonly onOpen: (sessionId: string) => void;
  readonly onContextMenu: (event: MouseEvent<HTMLElement>, session: AgentSessionSummary) => void;
  readonly onToggleSaved: (session: AgentSessionSummary) => void;
  readonly onDelete: (session: AgentSessionSummary) => void;
}) => {
  // Preview reads must not disable the button between pointer-down and click.
  const disabled = busy;
  const rawTitle = sessionRawTitle(session);
  const title = sessionDisplayTitle(session);
  const workingDir = session.workingDir?.trim() ?? "";
  const age = formatCompactSessionAge(sessionAgeSource(session));
  const branch = gitStatus?.isRepository === true ? gitStatus.branch?.trim() ?? "" : "";

  const handleActivate = () => {
    if (!disabled) {
      onOpen(session.id);
    }
  };

  const handlePreview = () => {
    if (!disabled) {
      onPreview(session.id);
    }
  };

  const handleContextMenu = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    onContextMenu(event, session);
  };

  return (
    <AppTooltip
      side="right"
      align="start"
      delayDuration={160}
      contentClassName="lyra-agent-history-session-card"
      content={(
        <div className="lyra-agent-history-session-card-body">
          <div className="lyra-agent-history-session-card-title">
            <MessageCitationText
              text={rawTitle}
              transcriptCitations={session.transcriptCitations ?? []}
              pageCitations={session.pageCitations ?? []}
              inlineImages={session.inlineImages ?? []}
              fileAttachments={session.fileAttachments ?? []}
            />
          </div>
          {branch.length === 0 ? null : (
            <div className="lyra-agent-history-session-card-line">
              <GitBranch size={12} aria-hidden="true" />
              <span>{branch}</span>
            </div>
          )}
          {workingDir.length === 0 ? null : (
            <div className="lyra-agent-history-session-card-line">
              <Folder size={12} aria-hidden="true" />
              <span>{displayHomeRelativePath(workingDir)}</span>
            </div>
          )}
          {age.length === 0 ? null : (
            <div className="lyra-agent-history-session-card-age">{age}</div>
          )}
          {session.loadError === null || session.loadError === undefined || session.loadError.length === 0 ? null : (
            <AppStatusMessage
              className="lyra-agent-history-session-card-error"
              role="alert"
              tone="error"
            >
              {session.loadError}
            </AppStatusMessage>
          )}
        </div>
      )}
    >
      <AppObjectRow
        as="div"
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled ? "true" : undefined}
        aria-busy={running || opening ? "true" : undefined}
        aria-label={`${labels.openInAiPanel}: ${title}`}
        className={
          [
            "lyra-app-sidebar-row",
            "lyra-agent-history-row",
            "lyra-agent-history-session-row",
            active ? "lyra-app-sidebar-row-active lyra-agent-history-row-active" : "",
            selected ? "lyra-app-sidebar-row-selected lyra-agent-history-row-selected" : "",
            running ? "lyra-agent-history-session-row-running" : ""
          ].filter(Boolean).join(" ")
        }
        active={active || selected}
        icon={(
          <span className="lyra-agent-history-session-status" aria-hidden="true">
            {running ? <BrailleSpinner /> : null}
          </span>
        )}
        onClick={handleActivate}
        onMouseEnter={handlePreview}
        onFocus={(event) => {
          if (event.target === event.currentTarget) handlePreview();
        }}
        onContextMenu={handleContextMenu}
        onKeyDown={(event) => {
          if (isRowActivationKey(event)) {
            event.preventDefault();
            handleActivate();
          }
        }}
        title={(
          <MessageCitationText
            text={rawTitle}
            transcriptCitations={session.transcriptCitations ?? []}
            pageCitations={session.pageCitations ?? []}
            inlineImages={session.inlineImages ?? []}
            fileAttachments={session.fileAttachments ?? []}
          />
        )}
        actions={(
          <>
            {age.length === 0 ? null : (
              <span className="lyra-app-sidebar-row-age lyra-agent-history-row-age">{age}</span>
            )}
            <AppIconButton
              className="lyra-app-sidebar-row-action lyra-agent-history-row-action"
              aria-label={`${session.saved ? labels.unsaved : labels.saved}: ${title}`}
              title={session.saved ? labels.unsaved : labels.saved}
              active={session.saved}
              disabled={disabled}
              onClick={() => onToggleSaved(session)}
            >
              <Pin size={14} aria-hidden="true" />
            </AppIconButton>
            <AppIconButton
              className="lyra-app-sidebar-row-action lyra-agent-history-row-action"
              tone="danger"
              aria-label={`${labels.delete}: ${title}`}
              title={labels.delete}
              disabled={disabled}
              onClick={() => onDelete(session)}
            >
              <Trash2 size={14} aria-hidden="true" />
            </AppIconButton>
          </>
        )}
      />
    </AppTooltip>
  );
};

const ProjectGroupHeader = ({
  group,
  collapsed,
  canCreateSession,
  onToggle,
  onCreateSession
}: {
  readonly group: ProjectSessionGroup;
  readonly collapsed: boolean;
  readonly canCreateSession: boolean;
  readonly onToggle: () => void;
  readonly onCreateSession: () => void;
}) => (
  <div className="lyra-app-sidebar-group lyra-agent-history-project-group-header">
    <AppButton
      variant="ghost"
      size="sm"
      className="lyra-app-sidebar-group-toggle lyra-agent-history-project-group-toggle"
      aria-expanded={!collapsed}
      title={group.path}
      onClick={onToggle}
      onPointerUp={(event) => {
        event.currentTarget.blur();
      }}
    >
      <span
        className="lyra-agent-project-tree-icon-slot has-twist"
        aria-hidden="true"
      >
        <span className="lyra-agent-project-tree-entry-icon">
          <Folder size={13} />
        </span>
        <span className="lyra-agent-project-tree-twist">
          {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
        </span>
      </span>
      <span className="lyra-app-sidebar-group-name lyra-agent-history-project-group-name">{group.name}</span>
    </AppButton>
    {canCreateSession ? (
      <AppIconButton
        className="lyra-agent-history-project-group-new"
        aria-label={t("header.newSession")}
        title={t("header.newSession")}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onCreateSession();
          event.currentTarget.blur();
        }}
      >
        <Plus size={14} aria-hidden="true" />
      </AppIconButton>
    ) : null}
  </div>
);

const BrowserHistoryRow = ({
  entry,
  labels,
  selected,
  onPreview,
  onOpen
}: {
  readonly entry: BrowserHistoryEntry;
  readonly labels: AgentSessionHistorySurfaceProps["labels"];
  readonly selected: boolean;
  readonly onPreview: (entry: BrowserHistoryEntry) => void;
  readonly onOpen: (entry: BrowserHistoryEntry) => void;
}) => {
  const handleActivate = () => {
    onPreview(entry);
  };

  return (
    <AppObjectRow
      as="div"
      role="button"
      tabIndex={0}
      aria-label={`${labels.categoryBrowserHistory}: ${entry.title}`}
      className={
        [
          "lyra-app-sidebar-row",
          "lyra-agent-history-row",
          "lyra-agent-history-web-row",
          selected ? "lyra-app-sidebar-row-selected lyra-agent-history-row-selected" : ""
        ].filter(Boolean).join(" ")
      }
      active={selected}
      onClick={handleActivate}
      onKeyDown={(event) => {
        if (isRowActivationKey(event)) {
          event.preventDefault();
          handleActivate();
        }
      }}
      icon={<BrowserHistoryFavicon entry={entry} />}
      title={<span title={entry.title}>{entry.title}</span>}
      actions={(
        <AppIconButton
          className="lyra-app-sidebar-row-action lyra-agent-history-row-action"
          aria-label={`${labels.openBrowserHistoryEntry}: ${entry.url}`}
          title={labels.openBrowserHistoryEntry}
          onClick={() => onOpen(entry)}
        >
          <ExternalLink size={14} aria-hidden="true" />
        </AppIconButton>
      )}
    />
  );
};

const BrowserHistoryPreviewPane = ({
  entry,
  labels,
  previewPageId,
  handlePreviewHostRef
}: {
  readonly entry: BrowserHistoryEntry | null;
  readonly labels: AgentSessionHistorySurfaceProps["labels"];
  readonly previewPageId?: string;
  readonly handlePreviewHostRef: (element: HTMLElement | null) => void;
}) => {
  if (entry === null) {
    return (
      <aside className="lyra-agent-history-preview" aria-label={labels.categoryBrowserHistory}>
        <AppEmptyState
          className="lyra-agent-history-preview-empty"
          title={labels.browserHistoryEmptyTitle}
        />
      </aside>
    );
  }

  return (
    <aside className="lyra-agent-history-preview" aria-label={labels.categoryBrowserHistory}>
      <div
        ref={handlePreviewHostRef}
        className="lyra-agent-history-web-page-host"
        aria-label={entry.title}
        data-browser-page-host="true"
        data-tab-id={previewPageId}
      />
    </aside>
  );
};

export const AgentSessionHistorySurface = ({
  desktopApi,
  refreshRequestKey = 0,
  onSessionDeleted,
  onCreateProjectSession,
  openDialog,
  onOpenSession,
  onOpenBrowserHistoryEntry,
  onBrowserHistoryPreviewChange,
  onBrowserHistoryPreviewHostChange,
  query = "",
  locateRequest = null,
  browserHistory = [],
  ...props
}: AgentSessionHistorySurfaceProps) => {
  const pageId = props.browserHistoryPreviewPageId;
  const handlePreviewHostRef = useCallback((element: HTMLElement | null) => {
    if (pageId !== undefined) onBrowserHistoryPreviewHostChange?.(pageId, element);
  }, [pageId, onBrowserHistoryPreviewHostChange]);
  const data = useSessionHistoryData(
    desktopApi, props.labels.runtimeUnavailable, refreshRequestKey, onSessionDeleted, sessionDisplayTitle
  );
  const dialogs = useSessionHistoryDialogs(props.labels, openDialog, sessionDisplayTitle, data);
  const [category, setCategory] = useState<AgentSessionHistoryCategory>("sessions");
  const lists = useSessionHistoryLists(
    data.state.sessions, browserHistory, category, query, props.labels.groupRecent, data.reconcilePreview
  );
  useSessionHistoryLocate(locateRequest, setCategory, data.previewSession, lists.setSelectedBrowserHistoryEntryId);
  useBrowserHistoryPreview(
    props.browserHistoryPreviewPageId,
    category === "browser-history" ? lists.selectedBrowserHistoryEntry : null,
    onBrowserHistoryPreviewChange
  );
  const contextMenu = useContextMenuModel();
  const { labels } = props;
  const { operationSessionId, toggleArchived, toggleSaved } = data;
  const { openRenameDialog } = dialogs;
  const openSessionContextMenu = useCallback((
    event: MouseEvent<HTMLElement>,
    session: AgentSessionSummary
  ): void => {
    const disabled = operationSessionId === session.id;
    contextMenu.openMenu({
      anchorX: event.clientX,
      anchorY: event.clientY,
      items: [
        {
          id: "save",
          label: session.saved ? labels.unsaved : labels.saved,
          icon: session.saved ? <StarOff size={14} aria-hidden="true" /> : <Star size={14} aria-hidden="true" />,
          disabled,
          onSelect: () => toggleSaved(session)
        },
        {
          id: "archive",
          label: session.archived ? labels.unarchive : labels.archive,
          icon: <Archive size={14} aria-hidden="true" />,
          disabled,
          onSelect: () => toggleArchived(session)
        },
        {
          id: "rename",
          label: labels.rename,
          icon: <Pencil size={14} aria-hidden="true" />,
          disabled,
          onSelect: () => openRenameDialog(session)
        }
      ]
    });
  }, [
    contextMenu,
    labels.archive,
    labels.rename,
    labels.saved,
    labels.unarchive,
    labels.unsaved,
    openRenameDialog,
    operationSessionId,
    toggleArchived,
    toggleSaved
  ]);

  return (
    <AgentSessionHistoryContent
      {...props}
      onOpenSession={(id) => void onOpenSession(id)}
      onOpenBrowserHistoryEntry={(entry) => void onOpenBrowserHistoryEntry?.(entry)}
      openDeleteDialog={dialogs.openDeleteDialog}
      menu={(
        <ContextMenuHost
          state={contextMenu.state}
          onClose={contextMenu.closeMenu}
          onSelectItem={contextMenu.selectItem}
        />
      )}
      openSessionContextMenu={openSessionContextMenu}
      handlePreviewHostRef={handlePreviewHostRef}
      data={{
        loading: data.loading,
        errorMessage: data.errorMessage,
        previewLoading: data.openingSessionId !== null && data.preview.sessionId === data.openingSessionId,
        preview: data.preview,
        getSessionRowStatus: (session) => ({
          ...data.getSessionRowStatus(session),
          active: props.activeSessionId === session.id,
          selected: data.preview.sessionId === session.id,
          opening: data.openingSessionId === session.id,
          busy: operationSessionId === session.id
        })
      }}
      onToggleSaved={(session) => void toggleSaved(session)}
      onPreviewSession={(id) => void data.previewSession(id)}
      lists={lists}
      getCreateProjectSession={(groupId) =>
        onCreateProjectSession === undefined || groupId === RECENT_SESSION_GROUP_ID
          ? undefined
          : () => void onCreateProjectSession(groupId)
      }
      category={category}
      setCategory={setCategory}
      browserHistoryCount={browserHistory.length}
    />
  );
};

const AgentSessionHistoryContent = ({
  data,
  onToggleSaved,
  onPreviewSession,
  labels,
  lists,
  category,
  setCategory,
  browserHistoryCount,
  browserHistoryPreviewPageId,
  handlePreviewHostRef,
  onOpenSession,
  getCreateProjectSession,
  onOpenBrowserHistoryEntry,
  menu,
  openSessionContextMenu,
  openDeleteDialog
}: Omit<AgentSessionHistorySurfaceProps, "desktopApi" | "refreshRequestKey" | "onSessionDeleted" | "openDialog" | "query" | "locateRequest" | "browserHistory" | "onBrowserHistoryPreviewChange" | "onBrowserHistoryPreviewHostChange" | "onOpenSession" | "onOpenBrowserHistoryEntry"> &
  Pick<ReturnType<typeof useSessionHistoryDialogs>, "openDeleteDialog"> & {
    readonly menu: JSX.Element;
    readonly getCreateProjectSession: (groupId: string) => (() => void) | undefined;
    readonly openSessionContextMenu: (event: MouseEvent<HTMLElement>, session: AgentSessionSummary) => void;
    readonly data: Pick<ReturnType<typeof useSessionHistoryData>,
      "loading" | "errorMessage" | "preview"
    > & {
      readonly previewLoading: boolean;
      readonly getSessionRowStatus: (session: AgentSessionSummary) =>
        ReturnType<ReturnType<typeof useSessionHistoryData>["getSessionRowStatus"]> & {
          readonly active: boolean;
          readonly selected: boolean;
          readonly opening: boolean;
          readonly busy: boolean;
        };
    };
    readonly onToggleSaved: (session: AgentSessionSummary) => void;
    readonly onPreviewSession: (id: string) => void;
    readonly lists: ReturnType<typeof useSessionHistoryLists>;
    readonly category: AgentSessionHistoryCategory;
    readonly setCategory: (category: AgentSessionHistoryCategory) => void;
    readonly browserHistoryCount: number;
    readonly handlePreviewHostRef: (element: HTMLElement | null) => void;
    readonly onOpenSession: (id: string) => void;
    readonly onOpenBrowserHistoryEntry: (entry: BrowserHistoryEntry) => void;
  }) => {
  const { loading, errorMessage, previewLoading, preview,
    getSessionRowStatus } = data;
  const [collapsedProjectGroupIds, setCollapsedProjectGroupIds] = useState<ReadonlySet<string>>(() => new Set());

  const {
    categorySessions, filteredSessions, filteredBrowserHistory, projectSessionGroups,
    selectedBrowserHistoryEntryId, selectedBrowserHistoryEntry, setSelectedBrowserHistoryEntryId
  } = lists;

  const categoryOptions = useMemo(() => [
    {
      id: "sessions" as const,
      label: labels.categorySessions,
      count: categorySessions.sessions.length
    },
    {
      id: "archived-sessions" as const,
      label: labels.categoryArchivedSessions,
      count: categorySessions["archived-sessions"].length
    },
    {
      id: "browser-history" as const,
      label: labels.categoryBrowserHistory,
      count: browserHistoryCount
    }
  ], [
    browserHistoryCount,
    categorySessions,
    labels.categoryArchivedSessions,
    labels.categoryBrowserHistory,
    labels.categorySessions
  ]);

  useWorkbenchTitlebarContribution(useMemo(() => ({
    ariaLabel: labels.categoryFilter,
    controls: (
      <div
        className="lyra-titlebar-context-group lyra-history-titlebar-categories"
        aria-label={labels.categoryFilter}
      >
        {categoryOptions.map((option) => (
          <AppToolbarButton
            key={option.id}
            type="button"
            className={
              category === option.id
                ? "lyra-titlebar-context-text-button lyra-titlebar-context-button-active lyra-history-titlebar-category"
                : "lyra-titlebar-context-text-button lyra-history-titlebar-category"
            }
            active={category === option.id}
            aria-pressed={category === option.id}
            onClick={() => setCategory(option.id)}
          >
            <span>{option.label}</span>
            <span className="lyra-history-titlebar-category-count">{option.count}</span>
          </AppToolbarButton>
        ))}
      </div>
    )
  }), [category, categoryOptions, labels.categoryFilter]));

  const toggleProjectGroup = useCallback((groupId: string): void => {
    setCollapsedProjectGroupIds((current) => {
      const next = new Set(current);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  }, []);

  const isBrowserHistoryCategory = category === "browser-history";

  const renderSessionRow = (session: AgentSessionSummary) => {
    return (
    <SessionRow
      key={session.id}
      session={session}
      labels={labels}
      {...getSessionRowStatus(session)}
      onPreview={onPreviewSession}
      onOpen={(sessionId) => {
        void onOpenSession(sessionId);
      }}
      onContextMenu={openSessionContextMenu}
      onToggleSaved={onToggleSaved}
      onDelete={openDeleteDialog}
    />
    );
  };


  const isLoading = !isBrowserHistoryCategory && loading;
  const hasRows = isBrowserHistoryCategory
    ? filteredBrowserHistory.length > 0
    : filteredSessions.length > 0;
  const emptyTitle = isBrowserHistoryCategory
    ? labels.browserHistoryEmptyTitle
    : labels.emptyTitle;
  return (
    <>
      {menu}
      <section className="lyra-agent-history" aria-label={labels.title}>
      {errorMessage === null ? null : (
        <AppStatusMessage className="lyra-agent-history-error" role="status" tone="error">
          <strong>{labels.errorTitle}</strong>
          <span>{errorMessage}</span>
        </AppStatusMessage>
      )}

      <section className="lyra-app-sidebar-split lyra-agent-history-split">
        <section className="lyra-app-sidebar-nav lyra-agent-history-list" aria-busy={isLoading}>
          <div className="lyra-app-sidebar-nav-list lyra-agent-history-list-content">
            {isLoading ? (
              <AppLoadingState className="lyra-agent-history-state" title={labels.loading} />
            ) : hasRows === false ? (
              <AppEmptyState
                className="lyra-agent-history-state"
                title={emptyTitle}
              />
            ) : isBrowserHistoryCategory ? (
              <div className="lyra-agent-history-group-list">
                {filteredBrowserHistory.map((entry) => (
                  <BrowserHistoryRow
                    key={entry.id}
                    entry={entry}
                    labels={labels}
                    selected={selectedBrowserHistoryEntryId === entry.id}
                    onPreview={(nextEntry) => setSelectedBrowserHistoryEntryId(nextEntry.id)}
                    onOpen={onOpenBrowserHistoryEntry}
                  />
                ))}
              </div>
            ) : category === "sessions" ? (
              <div className="lyra-agent-history-group-list">
                {projectSessionGroups.map((group) => {
                  const collapsed = collapsedProjectGroupIds.has(group.id);
                  const createSession = getCreateProjectSession(group.id);
                  return (
                    <section
                      key={group.id}
                      className="lyra-agent-history-project-group"
                    >
                      <ProjectGroupHeader
                        group={group}
                        collapsed={collapsed}
                        canCreateSession={createSession !== undefined}
                        onToggle={() => toggleProjectGroup(group.id)}
                        onCreateSession={() => {
                          createSession?.();
                        }}
                      />
                      {collapsed ? null : (
                        <div className="lyra-agent-history-project-group-sessions">
                          {group.sessions.map(renderSessionRow)}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="lyra-agent-history-group-list">
                {filteredSessions.map(renderSessionRow)}
              </div>
            )}
          </div>
        </section>
        {isBrowserHistoryCategory ? (
          <BrowserHistoryPreviewPane
            entry={selectedBrowserHistoryEntry}
            labels={labels}
            {...(browserHistoryPreviewPageId === undefined
              ? {}
              : { previewPageId: browserHistoryPreviewPageId })}
            handlePreviewHostRef={handlePreviewHostRef}
          />
        ) : (
          <AgentSessionPreviewPane
            snapshot={preview.snapshot}
            labels={labels}
            loading={previewLoading}
          />
        )}
      </section>
      </section>
    </>
  );
};
