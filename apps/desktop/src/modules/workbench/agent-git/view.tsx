import { useAgentGit } from "./use-agent-git";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  GitBranch,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw
} from "@lyra/icons";

import {
  AppEmptyState,
  AppErrorState,
  AppIconButton,
  AppLoadingState,
  AppObjectRow,
  AppStatusMessage,
  AppToolbarButton
} from "@renderer/ui/components";
import type {
  AgentGitChangedFile,
} from "../../../shared/desktop-bridge";
import { VirtualizedDiffView } from "../ai-panel/lyra-agents/features/tools/VirtualizedDiffView";
import {
  PROJECT_TREE_ROW_HEIGHT_PX,
  PROJECT_TREE_ROW_OVERSCAN,
  windowFixedRows
} from "../agent-project-tree/visible-rows";
import { ContextMenuHost, useContextMenuModel } from "../context-menu";
import { useWorkbenchTitlebarContribution } from "../shell/titlebar-context";
import type {
  AgentGitLabels,
  AgentGitSurfaceProps
} from "./types";

const joinClassNames = (...values: Array<string | false | null | undefined>): string =>
  values.filter((value): value is string => typeof value === "string" && value.length > 0).join(" ");

const statusLabel = (status: AgentGitChangedFile["status"]): string => {
  switch (status) {
    case "added":
      return "A";
    case "copied":
      return "C";
    case "deleted":
      return "D";
    case "renamed":
      return "R";
    case "typeChanged":
      return "T";
    case "untracked":
      return "U";
    case "conflicted":
      return "!";
    case "modified":
    default:
      return "M";
  }
};

const splitGitPath = (
  path: string
): { readonly name: string; readonly directory: string } => {
  const normalized = path.replaceAll("\\", "/");
  const slash = normalized.lastIndexOf("/");
  if (slash === -1) {
    return { name: normalized, directory: "" };
  }
  return {
    name: normalized.slice(slash + 1),
    directory: normalized.slice(0, slash)
  };
};

const AgentGitTitlebarBridge = ({
  labels,
  branchName,
  repositorySummary,
  trackingSummary,
  title,
  selectedPath,
  onRefresh
}: {
  readonly labels: AgentGitLabels;
  readonly branchName: string | null;
  readonly repositorySummary: string | null;
  readonly trackingSummary: string | null;
  readonly title: string;
  readonly selectedPath: string | null;
  readonly onRefresh: () => void;
}) => {
  const contribution = useMemo(
    () => ({
      ariaLabel: labels.title,
      leading: (
        <span className="lyra-titlebar-context-text" title={title}>
          <GitBranch size={12} aria-hidden="true" />
          <span>{branchName ?? title}</span>
        </span>
      ),
      meta: repositorySummary !== null ? (
        <>
          <span className="lyra-titlebar-context-text">
            {repositorySummary}
          </span>
          {trackingSummary !== null ? (
            <span className="lyra-titlebar-context-text">
              {trackingSummary}
            </span>
          ) : null}
          {selectedPath === null ? null : (
            <span className="lyra-titlebar-context-text" title={selectedPath}>
              {selectedPath}
            </span>
          )}
        </>
      ) : undefined,
      controls: (
        <AppToolbarButton
          type="button"
          className="lyra-titlebar-context-icon-button"
          aria-label={labels.refresh}
          title={labels.refresh}
          onClick={onRefresh}
        >
          <RefreshCw size={14} />
        </AppToolbarButton>
      )
    }),
    [branchName, labels, onRefresh, repositorySummary, selectedPath, title, trackingSummary]
  );
  useWorkbenchTitlebarContribution(contribution);
  return null;
};

const GIT_LIST_VIEWPORT_FALLBACK_PX = 600;

const GitFileRow = memo(({
  file,
  labels,
  selected,
  busy,
  onSelect,
  onStage,
  canStage,
  canUnstage,
  onUnstage,
  onDiscard,
  onContextMenu
}: {
  readonly file: AgentGitChangedFile;
  readonly labels: AgentGitLabels;
  readonly selected: boolean;
  readonly busy: boolean;
  readonly onSelect: (file: AgentGitChangedFile) => void;
  readonly onStage: (file: AgentGitChangedFile) => void;
  readonly canStage: boolean;
  readonly canUnstage: boolean;
  readonly onUnstage: (file: AgentGitChangedFile) => void;
  readonly onDiscard: (file: AgentGitChangedFile) => void;
  readonly onContextMenu: (file: AgentGitChangedFile, anchorX: number, anchorY: number) => void;
}) => {
  const { name, directory } = splitGitPath(file.path);
  return (
    <AppObjectRow
      as="div"
      role="button"
      tabIndex={0}
      className={joinClassNames(
        "lyra-app-sidebar-row",
        "lyra-agent-git-row",
        selected && "lyra-app-sidebar-row-selected lyra-agent-git-row-selected"
      )}
      active={selected}
      icon={(
        <span className={joinClassNames("lyra-agent-git-status", `lyra-agent-git-status-${file.status}`)}>
          {statusLabel(file.status)}
        </span>
      )}
      title={(
        <span className="lyra-agent-git-name" title={file.path}>
          {name}
        </span>
      )}
      meta={directory.length === 0 ? undefined : (
        <span className="lyra-agent-git-dir" title={file.path}>
          {directory}
        </span>
      )}
      aria-label={file.path}
      actions={(
        <>
          {canStage ? (
            <AppIconButton
              className="lyra-app-sidebar-row-action lyra-agent-git-icon-button"
              aria-label={`${labels.stage}: ${file.path}`}
              title={labels.stage}
              disabled={busy}
              onClick={() => onStage(file)}
            >
              <Plus size={14} aria-hidden="true" />
            </AppIconButton>
          ) : null}
          {canUnstage ? (
            <AppIconButton
              className="lyra-app-sidebar-row-action lyra-agent-git-icon-button"
              aria-label={`${labels.unstage}: ${file.path}`}
              title={labels.unstage}
              disabled={busy}
              onClick={() => onUnstage(file)}
            >
              <Minus size={14} aria-hidden="true" />
            </AppIconButton>
          ) : null}
          <AppIconButton
            className="lyra-app-sidebar-row-action lyra-agent-git-icon-button"
            tone="danger"
            aria-label={`${labels.discard}: ${file.path}`}
            title={labels.discard}
            disabled={busy}
            onClick={() => onDiscard(file)}
          >
            <RotateCcw size={14} aria-hidden="true" />
          </AppIconButton>
        </>
      )}
      onClick={() => onSelect(file)}
      onContextMenu={(event) => {
        event.preventDefault();
        onContextMenu(file, event.clientX, event.clientY);
      }}
    />
  );
});
GitFileRow.displayName = "GitFileRow";

const DiffPane = ({
  labels,
  preview
}: {
  readonly labels: AgentGitLabels;
  readonly preview: ReturnType<typeof useAgentGit>["preview"];
}) => {
  if (preview.kind === "empty") {
    return (
      <AppEmptyState
        className="lyra-agent-git-empty"
        title={labels.selectFileTitle}
      />
    );
  }
  if (preview.kind === "loading") {
    return <AppLoadingState className="lyra-agent-git-diff-state" title={labels.loading} />;
  }
  if (preview.kind === "error") {
    return <AppErrorState className="lyra-agent-git-diff-state" title={preview.message} />;
  }
  if (preview.kind === "binary") {
    return <AppEmptyState className="lyra-agent-git-diff-state" title={labels.binaryDiff} />;
  }
  if (preview.kind !== "patch") {
    return <AppEmptyState className="lyra-agent-git-diff-state" title={labels.noDiff} />;
  }
  return (
    <section className="lyra-agent-git-diff" aria-label={preview.path}>
      <VirtualizedDiffView fill hunks={preview.hunks} />
    </section>
  );
};

export const AgentGitSurface = ({
  desktopApi,
  labels,
  rootPath,
  title
}: AgentGitSurfaceProps) => {
  const git = useAgentGit(
    { desktopApi, labels, rootPath }, (message) => window.confirm(message)
  );
  return <AgentGitContent labels={labels} title={title} rootPath={rootPath} git={git} />;
};

const AgentGitContent = ({ labels, title, rootPath, git }: Pick<AgentGitSurfaceProps, "labels" | "title" | "rootPath"> & {
  readonly git: ReturnType<typeof useAgentGit>;
}) => {
  const contextMenu = useContextMenuModel();
  const { entries, sidebar, refreshError, preview, busyPath, selectedPath, onSelectFile, onStageFile, onUnstageFile, onDiscardFile, fileMenuItems, onRefresh } = git;
  const [viewport, setViewport] = useState({
    height: GIT_LIST_VIEWPORT_FALLBACK_PX,
    start: 0
  });
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = listRef.current;
    if (element === null) {
      return undefined;
    }
    const update = (): void => {
      const height = element.clientHeight;
      const start = height <= 0
        ? 0
        : Math.max(
          0,
          Math.floor(element.scrollTop / PROJECT_TREE_ROW_HEIGHT_PX) - PROJECT_TREE_ROW_OVERSCAN
        );
      setViewport((current) => {
        if (current.height === height && current.start === start) {
          return current;
        }
        return { height: height > 0 ? height : GIT_LIST_VIEWPORT_FALLBACK_PX, start };
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    element.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", update);
    };
  }, [rootPath, entries.length, sidebar.kind]);

  const openFileMenu = useCallback((file: AgentGitChangedFile, anchorX: number, anchorY: number): void => {
    contextMenu.openMenu({ anchorX, anchorY, items: fileMenuItems(file) });
  }, [contextMenu, fileMenuItems]);

  const windowed = useMemo(
    () => windowFixedRows({
      rows: entries,
      viewportHeight: viewport.height,
      start: viewport.start
    }),
    [entries, viewport.height, viewport.start]
  );
  const fileRows = windowed.rows.map((file) => (
    <GitFileRow
      key={file.path}
      file={file}
      labels={labels}
      selected={selectedPath === file.path}
      busy={busyPath === file.path}
      onSelect={onSelectFile}
      onStage={onStageFile}
      canStage={git.canStageFile(file)}
      canUnstage={git.canUnstageFile(file)}
      onUnstage={onUnstageFile}
      onDiscard={onDiscardFile}
      onContextMenu={openFileMenu}
    />
  ));
  const listBody = windowed.virtualized ? (
    <div
      className="lyra-agent-git-virtual"
      style={{ height: windowed.totalHeight } as CSSProperties}
    >
      <div
        className="lyra-agent-git-virtual-window"
        style={{ transform: `translateY(${windowed.offsetY}px)` } as CSSProperties}
      >
        {fileRows}
      </div>
    </div>
  ) : fileRows;

  return (
    <section className="lyra-app-sidebar-split lyra-agent-git-surface" aria-label={labels.title}>
      <ContextMenuHost
        state={contextMenu.state}
        onClose={contextMenu.closeMenu}
        onSelectItem={contextMenu.selectItem}
      />
      <AgentGitTitlebarBridge
        labels={labels}
        branchName={git.branchName}
        repositorySummary={git.repositorySummary}
        trackingSummary={git.trackingSummary}
        title={title}
        selectedPath={selectedPath}
        onRefresh={onRefresh}
      />
      <aside className="lyra-agent-git-sidebar">
        {sidebar.kind === "loading" ? (
          <AppLoadingState
            className="lyra-agent-git-empty lyra-agent-git-empty-sidebar"
            title={labels.loading}
          />
        ) : sidebar.kind === "error" ? (
          <AppErrorState
            className="lyra-agent-git-empty lyra-agent-git-empty-sidebar"
            title={sidebar.title}
          />
        ) : sidebar.kind === "notRepository" ? (
          <AppErrorState
            className="lyra-agent-git-empty lyra-agent-git-empty-sidebar"
            title={labels.notRepositoryTitle}
            description={sidebar.description}
          />
        ) : sidebar.kind === "empty" ? (
          <AppEmptyState
            className="lyra-agent-git-empty lyra-agent-git-empty-sidebar"
            title={labels.emptyTitle}
          />
        ) : (
          <div ref={listRef} className="lyra-agent-git-list" aria-label={labels.changes}>
            {listBody}
          </div>
        )}
        {refreshError !== null ? (
          <AppStatusMessage className="lyra-agent-git-inline-state" tone="error">
            {refreshError}
          </AppStatusMessage>
        ) : null}
      </aside>
      <main className="lyra-agent-git-main">
        <DiffPane labels={labels} preview={preview} />
      </main>
    </section>
  );
};
