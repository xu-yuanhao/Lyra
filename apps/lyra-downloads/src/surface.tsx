import {
  useEffect,
  useState,
  type FormEvent,
  type ReactNode
} from "react";
import {
  Check,
  ChevronDown,
  ExternalLink,
  FolderOpen,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X
} from "@lyra/icons";

import { resolveDownloadPriorityLabel } from "./format";
import type {
  DownloadPriority,
  DownloadsMessages
} from "./types";

const PRIORITIES: readonly DownloadPriority[] = ["high", "normal", "low"];
type DownloadRow = ReturnType<typeof import("./use-downloads").useDownloads>["tasks"][number];

const IconButton = ({
  label,
  tone,
  disabled,
  type = "button",
  onClick,
  children
}: {
  readonly label: string;
  readonly tone?: "danger";
  readonly disabled?: boolean;
  readonly type?: "button" | "submit";
  readonly onClick?: () => void;
  readonly children: ReactNode;
}): ReactNode => (
  <button
    type={type}
    className="lyra-ui-button lyra-ui-button-ghost lyra-ui-button-size-icon lyra-app-icon-button"
    aria-label={label}
    title={label}
    disabled={disabled}
    data-tone={tone ?? "default"}
    onClick={onClick}
  >
    {children}
  </button>
);

const PrioritySelect = ({
  task,
  labels,
  onChange
}: {
  readonly task: Pick<DownloadRow, "priority" | "fileName">;
  readonly labels: DownloadsMessages;
  readonly onChange: (priority: DownloadPriority) => void;
}): ReactNode => {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (): void => setOpen(false);
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [open]);
  const selectedLabel = resolveDownloadPriorityLabel(task.priority, labels);
  const ariaLabel = `${labels.downloadPriority}: ${task.fileName}`;

  return (
    <div className="lyra-app-select" onPointerDown={(event) => event.stopPropagation()}>
      <button
        type="button"
        className="lyra-ui-select-trigger lyra-app-select"
        aria-label={ariaLabel}
        title={selectedLabel}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="lyra-ui-select-trigger-value">{selectedLabel}</span>
        <ChevronDown className="lyra-ui-select-chevron" aria-hidden="true" />
      </button>
      {open ? (
        <div className="lyra-ui-select-content" role="listbox" aria-label={ariaLabel}>
          {PRIORITIES.map((priority) => {
            const label = resolveDownloadPriorityLabel(priority, labels);
            const active = priority === task.priority;
            return (
              <button
                key={priority}
                type="button"
                role="option"
                aria-selected={active}
                className="lyra-ui-select-item"
                onClick={() => {
                  onChange(priority);
                  setOpen(false);
                }}
              >
                <span className="lyra-ui-select-item-indicator" aria-hidden="true">
                  {active ? <Check className="lyra-ui-select-check" aria-hidden="true" /> : null}
                </span>
                <span className="lyra-ui-select-item-copy">
                  <span>{label}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

const DownloadTaskActions = ({
  task,
  labels,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onRemove,
  onOpen,
  onReveal
}: {
  readonly task: DownloadRow;
  readonly labels: DownloadsMessages;
  readonly onPause: (taskId: string) => void;
  readonly onResume: (taskId: string) => void;
  readonly onCancel: (taskId: string) => void;
  readonly onRetry: (taskId: string) => void;
  readonly onRemove: (taskId: string) => void;
  readonly onOpen: (taskId: string) => void;
  readonly onReveal: (taskId: string) => void;
}): ReactNode => (
  <div className="lyra-file-manager-download-actions">
    {task.actions.canPause ? (
      <IconButton
        label={labels.downloadPause}
        disabled={task.actions.busy}
        onClick={() => onPause(task.id)}
      >
        <Pause size={14} aria-hidden="true" />
      </IconButton>
    ) : null}
    {task.actions.canResume ? (
      <IconButton
        label={labels.downloadResume}
        disabled={task.actions.busy}
        onClick={() => onResume(task.id)}
      >
        <Play size={14} aria-hidden="true" />
      </IconButton>
    ) : null}
    {task.actions.canCancel ? (
      <IconButton
        label={labels.downloadCancel}
        tone="danger"
        disabled={task.actions.busy}
        onClick={() => onCancel(task.id)}
      >
        <X size={14} aria-hidden="true" />
      </IconButton>
    ) : null}
    {task.actions.canRetry ? (
      <IconButton
        label={labels.downloadRetry}
        disabled={task.actions.busy}
        onClick={() => onRetry(task.id)}
      >
        <RotateCcw size={14} aria-hidden="true" />
      </IconButton>
    ) : null}
    {task.actions.canOpen ? (
      <>
        <IconButton label={labels.downloadOpenFile} onClick={() => onOpen(task.id)}>
          <ExternalLink size={14} aria-hidden="true" />
        </IconButton>
        <IconButton label={labels.downloadRevealFile} onClick={() => onReveal(task.id)}>
          <FolderOpen size={14} aria-hidden="true" />
        </IconButton>
      </>
    ) : null}
    {task.actions.canRemove ? (
      <IconButton
        label={labels.downloadRemove}
        tone="danger"
        disabled={task.actions.busy}
        onClick={() => onRemove(task.id)}
      >
        <Trash2 size={14} aria-hidden="true" />
      </IconButton>
    ) : null}
  </div>
);

export const DownloadsEmbeddedChrome = ({
  labels,
  tasks,
  urlDraft,
  canEnqueue,
  canPauseAll,
  canResumeAll,
  canCancelAll,
  error,
  onUrlDraftChange,
  onSubmitUrl,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onRemove,
  onPauseAll,
  onResumeAll,
  onCancelAll,
  onOpen,
  onReveal,
  onSetPriority
}: {
  readonly labels: DownloadsMessages;
  readonly tasks: readonly DownloadRow[];
  readonly urlDraft: string;
  readonly canEnqueue: boolean;
  readonly canPauseAll: boolean;
  readonly canResumeAll: boolean;
  readonly canCancelAll: boolean;
  readonly error: string | null;
  readonly onUrlDraftChange: (value: string) => void;
  readonly onSubmitUrl: () => void;
  readonly onPause: (taskId: string) => void;
  readonly onResume: (taskId: string) => void;
  readonly onCancel: (taskId: string) => void;
  readonly onRetry: (taskId: string) => void;
  readonly onRemove: (taskId: string) => void;
  readonly onPauseAll: () => void;
  readonly onResumeAll: () => void;
  readonly onCancelAll: () => void;
  readonly onOpen: (taskId: string) => void;
  readonly onReveal: (taskId: string) => void;
  readonly onSetPriority: (taskId: string, priority: DownloadPriority) => void;
}): ReactNode => {
  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    onSubmitUrl();
  };

  return (
    <div
      className="lyra-app-content-column lyra-app-content-column-wide lyra-file-manager-downloads-page"
      data-lyra-component="lyra.downloads"
      aria-label="downloads-surface"
    >
      <header className="lyra-app-group lyra-file-manager-downloads-header">
        <div className="lyra-file-manager-downloads-controls">
          <div className="lyra-file-manager-downloads-batch-actions">
            {canPauseAll ? (
              <IconButton label={labels.downloadPauseAll} onClick={onPauseAll}>
                <Pause size={14} aria-hidden="true" />
              </IconButton>
            ) : null}
            {canResumeAll ? (
              <IconButton label={labels.downloadResumeAll} onClick={onResumeAll}>
                <Play size={14} aria-hidden="true" />
              </IconButton>
            ) : null}
            {canCancelAll ? (
              <IconButton
                label={labels.downloadCancelAll}
                tone="danger"
                onClick={onCancelAll}
              >
                <X size={14} aria-hidden="true" />
              </IconButton>
            ) : null}
          </div>
          <form className="lyra-file-manager-downloads-form" onSubmit={onSubmit}>
            <input
              className="lyra-ui-input"
              value={urlDraft}
              placeholder={labels.downloadUrlPlaceholder}
              aria-label={labels.downloadUrlPlaceholder}
              onChange={(event) => onUrlDraftChange(event.target.value)}
            />
            <IconButton
              type="submit"
              label={labels.downloadAddUrl}
              disabled={!canEnqueue}
            >
              <Plus size={14} aria-hidden="true" />
            </IconButton>
          </form>
        </div>
      </header>

      {error === null ? null : (
        <div className="lyra-file-manager-downloads-error">{error}</div>
      )}

      {tasks.length === 0 ? (
        <div className="lyra-app-state lyra-app-state-empty lyra-app-state-density-default lyra-app-state-align-center lyra-app-state-tone-neutral lyra-file-manager-empty-state">
          <span className="lyra-app-state-icon" aria-hidden="true">
            <span className="lyra-app-logo-mark lyra-app-state-logo" />
          </span>
          <span className="lyra-app-state-copy">
            <strong className="lyra-app-state-title">{labels.emptyDownloads}</strong>
          </span>
        </div>
      ) : (
        <div className="lyra-app-group lyra-app-row-list lyra-file-manager-download-list">
          {tasks.map((task) => {
            const { progressRatio, progressPercent, etaLabel } = task;
            return (
              <div key={task.id} className="lyra-file-manager-download-row">
                <div className="lyra-file-manager-download-main">
                  <div className="lyra-file-manager-download-name-line">
                    <strong title={task.fileName}>{task.fileName}</strong>
                    <span
                      className={`lyra-app-badge lyra-app-badge-${task.stateTone} lyra-file-manager-download-state`}
                    >
                      {task.stateLabel}
                    </span>
                  </div>
                  <div className="lyra-file-manager-download-meta">
                    <span title={task.url}>{task.sourceLabel}</span>
                    <span>{task.connectionsLabel}</span>
                    <span>{task.sizeLabel}</span>
                    <span>{task.speedLabel}</span>
                    {etaLabel === null ? null : <span>{etaLabel}</span>}
                  </div>
                  <div
                    className="lyra-file-manager-download-progress"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progressPercent}
                    aria-label={`${task.fileName} ${progressPercent}%`}
                  >
                    <div
                      className="lyra-file-manager-download-progress-fill"
                      style={{ transform: `scaleX(${progressRatio})` }}
                    />
                  </div>
                  {task.errorMessage === undefined ? null : (
                    <div className="lyra-file-manager-download-error">{task.errorMessage}</div>
                  )}
                </div>
                <PrioritySelect
                  task={task}
                  labels={labels}
                  onChange={(priority) => onSetPriority(task.id, priority)}
                />
                <DownloadTaskActions
                  task={task}
                  labels={labels}
                  onPause={onPause}
                  onResume={onResume}
                  onCancel={onCancel}
                  onRetry={onRetry}
                  onRemove={onRemove}
                  onOpen={onOpen}
                  onReveal={onReveal}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
