import { useCallback, useEffect, useState } from "react";
import type { LyraDesktopApi } from "../../../../../../shared/desktop-bridge";

import type { SessionMeta } from "../../core/types";
import type { DataProviderValue } from "../../data/DataProvider";

const GIT_STATUS_POLL_MS = 5000;

type ComposerGitCounts = {
  readonly additions: number;
  readonly deletions: number;
};

export const useComposerGitCounts = (
  desktopApi: LyraDesktopApi | null,
  workingDir: string | undefined
): ComposerGitCounts | null => {
  const [counts, setCounts] = useState<ComposerGitCounts | null>(null);
  useEffect(() => {
    const dir = workingDir?.trim() ?? "";
    const agent = desktopApi?.agent;
    if (agent === undefined || dir.length === 0) {
      setCounts(null);
      return undefined;
    }
    let cancelled = false;
    const load = async (): Promise<void> => {
      try {
        const next = await agent.readGitStatus({ workingDir: dir });
        if (cancelled) {
          return;
        }
        const additions = next.summary.additions ?? 0;
        const deletions = next.summary.deletions ?? 0;
        if (!next.isRepository || (next.summary.changed === 0 && additions === 0 && deletions === 0)) {
          setCounts(null);
          return;
        }
        setCounts({ additions, deletions });
      } catch {
        if (!cancelled) {
          setCounts(null);
        }
      }
    };
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, GIT_STATUS_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [desktopApi, workingDir]);
  return counts;
};

export const useComposerHasProjectPlan = (
  desktopApi: LyraDesktopApi | null,
  workingDir: string | null | undefined,
  sessionId: string | null | undefined,
  enabled: boolean
): boolean => {
  const [hasPlan, setHasPlan] = useState(false);
  useEffect(() => {
    const dir = workingDir?.trim() ?? "";
    const id = typeof sessionId === "string" ? sessionId.trim() : "";
    const agent = desktopApi?.agent;
    if (!enabled || agent?.listProjectPlans === undefined || dir.length === 0) {
      setHasPlan(false);
      return undefined;
    }
    let cancelled = false;
    const load = async (): Promise<void> => {
      try {
        const next = await agent.listProjectPlans({
          workingDir: dir,
          ...(id.length === 0 ? {} : { sessionId: id })
        });
        if (!cancelled) {
          setHasPlan(next.plans.length > 0);
        }
      } catch {
        if (!cancelled) {
          setHasPlan(false);
        }
      }
    };
    void load();
    const unsubscribe = agent.onEvent?.((event) => {
      if (
        event.kind === "planUpdated"
        || event.kind === "planReviewRequested"
        || event.kind === "planReviewResolved"
      ) {
        void load();
      }
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [desktopApi, enabled, sessionId, workingDir]);
  return hasPlan;
};

export const useComposerProjectActions = (
  desktopApi: LyraDesktopApi | null,
  session: Pick<SessionMeta, "projectBound" | "workingDirIsHome" | "workingDir" | "id">,
  openProjectPlanManager: DataProviderValue["openProjectPlanManager"],
  openProjectTodo: DataProviderValue["openProjectTodo"]
) => {
  const canManagePlans =
    session.projectBound === true &&
    session.workingDirIsHome !== true &&
    typeof session.workingDir === "string" &&
    session.workingDir.trim().length > 0;
  const openPlanBoard = useCallback(
    (): Promise<void> => (canManagePlans ? openProjectPlanManager("plan") : openProjectTodo()),
    [canManagePlans, openProjectPlanManager, openProjectTodo]
  );
  const openTodoBoard = useCallback(
    (): Promise<void> => (canManagePlans ? openProjectPlanManager("todo") : openProjectTodo()),
    [canManagePlans, openProjectPlanManager, openProjectTodo]
  );
  const gitCounts = useComposerGitCounts(desktopApi, session.workingDir ?? undefined);
  const hasProjectPlan = useComposerHasProjectPlan(
    desktopApi,
    session.workingDir,
    session.id,
    canManagePlans
  );

  return { canManagePlans, gitCounts, hasProjectPlan, openPlanBoard, openTodoBoard };
};
