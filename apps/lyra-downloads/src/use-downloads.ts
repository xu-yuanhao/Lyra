import { useCallback, useEffect, useMemo, useState } from "react";
import type { createFirstPartyAppModule, FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { resolveMessages } from "./l10n/resolve";
import { isRecord, parseDownloadsSnapshot } from "./parse";
import {
  formatDownloadBytes, formatDownloadEta, formatDownloadSpeed, getDownloadProgressRatio,
  resolveDownloadSourceLabel, resolveDownloadStateLabel, resolveDownloadStateTone
} from "./format";
import type { DownloadPriority, DownloadsMessages, DownloadsSnapshot, DownloadTask } from "./types";

export const toDownloadRow = (
  task: DownloadTask,
  labels: DownloadsMessages,
  busyKey: string | null = null
) => {
  const { state } = task;
  const canRetry = state === "failed" || state === "canceled";
  const canOpen = state === "completed";
  const progressRatio = getDownloadProgressRatio(task);
  const progressPercent = Math.round(progressRatio * 100);
  const received = formatDownloadBytes(task.receivedBytes, labels);
  return {
    id: task.id,
    fileName: task.fileName,
    url: task.url,
    priority: task.priority,
    errorMessage: task.errorMessage,
    progressRatio,
    progressPercent,
    etaLabel: formatDownloadEta(task.estimatedRemainingMs, labels),
    speedLabel: formatDownloadSpeed(task.speedBytesPerSecond, labels),
    stateLabel: resolveDownloadStateLabel(state, labels),
    stateTone: resolveDownloadStateTone(state),
    sourceLabel: resolveDownloadSourceLabel(task.source, labels),
    connectionsLabel: labels.downloadConnections.replace(
      "{count}", String(Math.max(task.connectionsActive, task.connectionsRequested))
    ),
    sizeLabel: task.totalBytes > 0 ? `${received} / ${formatDownloadBytes(task.totalBytes, labels)}` : received,
    actions: {
      canPause: state === "downloading",
      canResume: state === "paused",
      canCancel: state === "queued" || state === "downloading" || state === "paused",
      canRetry,
      canOpen,
      canRemove: canOpen || canRetry,
      busy: busyKey === task.id
    }
  };
};

const COMMANDS = {
  read: "lyra.core.downloads.read",
  enqueue: "lyra.core.downloads.enqueue",
  pause: "lyra.core.downloads.pause",
  resume: "lyra.core.downloads.resume",
  cancel: "lyra.core.downloads.cancel",
  retry: "lyra.core.downloads.retry",
  remove: "lyra.core.downloads.remove",
  setPriority: "lyra.core.downloads.set-priority",
  pauseAll: "lyra.core.downloads.pause-all",
  resumeAll: "lyra.core.downloads.resume-all",
  cancelAll: "lyra.core.downloads.cancel-all",
  openFile: "lyra.core.downloads.open-file",
  revealFile: "lyra.core.downloads.reveal-file"
} as const;

export const downloadCommandHandlers: NonNullable<Parameters<typeof createFirstPartyAppModule>[0]["commandHandlers"]> = {
  "lyra.downloads.refresh": (host) => host.executeCommand(COMMANDS.read, {}),
  "lyra.downloads.pause-all": (host) => host.executeCommand(COMMANDS.pauseAll, {}),
  "lyra.downloads.resume-all": (host) => host.executeCommand(COMMANDS.resumeAll, {})
};

const DOWNLOADS_CHANGED_EVENT = "lyra.core.downloads-changed";

export const useDownloads = ({
  host,
  opaqueState,
  presentation,
  updateOpaqueState
}: FirstPartySurfaceProps) => {
  const labels = useMemo(
    () => resolveMessages(presentation.locale),
    [presentation.locale]
  );
  const restoredDraft = isRecord(opaqueState) && typeof opaqueState.urlDraft === "string"
    ? opaqueState.urlDraft
    : "";
  const [snapshot, setSnapshot] = useState<DownloadsSnapshot | null>(null);
  const [urlDraft, setUrlDraft] = useState(restoredDraft);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setSnapshot(parseDownloadsSnapshot(await host.executeCommand(COMMANDS.read, {})));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [host]);

  useEffect(() => {
    void refresh();
    try {
      const subscription = host.subscribeEvent(DOWNLOADS_CHANGED_EVENT, async () => refresh());
      return () => subscription.dispose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return undefined;
    }
  }, [host, refresh]);

  useEffect(() => {
    updateOpaqueState({ urlDraft });
  }, [urlDraft, updateOpaqueState]);

  const run = useCallback(async (key: string, work: () => Promise<unknown>) => {
    setBusyKey(key);
    try {
      await work();
      await refresh();
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusyKey(null);
    }
  }, [refresh]);

  const submitUrl = useCallback(() => {
    const text = urlDraft.trim();
    if (text.length === 0) return;
    void run("enqueue", async () => {
      await host.executeCommand(COMMANDS.enqueue, { text });
      setUrlDraft("");
    });
  }, [host, run, urlDraft]);

  const command = useCallback((
    key: string,
    commandId: string,
    input: Record<string, string>
  ) => {
    void run(key, () => host.executeCommand(commandId, input));
  }, [host, run]);

  const tasks = snapshot?.tasks ?? [];
  const canPauseAll = tasks.some(({ state }) => state === "queued" || state === "downloading");
  const canResumeAll = tasks.some(({ state }) => state === "paused");

  return {
    labels, urlDraft, error,
    tasks: tasks.map((task) => toDownloadRow(task, labels, busyKey)),
    canPauseAll, canResumeAll, canCancelAll: canPauseAll || canResumeAll,
    canEnqueue: urlDraft.trim().length > 0,
    onUrlDraftChange: setUrlDraft,
    onSubmitUrl: submitUrl,
    onPause: (taskId: string) => command(taskId, COMMANDS.pause, { taskId }),
    onResume: (taskId: string) => command(taskId, COMMANDS.resume, { taskId }),
    onCancel: (taskId: string) => command(taskId, COMMANDS.cancel, { taskId }),
    onRetry: (taskId: string) => command(taskId, COMMANDS.retry, { taskId }),
    onRemove: (taskId: string) => command(taskId, COMMANDS.remove, { taskId }),
    onOpen: (taskId: string) => command(taskId, COMMANDS.openFile, { taskId }),
    onReveal: (taskId: string) => command(taskId, COMMANDS.revealFile, { taskId }),
    onPauseAll: () => command("pause-all", COMMANDS.pauseAll, {}),
    onResumeAll: () => command("resume-all", COMMANDS.resumeAll, {}),
    onCancelAll: () => command("cancel-all", COMMANDS.cancelAll, {}),
    onSetPriority: (taskId: string, priority: DownloadPriority) =>
      command(taskId, COMMANDS.setPriority, { taskId, priority })
  };
};
