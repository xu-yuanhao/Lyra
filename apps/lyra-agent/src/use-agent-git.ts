import { useCallback, useEffect, useState } from "react";
import type { FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { parseAgentGitDiffProjection, parseAgentGitProjection, type AgentGitDiffProjection, type AgentGitProjection } from "./model";
import { CORE, labels, restoredString, toMessage } from "./surface-model";

export const useAgentGit = ({
  host,
  instanceId,
  opaqueState,
  presentation,
  updateOpaqueState
}: FirstPartySurfaceProps) => {
  const copy = labels(presentation.locale);
  const [git, setGit] = useState<AgentGitProjection | null>(null);
  const [diff, setDiff] = useState<AgentGitDiffProjection | null>(null);
  const [selectedPath, setSelectedPath] = useState(() => restoredString(opaqueState, "selectedPath"));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const accept = useCallback((value: unknown) => {
    setGit(parseAgentGitProjection(value));
    setError(null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      accept(await host.executeCommand(CORE.readGit, { instanceId }));
    } catch (cause) {
      setError(toMessage(cause));
    }
  }, [accept, host, instanceId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const inspect = async (path: string, scope: "staged" | "unstaged") => {
    setBusy(true);
    try {
      setDiff(parseAgentGitDiffProjection(
        await host.executeCommand(CORE.readGitDiff, { instanceId, path, scope })
      ));
      setSelectedPath(path);
      updateOpaqueState({ selectedPath: path });
      setError(null);
    } catch (cause) {
      setError(toMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const mutate = async (command: string, path: string) => {
    setBusy(true);
    try {
      accept(await host.executeCommand(command, { instanceId, path }));
      setDiff(null);
    } catch (cause) {
      setError(toMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const stage = (path: string) => mutate(CORE.stageGitFile, path);
  const unstage = (path: string) => mutate(CORE.unstageGitFile, path);
  const discard = (path: string) => {
    if (window.confirm(copy.discardConfirm)) void mutate(CORE.discardGitFile, path);
  };
  const preview = diff === null || diff.isBinary
    ? { kind: "message", message: diff === null ? copy.selectFile : copy.binary } as const
    : { kind: "diff", title: `${diff.path} · ${diff.scope}`, text: diff.diff } as const;
  const repository = git === null ? null : {
    title: git.branch ?? copy.git,
    summary: `${git.summary.changed} ${copy.changes} · ↑${git.ahead} ↓${git.behind}`,
    emptyMessage: git.isRepository ? null : git.message ?? copy.notRepo,
    rows: git.entries.map((entry) => {
      const canStage = entry.unstaged || entry.untracked;
      return {
        path: entry.path,
        label: `${entry.status.slice(0, 1).toUpperCase()} · ${entry.path}`,
        active: selectedPath === entry.path,
        inspect: () => void inspect(entry.path, canStage ? "unstaged" : "staged"),
        stage: canStage ? () => void stage(entry.path) : null,
        unstage: entry.staged ? () => void unstage(entry.path) : null,
        discard: () => discard(entry.path)
      };
    })
  };
  return { copy, repository, preview, error, busy, refresh };
};
