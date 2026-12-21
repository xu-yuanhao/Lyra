import { useCallback, useEffect, useMemo, useState } from "react";
import type { DiffHunk } from "../ai-panel/lyra-agents/core/types";
import { parseUnifiedDiff } from "../agent-session-view-model/tool-parsing/diff";
import type { AgentGitChangedFile, AgentGitDiffScope, AgentGitStatusSnapshot } from "../../../shared/desktop-bridge";
import type { ContextMenuItem } from "../context-menu";
import type { AgentGitDiffState, AgentGitStatusState, AgentGitSurfaceProps } from "./types";

const toErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const canStageFile = (file: AgentGitChangedFile): boolean => file.unstaged || file.untracked;
const canUnstageFile = (file: AgentGitChangedFile): boolean => file.staged;

const gitDiffHunks = (text: string): readonly DiffHunk[] => {
  if (text.trim().length === 0) return [];
  const { hunks } = parseUnifiedDiff(text);
  if (hunks.length > 0) return hunks;
  return [{
    startLine: 1,
    lines: text.replaceAll("\r\n", "\n").split("\n").map((line) => {
      if (line.startsWith("+") && !line.startsWith("+++")) return { kind: "add", text: line.slice(1) };
      if (line.startsWith("-") && !line.startsWith("---")) return { kind: "del", text: line.slice(1) };
      return { kind: "ctx", text: line };
    })
  }];
};

const statusScope = (file: AgentGitChangedFile): AgentGitDiffScope =>
  canStageFile(file) ? "unstaged" : "staged";

export const useAgentGit = (
  { desktopApi, rootPath, labels }: Pick<AgentGitSurfaceProps, "desktopApi" | "rootPath" | "labels">,
  confirmDiscard: (message: string) => boolean
) => {
  const [statusState, setStatusState] = useState<AgentGitStatusState>({
    kind: "loading",
    snapshot: null
  });
  const [diffState, setDiffState] = useState<AgentGitDiffState>({ kind: "empty" });
  const [busyPath, setBusyPath] = useState<string | null>(null);
  const loadStatus = useCallback(async (): Promise<AgentGitStatusSnapshot | null> => {
    if (desktopApi?.agent === undefined) {
      const message = labels.unavailable;
      setStatusState((current) => ({
        kind: "error",
        snapshot: current.snapshot,
        message
      }));
      return null;
    }
    setStatusState((current) =>
      current.snapshot === null
        ? { kind: "loading", snapshot: null }
        : current
    );
    try {
      const next = await desktopApi.agent.readGitStatus({ workingDir: rootPath });
      setStatusState({ kind: "ready", snapshot: next });
      return next;
    } catch (error: unknown) {
      setStatusState((current) => ({
        kind: "error",
        snapshot: current.snapshot,
        message: toErrorMessage(error)
      }));
      return null;
    }
  }, [desktopApi, labels.unavailable, rootPath]);

  useEffect(() => {
    setDiffState({ kind: "empty" });
    void loadStatus();
  }, [loadStatus]);

  const loadDiff = useCallback(async (file: AgentGitChangedFile): Promise<void> => {
    if (desktopApi?.agent === undefined) {
      setDiffState({
        kind: "error",
        file,
        message: labels.unavailable
      });
      return;
    }
    setDiffState({ kind: "loading", file });
    try {
      const diff = await desktopApi.agent.readGitDiff({
        workingDir: rootPath,
        path: file.path,
        scope: statusScope(file)
      });
      setDiffState({ kind: "ready", file, diff });
    } catch (error: unknown) {
      setDiffState({
        kind: "error",
        file,
        message: toErrorMessage(error)
      });
    }
  }, [desktopApi, labels.unavailable, rootPath]);

  const applyMutation = useCallback(async (
    file: AgentGitChangedFile,
    mutation: "stage" | "unstage" | "discard"
  ): Promise<void> => {
    if (desktopApi?.agent === undefined || busyPath !== null) {
      return;
    }
    if (mutation === "discard" && confirmDiscard(labels.discardConfirm.replace("{path}", file.path)) === false) {
      return;
    }
    setBusyPath(file.path);
    try {
      const request = { workingDir: rootPath, path: file.path };
      const response = mutation === "stage"
        ? await desktopApi.agent.stageGitFile(request)
        : mutation === "unstage"
          ? await desktopApi.agent.unstageGitFile(request)
          : await desktopApi.agent.discardGitFile(request);
      setStatusState({ kind: "ready", snapshot: response.snapshot });
      const refreshedFile = response.snapshot.entries.find((entry) => entry.path === file.path);
      if (refreshedFile === undefined) {
        setDiffState({ kind: "empty" });
      } else {
        await loadDiff(refreshedFile);
      }
    } catch (error: unknown) {
      setStatusState((current) => ({
        kind: "error",
        snapshot: current.snapshot,
        message: toErrorMessage(error)
      }));
    } finally {
      setBusyPath(null);
    }
  }, [busyPath, confirmDiscard, desktopApi, labels.discardConfirm, loadDiff, rootPath]);

  const onRefresh = useCallback(() => {
    void loadStatus();
  }, [loadStatus]);

  const fileMenuItems = useCallback((file: AgentGitChangedFile): ContextMenuItem[] => {
    const items: ContextMenuItem[] = [];
    if (canStageFile(file)) {
      items.push({ id: "stage", label: labels.stage, onSelect: () => void applyMutation(file, "stage") });
    }
    if (canUnstageFile(file)) {
      items.push({ id: "unstage", label: labels.unstage, onSelect: () => void applyMutation(file, "unstage") });
    }
    items.push({ id: "discard", label: labels.discard, danger: true, onSelect: () => void applyMutation(file, "discard") });
    return items;
  }, [applyMutation, labels.stage, labels.unstage, labels.discard]);

  const onStageFile = useCallback((file: AgentGitChangedFile) => void applyMutation(file, "stage"), [applyMutation]);
  const onUnstageFile = useCallback((file: AgentGitChangedFile) => void applyMutation(file, "unstage"), [applyMutation]);
  const onDiscardFile = useCallback((file: AgentGitChangedFile) => void applyMutation(file, "discard"), [applyMutation]);

  const onSelectFile = useCallback((file: AgentGitChangedFile) => void loadDiff(file), [loadDiff]);
  const selectedPath = diffState.kind === "empty" ? null : diffState.file.path;
  const snapshot = statusState.snapshot;
  const entries = useMemo(() => snapshot?.entries ?? [], [snapshot]);
  const sidebar = snapshot === null && statusState.kind === "loading" ? { kind: "loading" as const }
    : snapshot === null && statusState.kind === "error" ? { kind: "error" as const, title: statusState.message }
    : snapshot?.isRepository === false ? {
      kind: "notRepository" as const,
      description: snapshot.message ?? labels.notRepositoryDescription
    }
    : { kind: entries.length === 0 ? "empty" as const : "list" as const };
  const refreshError = statusState.kind === "error" && snapshot !== null ? statusState.message : null;
  const branch = snapshot?.branch;
  const branchName = branch?.trim() ? branch : null;
  const repositorySummary = snapshot?.isRepository === true
    ? `${snapshot.summary.changed} ${labels.changes} · ${snapshot.summary.staged} ${labels.staged} · ${snapshot.summary.untracked} ${labels.untracked}`
    : null;
  const trackingSummary = snapshot?.isRepository === true && (snapshot.ahead > 0 || snapshot.behind > 0)
    ? `↑${snapshot.ahead} ↓${snapshot.behind}`
    : null;
  const preview = useMemo(():
    | { readonly kind: "empty" | "loading" | "binary" | "noChanges" }
    | { readonly kind: "error"; readonly message: string }
    | { readonly kind: "patch"; readonly path: string; readonly hunks: readonly DiffHunk[] } => {
    if (!("diff" in diffState)) {
      return diffState.kind === "error"
        ? { kind: "error" as const, message: diffState.message }
        : { kind: diffState.kind };
    }
    if (diffState.diff.isBinary) return { kind: "binary" as const };
    const hunks = gitDiffHunks(diffState.diff.diff);
    return hunks.length === 0
      ? { kind: "noChanges" as const }
      : { kind: "patch" as const, path: diffState.file.path, hunks };
  }, [diffState]);

  return {
    entries, sidebar, refreshError, preview, busyPath, selectedPath, onSelectFile, onStageFile, onUnstageFile, onDiscardFile,
    canStageFile, canUnstageFile, fileMenuItems, onRefresh, branchName, repositorySummary, trackingSummary
  };
};
