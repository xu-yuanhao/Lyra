import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type DragEvent as ReactDragEvent,
  type MouseEvent,
  type ReactNode
} from "react";
import { ChevronDown, ChevronRight, CircleAlert, FolderOpen, GitBranch, RefreshCw } from "@lyra/icons";

import {
  AppEmptyState,
  AppLoadingState,
  AppObjectRow,
  AppStatusMessage,
  AppToolbarButton
} from "@renderer/ui/components";
import type { FileManagerEntry } from "../../../shared/file-manager";
import { ContextMenuHost, useContextMenuModel } from "../context-menu";
import { FileEditorSurface } from "../file-editor";
import { renderFileManagerEntryIcon } from "../file-manager";
import {
  clearFileManagerEntryDragPayload,
  writeFileManagerEntryDragPayload
} from "../file-manager/drag-transfer";
import { FilePreviewModeButton } from "../file-preview/view-mode-button";
import { useWorkspaceProblemsActive } from "../bottom-aux/problems";
import { useEditorChromeVisible } from "../file-preview/use-region-active";
import { OfficeViewerSurface } from "../office-viewer/surface";
import { SqliteViewerSurface } from "../sqlite-viewer/surface";
import { officeTitleFromPath } from "../../../shared/office-documents";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { useWorkbenchTitlebarContribution } from "../shell/titlebar-context";
import { useProjectTreeDirectories } from "./use-project-tree-directories";
import { useProjectTreeFileActions } from "./use-project-tree-file-actions";
import { useAgentProjectTreeContextMenu } from "./context-menu";
import { AgentProjectTreeEditorTabStrip } from "./editor-tab-strip";
import { useProjectTreeEditor } from "./use-project-tree-editor";
import type { AgentProjectTreeSurfaceProps } from "./types";
import {
  flattenVisibleRows,
  PROJECT_TREE_ROW_HEIGHT_PX,
  PROJECT_TREE_ROW_OVERSCAN,
  windowFixedRows,
  windowVisibleRows,
  type VisibleTreeRow
} from "./visible-rows";
import {
  flattenFileSearchRows,
  toggleProjectTreeFileSearchGroup,
  useProjectTreeFileSearch,
  type ProjectTreeSearchRow
} from "./file-search";

const ImageViewerSurfaceLazy = lazy(async () => {
  const module = await import("../image-viewer/view");
  return { default: module.ImageViewerSurface };
});

export { applyPatchToEntries, isHydrationOnlyDirectoryPatch } from "./use-project-tree-directories";

const indentStyle = (depth: number, extra: "8" | "24"): { readonly paddingLeft: string } => ({
  paddingLeft: `calc(var(--lyra-unit-8) * ${Math.max(depth, 0)} + var(--lyra-unit-${extra}))`
});

const renderTreeIconSlot = (icon: ReactNode, twist?: ReactNode): ReactNode => (
  <span className={`lyra-agent-project-tree-icon-slot${twist === undefined ? "" : " has-twist"}`} aria-hidden="true">
    <span className="lyra-agent-project-tree-entry-icon">{icon}</span>
    {twist === undefined ? null : (
      <span className="lyra-agent-project-tree-twist">{twist}</span>
    )}
  </span>
);

const AgentProjectTreeTitlebarBridge = ({
  labels,
  title,
  filePath,
  onOpenGitPanel,
  onOpenProblems,
  problemsActive,
  onRefresh
}: {
  readonly labels: AgentProjectTreeSurfaceProps["labels"];
  readonly title: string;
  readonly filePath: string | null;
  readonly onOpenGitPanel?: () => void;
  readonly onOpenProblems?: () => void;
  readonly problemsActive?: boolean;
  readonly onRefresh: () => void;
}) => {
  const problemsLabel = labels.openProblems ?? "Problems";
  const contribution = useMemo(
    () => ({
      ariaLabel: labels.title,
      leading: (
        <span className="lyra-titlebar-context-text" title={title}>
          <FolderOpen size={12} aria-hidden="true" />
          <span>{title}</span>
        </span>
      ),
      controls: (
        <>
          <FilePreviewModeButton filePath={filePath} />
          {onOpenGitPanel === undefined ? null : (
            <AppToolbarButton
              type="button"
              className="lyra-titlebar-context-icon-button"
              aria-label={labels.openSourceControl}
              title={labels.openSourceControl}
              onClick={onOpenGitPanel}
            >
              <GitBranch size={14} />
            </AppToolbarButton>
          )}
          {onOpenProblems === undefined ? null : (
            <AppToolbarButton
              type="button"
              className={
                problemsActive
                  ? "lyra-titlebar-context-icon-button lyra-titlebar-problems-active"
                  : "lyra-titlebar-context-icon-button"
              }
              aria-label={problemsLabel}
              title={problemsLabel}
              onClick={onOpenProblems}
            >
              <CircleAlert size={14} />
            </AppToolbarButton>
          )}
          <AppToolbarButton
            type="button"
            className="lyra-titlebar-context-icon-button"
            aria-label={labels.refresh}
            title={labels.refresh}
            onClick={onRefresh}
          >
            <RefreshCw size={14} />
          </AppToolbarButton>
        </>
      )
    }),
    [
      filePath,
      labels.openSourceControl,
      labels.refresh,
      labels.title,
      onOpenGitPanel,
      onOpenProblems,
      onRefresh,
      problemsActive,
      problemsLabel,
      title
    ]
  );
  useWorkbenchTitlebarContribution(contribution);
  return null;
};

let treeDragPreview: HTMLElement | null = null;

const clearTreeDragPreview = (): void => {
  treeDragPreview?.remove();
  treeDragPreview = null;
};

const startTreeEntryDrag = (
  event: ReactDragEvent<HTMLButtonElement>,
  entry: { readonly name: string; readonly kind: "file" | "directory"; readonly path: string }
): void => {
  clearTreeDragPreview();
  const preview = event.currentTarget.ownerDocument.createElement("div");
  preview.className = "lyra-file-manager-drag-preview";
  preview.textContent = entry.name;
  event.currentTarget.ownerDocument.body.append(preview);
  treeDragPreview = preview;
  event.dataTransfer.setDragImage(preview, 14, 12);
  writeFileManagerEntryDragPayload(event.dataTransfer, {
    name: entry.name,
    kind: entry.kind,
    source: "directory",
    path: entry.path
  });
};

const endTreeEntryDrag = (): void => {
  clearTreeDragPreview();
  clearFileManagerEntryDragPayload();
};

type TreeEntryRowProps = {
  readonly entry: FileManagerEntry;
  readonly depth: number;
  readonly expanded: boolean;
  readonly selected: boolean;
  readonly onToggleDirectory: (path: string) => void;
  readonly onOpenFile: (path: string, options?: { readonly pinned?: boolean }) => void;
  readonly onContextMenu: (event: MouseEvent<HTMLElement>, path: string, kind: "file" | "directory") => void;
};

const TreeEntryRow = memo(({
  entry,
  depth,
  expanded,
  selected,
  onToggleDirectory,
  onOpenFile,
  onContextMenu
}: TreeEntryRowProps) => (
  <AppObjectRow
    className="lyra-app-sidebar-row lyra-agent-project-tree-row"
    active={selected}
    style={indentStyle(depth, "8")}
    aria-expanded={entry.kind === "directory" ? expanded : undefined}
    aria-label={entry.path}
    icon={renderTreeIconSlot(
      renderFileManagerEntryIcon(entry),
      entry.kind === "directory"
        ? expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />
        : undefined
    )}
    title={(
      <span className="lyra-agent-project-tree-name" title={entry.name}>{entry.name}</span>
    )}
    data-lyra-allow-web-drag="true"
    draggable
    onDragStart={(event) => {
      startTreeEntryDrag(event, entry);
    }}
    onDragEnd={endTreeEntryDrag}
    onClick={(event) => {
      if (entry.kind === "directory") {
        onToggleDirectory(entry.path);
        return;
      }
      onOpenFile(entry.path, {
        pinned: event.metaKey || event.ctrlKey || event.button === 1
      });
    }}
    onDoubleClick={() => {
      if (entry.kind === "file") {
        onOpenFile(entry.path, { pinned: true });
      }
    }}
    onAuxClick={(event) => {
      if (entry.kind !== "file" || event.button !== 1) {
        return;
      }
      event.preventDefault();
      onOpenFile(entry.path, { pinned: true });
    }}
    onContextMenu={(event) => {
      onContextMenu(event, entry.path, entry.kind);
    }}
  />
));

const SearchFileRow = memo(({
  row,
  onToggle
}: {
  readonly row: Extract<ProjectTreeSearchRow, { kind: "file" }>;
  readonly onToggle: (filePath: string) => void;
}) => (
  <AppObjectRow
    className="lyra-app-sidebar-row lyra-agent-project-tree-row"
    style={indentStyle(1, "8")}
    aria-expanded={row.expanded}
    aria-label={row.filePath}
    icon={renderTreeIconSlot(
      renderFileManagerEntryIcon(row.entry),
      row.expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />
    )}
    title={(
      <span className="lyra-agent-project-tree-name" title={row.relativePath}>{row.relativePath}</span>
    )}
    data-lyra-allow-web-drag="true"
    draggable
    onDragStart={(event) => {
      startTreeEntryDrag(event, row.entry);
    }}
    onDragEnd={endTreeEntryDrag}
    onClick={() => {
      onToggle(row.filePath);
    }}
  />
));

const SearchHitRow = memo(({
  hit,
  onOpen
}: {
  readonly hit: Extract<ProjectTreeSearchRow, { kind: "hit" }>["hit"];
  readonly onOpen: (filePath: string, line: number, column: number) => void;
}) => (
  <AppObjectRow
    className="lyra-app-sidebar-row lyra-agent-project-tree-row lyra-agent-project-tree-search-hit"
    style={indentStyle(1, "8")}
    aria-label={`${hit.filePath}:${hit.line}`}
    icon={<span className="lyra-agent-project-tree-search-line">{hit.line}</span>}
    title={(
      <span className="lyra-agent-project-tree-name" title={hit.preview}>{hit.preview}</span>
    )}
    onClick={() => {
      onOpen(hit.filePath, hit.line, hit.column);
    }}
  />
));

const renderStatusRow = (
  row: Exclude<VisibleTreeRow, { kind: "entry" }>,
  labels: AgentProjectTreeSurfaceProps["labels"]
): ReactNode => {
  if (row.kind === "loading") {
    return (
      <AppLoadingState
        className="lyra-agent-project-tree-inline-state"
        align="start"
        density="compact"
        title={labels.loading}
        style={indentStyle(row.depth, "8")}
      />
    );
  }
  if (row.kind === "error") {
    return (
      <AppStatusMessage
        className="lyra-agent-project-tree-inline-state"
        tone="error"
        style={indentStyle(row.depth, "8")}
      >
        {row.errorMessage}
      </AppStatusMessage>
    );
  }
  return (
    <AppEmptyState
      className="lyra-agent-project-tree-inline-state"
      align="start"
      density="compact"
      title={labels.emptyDirectory}
      style={indentStyle(row.depth, "8")}
    />
  );
};

const AgentProjectTreeEditorPane = memo(({
  editorInstanceId,
  editorTabs,
  emptyTitle,
  content,
  onActivate,
  onClose,
  onPin
}: {
  readonly editorInstanceId: string | null;
  readonly editorTabs: AgentProjectTreeSurfaceProps["state"]["editorTabs"];
  readonly emptyTitle: string;
  readonly content: ReactNode;
  readonly onActivate: (id: string) => void;
  readonly onClose: (id: string) => void;
  readonly onPin: (id: string) => void;
}) => {
  const paneRef = useRef<HTMLElement | null>(null);
  const chromeVisible = useEditorChromeVisible(paneRef);
  return (
    <main ref={paneRef} className="lyra-agent-project-tree-editor">
      {chromeVisible ? (
        <AgentProjectTreeEditorTabStrip
          tabs={editorTabs}
          activeEditorInstanceId={editorInstanceId}
          onActivate={onActivate}
          onClose={onClose}
          onPin={onPin}
        />
      ) : null}
      {content === null ? (
        <AppEmptyState
          className="lyra-agent-project-tree-empty"
          title={emptyTitle}
        />
      ) : (
        <div className="lyra-agent-project-tree-editor-surface-host">
          {content}
        </div>
      )}
    </main>
  );
});

const AgentProjectTreeEditor = ({ state, model, desktopApi, fileEditorModel, fileEditorLabels, imageViewerModel, imageViewerLabels, themeSignature, labels }: AgentProjectTreeSurfaceProps) => {
  const { instanceId, editorInstanceId, editorTabs } = state;
  const editor = useProjectTreeEditor(
    editorTabs, editorInstanceId, fileEditorModel, imageViewerModel, model, instanceId
  );

  const content = editor.kind === "empty" ? null : (
    editor.kind === "sqlite" ? (
    <SqliteViewerSurface key={editor.filePath} desktopApi={desktopApi} filePath={editor.filePath} />
  ) : editor.kind === "office" ? (
    <OfficeViewerSurface desktopApi={desktopApi} filePath={editor.filePath} title={officeTitleFromPath(editor.filePath)} />
  ) : editor.kind === "text" ? (
    <FileEditorSurface
      state={editor.state}
      labels={fileEditorLabels}
      themeSignature={themeSignature}
      model={fileEditorModel}
      surfaceVariant="full"
      controlMode="human_takeover"
      contributeTitlebar={false}
    />
  ) : (
    <Suspense fallback={<AppLoadingState density="compact" title={imageViewerLabels.loading} />}>
      <ImageViewerSurfaceLazy
        state={editor.state}
        labels={imageViewerLabels}
        model={imageViewerModel}
        themeSignature={themeSignature}
        contributeTitlebar={false}
        fileEditorModel={fileEditorModel}
        fileEditorLabels={fileEditorLabels}
      />
    </Suspense>
  )
  );
  return (
    <AgentProjectTreeEditorPane
      editorInstanceId={editorInstanceId}
      editorTabs={editorTabs}
      emptyTitle={labels.selectFileTitle}
      content={content}
      {...editor.actions}
    />
  );
};

const AgentProjectTreeSidebar = ({
  desktopApi,
  labels,
  state,
  model,
  openDialog,
  onOpenFile,
  onOpenTerminal,
  onOpenGitPanel,
  onOpenProblems
}: AgentProjectTreeSurfaceProps) => {
  const [actionError, setActionError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [viewport, setViewport] = useState({ height: 0, start: 0 });
  const listRef = useRef<HTMLDivElement | null>(null);
  const expandedPaths = useMemo(
    () => new Set(state.expandedPaths),
    [state.expandedPaths]
  );
  const fileSearch = useProjectTreeFileSearch(state.instanceId);
  const { directoryStates, directoryStatesRef, loadDirectory } = useProjectTreeDirectories(
    desktopApi, state.rootPath, expandedPaths, refreshKey, labels.unavailable
  );
  useEffect(() => { setActionError(null); }, [loadDirectory, refreshKey, state.rootPath]);
  const problemsActive = useWorkspaceProblemsActive(desktopApi, state.rootPath);

  useEffect(() => {
    const element = listRef.current;
    if (element === null) return undefined;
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
        return { height, start };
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
  }, [state.rootPath]);

  useEffect(() => {
    if (fileSearch === null) {
      return;
    }
    setViewport((current) => (
      current.start === 0 ? current : { ...current, start: 0 }
    ));
    const list = listRef.current;
    if (list !== null) {
      list.scrollTop = 0;
    }
  }, [fileSearch?.query]);

  const onToggleSearchGroup = useCallback((filePath: string): void => {
    toggleProjectTreeFileSearchGroup(state.instanceId, filePath);
  }, [state.instanceId]);


  const onRefresh = useCallback((): void => {
    setRefreshKey((value) => value + 1);
  }, []);

  const contextMenu = useContextMenuModel();
  const fileActions = useProjectTreeFileActions(desktopApi, state.instanceId, model, loadDirectory, setActionError, directoryStatesRef);
  const openEntryContextMenu = useAgentProjectTreeContextMenu({
    ...fileActions,
    labels,
    rootPath: state.rootPath,
    contextMenu,
    ...(openDialog === undefined ? {} : { openDialog }),
    ...(onOpenFile === undefined ? {} : { onOpenFile }),
    ...(onOpenTerminal === undefined ? {} : { onOpenTerminal }),
  });

  const onRowContextMenu = useCallback((
    event: MouseEvent<HTMLElement>,
    path: string,
    kind: "file" | "directory"
  ): void => {
    const name = path === state.rootPath
      ? state.title
      : path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
    openEntryContextMenu(event, { path, name, kind });
  }, [openEntryContextMenu, state.rootPath, state.title]);

  const onOpenSourceControl = useMemo(() => {
    if (onOpenGitPanel === undefined) {
      return undefined;
    }
    return (): void => {
      void onOpenGitPanel({
        sessionId: state.agentSessionId,
        workingDir: state.rootPath
      });
    };
  }, [onOpenGitPanel, state.agentSessionId, state.rootPath]);

  const onOpenProblemsPanel = useMemo(() => {
    if (onOpenProblems === undefined) {
      return undefined;
    }
    return (): void => {
      onOpenProblems({
        instanceId: state.instanceId,
        title: state.title,
        rootPath: state.rootPath
      });
    };
  }, [onOpenProblems, state.instanceId, state.rootPath, state.title]);

  const visibleRows = useMemo(() => {
    if (fileSearch !== null || !expandedPaths.has(state.rootPath)) {
      return [];
    }
    return flattenVisibleRows({
      rootPath: state.rootPath,
      expandedPaths,
      directoryStates
    });
  }, [directoryStates, expandedPaths, fileSearch, state.rootPath]);

  const searchRows = useMemo(
    () => fileSearch === null ? null : flattenFileSearchRows(fileSearch, state.rootPath),
    [fileSearch, state.rootPath]
  );

  const windowed = useMemo(
    () => windowVisibleRows({
      rows: visibleRows,
      viewportHeight: viewport.height,
      start: viewport.start
    }),
    [visibleRows, viewport.height, viewport.start]
  );

  const windowedSearch = useMemo(
    () => searchRows === null
      ? null
      : windowFixedRows({
        rows: searchRows,
        viewportHeight: viewport.height,
        start: viewport.start
      }),
    [searchRows, viewport.height, viewport.start]
  );

  const treeRows = windowed.rows.map((row) => {
    const content = row.kind === "entry"
      ? (
        <TreeEntryRow
          entry={row.entry}
          depth={row.depth}
          expanded={row.entry.kind === "directory" && expandedPaths.has(row.entry.path)}
          selected={row.entry.path === state.selectedFilePath || (
            state.selectedFilePath === null &&
            state.selectedPath === row.entry.path
          )}
          onToggleDirectory={fileActions.toggleDirectory}
          onOpenFile={fileActions.openTreeFile}
          onContextMenu={onRowContextMenu}
        />
      )
      : renderStatusRow(row, labels);
    return (
      <div
        key={row.key}
        className="lyra-agent-project-tree-node"
        style={windowed.virtualized ? { height: "var(--lyra-app-sidebar-row-h)" } : undefined}
      >
        {content}
      </div>
    );
  });

  const searchListRows = windowedSearch === null
    ? []
    : windowedSearch.rows.map((row) => {
      const content = row.kind === "file"
        ? (
          <SearchFileRow row={row} onToggle={onToggleSearchGroup} />
        )
        : row.kind === "hit"
          ? (
            <SearchHitRow hit={row.hit} onOpen={fileActions.openSearchHit} />
          )
          : row.kind === "loading"
            ? (
              <AppLoadingState
                className="lyra-agent-project-tree-inline-state"
                align="start"
                density="compact"
                title={labels.searchSearching ?? labels.loading}
                style={indentStyle(1, "8")}
              />
            )
            : (
              <AppEmptyState
                className="lyra-agent-project-tree-inline-state"
                align="start"
                density="compact"
                title={labels.searchEmpty ?? labels.emptyDirectory}
                style={indentStyle(1, "8")}
              />
            );
      return (
        <div
          key={row.key}
          className="lyra-agent-project-tree-node"
          style={windowedSearch.virtualized ? { height: "var(--lyra-app-sidebar-row-h)" } : undefined}
        >
          {content}
        </div>
      );
    });

  const activeWindow = windowedSearch ?? windowed;
  const activeRows = windowedSearch === null ? treeRows : searchListRows;
  const listBody = activeWindow.virtualized
    ? (
      <div
        className="lyra-agent-project-tree-virtual"
        style={{ height: activeWindow.totalHeight } as CSSProperties}
      >
        <div
          className="lyra-agent-project-tree-virtual-window"
          style={{ transform: `translateY(${activeWindow.offsetY}px)` } as CSSProperties}
        >
          {activeRows}
        </div>
      </div>
    )
    : activeRows;

  return (
    <>
      <ContextMenuHost
        state={contextMenu.state}
        onClose={contextMenu.closeMenu}
        onSelectItem={contextMenu.selectItem}
      />
      <AgentProjectTreeTitlebarBridge
        labels={labels}
        title={state.title}
        filePath={state.selectedFilePath}
        onRefresh={onRefresh}
        {...(onOpenSourceControl === undefined
          ? {}
          : { onOpenGitPanel: onOpenSourceControl })}
        {...(onOpenProblemsPanel === undefined
          ? {}
          : { onOpenProblems: onOpenProblemsPanel, problemsActive })}
      />
      <aside className="lyra-agent-project-tree-sidebar">
        <AppObjectRow
          className="lyra-app-sidebar-row lyra-agent-project-tree-root-row"
          active={state.selectedPath === state.rootPath}
          aria-expanded={fileSearch !== null || expandedPaths.has(state.rootPath)}
          aria-label={state.rootPath}
          icon={renderTreeIconSlot(
            <FolderOpen size={14} aria-hidden="true" />,
            fileSearch !== null || expandedPaths.has(state.rootPath)
              ? <ChevronDown size={13} />
              : <ChevronRight size={13} />
          )}
          title={(
            <span className="lyra-agent-project-tree-name">{state.title}</span>
          )}
          data-lyra-allow-web-drag="true"
          draggable
          onDragStart={(event) => {
            startTreeEntryDrag(event, {
              name: state.title,
              kind: "directory",
              path: state.rootPath
            });
          }}
          onDragEnd={endTreeEntryDrag}
          onClick={() => {
            if (fileSearch !== null) {
              return;
            }
            fileActions.toggleDirectory(state.rootPath);
          }}
          onContextMenu={(event) => {
            onRowContextMenu(event, state.rootPath, "directory");
          }}
        />
        <div
          ref={listRef}
          className="lyra-agent-project-tree-list"
          role={fileSearch === null ? "tree" : "list"}
          aria-label={labels.title}
        >
          {listBody}
        </div>
        {actionError === null ? null : (
          <AppStatusMessage className="lyra-agent-project-tree-error" tone="error" role="status">
            {actionError}
          </AppStatusMessage>
        )}
      </aside>
    </>
  );
};

const NOOP_TREE_SUBSCRIBE = (): (() => void) => () => undefined;

export const AgentProjectTreeSurface = (props: AgentProjectTreeSurfaceProps) => {
  const subscribe = props.model.subscribe ?? NOOP_TREE_SUBSCRIBE;
  const liveState = useSyncExternalStore(
    subscribe,
    () => (props.model.subscribe === undefined
      ? props.state
      : props.model.getState(props.state.instanceId) ?? props.state),
    () => props.state
  );
  const resolvedProps = liveState === props.state ? props : { ...props, state: liveState };
  return (
    <section className="lyra-app-sidebar-split lyra-agent-project-tree-surface" aria-label={props.labels.title}>
      <AgentProjectTreeSidebar {...resolvedProps} />
      <AgentProjectTreeEditor {...resolvedProps} />
    </section>
  );
};
