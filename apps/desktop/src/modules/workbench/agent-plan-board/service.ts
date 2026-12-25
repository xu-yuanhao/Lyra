import { useCallback, useRef, useState } from "react";

import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import type {
  AgentPlanPhase,
  AgentPlanReviewStatus,
  AgentPlanSnapshot,
  AgentProjectPlanReadResponse
} from "../../../shared/agent";
import type { WorkspaceAppTabMetaRequest, WorkspaceAppTabOpenRequest } from "../workspace-tabs";
import type {
  AgentPlanBoardAppState,
  AgentPlanBoardModel,
  AgentPlanBoardView
} from "./types";

export const AGENT_PLAN_BOARD_APP_ID = "agent-plan-board" as const;
export const AGENT_PLAN_BOARD_ICON_KEY = "agent-plan-board-default" as const;

export type AgentPlanBoardOpaqueState = {
  readonly kind: "detail" | "manager";
  readonly sessionId: string;
  readonly workingDir?: string;
  readonly planId?: string;
  readonly view?: AgentPlanBoardView;
};

const toPlanBoardOpaqueJson = (
  state: AgentPlanBoardOpaqueState
): Record<string, string> => ({
  kind: state.kind,
  sessionId: state.sessionId,
  ...(state.workingDir === undefined ? {} : { workingDir: state.workingDir }),
  ...(state.planId === undefined ? {} : { planId: state.planId }),
  ...(state.view === undefined ? {} : { view: state.view })
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && Array.isArray(value) === false;

const nonEmpty = (value: unknown): string | null => {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

/**
 * Restores the reopen contract a plan board tab persisted at open time.
 * Unknown or incomplete payloads return null so callers can ignore tabs
 * from older sessions instead of guessing what they pointed at.
 */
export const parsePlanBoardOpaqueState = (
  value: unknown
): AgentPlanBoardOpaqueState | null => {
  if (isRecord(value) === false) {
    return null;
  }
  const sessionId = nonEmpty(value.sessionId);
  if (sessionId === null) {
    return null;
  }
  const workingDir = nonEmpty(value.workingDir);
  const planId = nonEmpty(value.planId);
  const view = nonEmpty(value.view);
  const kind = value.kind === "manager" ? "manager" : "detail";
  return {
    kind,
    sessionId,
    ...(workingDir === null ? {} : { workingDir }),
    ...(planId === null ? {} : { planId }),
    ...(view === null ? {} : { view: view as AgentPlanBoardView })
  };
};

const normalizeInstanceToken = (value: string): string => {
  const token = value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/gu, "-")
    .replace(/-+/gu, "-")
    .replace(/^-+|-+$/gu, "");
  return token.length > 0 ? token : "unbound";
};

export const createAgentPlanBoardInstanceId = (agentSessionId: string): string =>
  `agent-plan-board-${normalizeInstanceToken(agentSessionId)}`;

export const createAgentPlanBoardManagerInstanceId = (
  agentSessionId: string,
  workingDir: string,
  view: AgentPlanBoardView = "both"
): string =>
  `agent-plan-board-manager-${normalizeInstanceToken(`${agentSessionId}-${workingDir}-${view}`)}`;

export const createAgentPlanBoardAppRequest = (
  agentSessionId: string,
  title: string,
  opaque?: {
    readonly workingDir?: string;
    readonly planId?: string;
  }
): WorkspaceAppTabOpenRequest => ({
  appId: AGENT_PLAN_BOARD_APP_ID,
  appInstanceId: createAgentPlanBoardInstanceId(agentSessionId),
  title,
  iconKey: AGENT_PLAN_BOARD_ICON_KEY,
  fileSessionId: agentSessionId,
  opaqueState: toPlanBoardOpaqueJson({
    kind: "detail",
    sessionId: agentSessionId,
    ...(opaque?.workingDir === undefined ? {} : { workingDir: opaque.workingDir }),
    ...(opaque?.planId === undefined ? {} : { planId: opaque.planId })
  })
});

export const createAgentPlanBoardManagerAppRequest = (
  agentSessionId: string,
  workingDir: string,
  title: string,
  view: AgentPlanBoardView = "both"
): WorkspaceAppTabOpenRequest => ({
  appId: AGENT_PLAN_BOARD_APP_ID,
  appInstanceId: createAgentPlanBoardManagerInstanceId(agentSessionId, workingDir, view),
  title,
  iconKey: AGENT_PLAN_BOARD_ICON_KEY,
  fileSessionId: agentSessionId,
  opaqueState: toPlanBoardOpaqueJson({
    kind: "manager",
    sessionId: agentSessionId,
    workingDir,
    view
  })
});

type UseAgentPlanBoardModelOptions = {
  readonly desktopApi: LyraDesktopApi | null;
  readonly onMetaChange: (request: WorkspaceAppTabMetaRequest) => void;
};

const PLAN_PHASES = new Set<string>([
  "none",
  "planning",
  "reviewing",
  "todo_required",
  "executing",
  "executing_todo",
  "completed",
  "set_aside"
]);

const normalizePlanPhase = (value: string | null | undefined): AgentPlanPhase =>
  PLAN_PHASES.has(value ?? "") ? value as AgentPlanPhase : "none";

const reviewStatusForPhase = (phase: AgentPlanPhase): AgentPlanReviewStatus => {
  if (phase === "reviewing") return "pending";
  if (phase === "set_aside") return "set_aside";
  if (phase === "todo_required" || phase === "executing" || phase === "executing_todo" || phase === "completed") {
    return "approved";
  }
  return "none";
};

const planSnapshotFromProjectRead = (
  response: AgentProjectPlanReadResponse
): AgentPlanSnapshot => {
  const phase = normalizePlanPhase(response.plan.status);
  const currentVersion = response.currentVersion;
  const versionId =
    currentVersion?.versionId
    ?? response.plan.currentVersionId
    ?? response.plan.planId;
  return {
    activePlanId: response.plan.planId,
    activeVersionId: versionId,
    projectKey: response.projectKey,
    title: response.plan.title,
    phase,
    markdown: currentVersion?.markdown ?? "",
    annotations: currentVersion?.annotations ?? [],
    review: {
      status: reviewStatusForPhase(phase),
      summary: null
    },
    reason: null,
    scope: response.workingDir
  };
};

const toErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export const useAgentPlanBoardModel = ({
  desktopApi,
  onMetaChange
}: UseAgentPlanBoardModelOptions): AgentPlanBoardModel => {
  const [, setStatesById] = useState<Record<string, AgentPlanBoardAppState>>({});
  const statesRef = useRef<Record<string, AgentPlanBoardAppState>>({});

  const publishMeta = useCallback((state: AgentPlanBoardAppState): void => {
    onMetaChange({
      appId: AGENT_PLAN_BOARD_APP_ID,
      appInstanceId: state.instanceId,
      title: state.title,
      iconKey: AGENT_PLAN_BOARD_ICON_KEY,
      fileSessionId: state.agentSessionId
    });
  }, [onMetaChange]);

  const replaceStates = useCallback((nextStates: Record<string, AgentPlanBoardAppState>): void => {
    statesRef.current = nextStates;
    setStatesById(nextStates);
  }, []);

  const getState = useCallback((instanceId: string): AgentPlanBoardAppState | null =>
    statesRef.current[instanceId] ?? null, []);
  const openManagedPlanRef = useRef<AgentPlanBoardModel["openManagedPlan"]>(async () => undefined);

  const updateInstance = useCallback((
    instanceId: string,
    update: (state: AgentPlanBoardAppState) => AgentPlanBoardAppState
  ): AgentPlanBoardAppState | null => {
    const current = statesRef.current[instanceId];
    if (current === undefined) {
      return null;
    }
    const next = update(current);
    replaceStates({
      ...statesRef.current,
      [instanceId]: next
    });
    publishMeta(next);
    return next;
  }, [publishMeta, replaceStates]);

  const refreshManager = useCallback<AgentPlanBoardModel["refreshManager"]>(async (instanceId) => {
    const current = statesRef.current[instanceId];
    if (current?.mode !== "manager" || desktopApi?.agent === undefined) {
      return;
    }
    updateInstance(instanceId, (state) =>
      state.mode === "manager"
        ? { ...state, loading: true, error: null }
        : state
    );
    try {
      const response = await desktopApi.agent.listProjectPlans({
        sessionId: current.agentSessionId,
        workingDir: current.workingDir
      });
      updateInstance(instanceId, (state) =>
        state.mode === "manager"
          ? {
              ...state,
              projectKey: response.projectKey,
              plans: response.plans,
              loading: false,
              error: null
            }
          : state
      );
      const selectedId = current.selectedPlan?.activePlanId ?? null;
      const selectedStillListed = selectedId !== null
        && response.plans.some((plan) => plan.planId === selectedId);
      const firstPlan = response.plans[0];
      if (!selectedStillListed && firstPlan !== undefined) {
        await openManagedPlanRef.current(instanceId, firstPlan.planId);
      }
    } catch (error: unknown) {
      updateInstance(instanceId, (state) =>
        state.mode === "manager"
          ? { ...state, loading: false, error: toErrorMessage(error) }
          : state
      );
    }
  }, [desktopApi, updateInstance]);

  const ensureInstance = useCallback<AgentPlanBoardModel["ensureInstance"]>((instanceId, options) => {
    const title = options.title?.trim() || options.plan.title;
    const next: AgentPlanBoardAppState = {
      mode: "detail",
      instanceId,
      agentSessionId: options.agentSessionId,
      title,
      plan: options.plan,
      projectTodo: options.projectTodo ?? null
    };
    replaceStates({
      ...statesRef.current,
      [instanceId]: next
    });
    publishMeta(next);
  }, [publishMeta, replaceStates]);

  const ensureManagerInstance = useCallback<AgentPlanBoardModel["ensureManagerInstance"]>((instanceId, options) => {
    const current = statesRef.current[instanceId];
    const title = options.title?.trim() || "Plans and Todos";
    const next: AgentPlanBoardAppState = {
      mode: "manager",
      instanceId,
      agentSessionId: options.agentSessionId,
      workingDir: options.workingDir,
      title,
      view: options.view ?? (current?.mode === "manager" ? current.view : "both"),
      projectKey: current?.mode === "manager" ? current.projectKey : null,
      plans: current?.mode === "manager" ? current.plans : [],
      loading: current?.mode === "manager" ? current.loading : true,
      error: null,
      selectedPlan: current?.mode === "manager" ? current.selectedPlan : null,
      selectedProjectTodo: current?.mode === "manager" ? current.selectedProjectTodo : null
    };
    replaceStates({
      ...statesRef.current,
      [instanceId]: next
    });
    publishMeta(next);
    void refreshManager(instanceId);
  }, [publishMeta, refreshManager, replaceStates]);

  const restoreDetailInstance = useCallback<AgentPlanBoardModel["restoreDetailInstance"]>(async (instanceId, options) => {
    if (desktopApi?.agent === undefined) {
      return;
    }
    const title = options.title?.trim() || "Plan";
    const next: AgentPlanBoardAppState = {
      mode: "detail",
      instanceId,
      agentSessionId: options.agentSessionId,
      title,
      plan: {
        activePlanId: options.planId ?? "",
        activeVersionId: options.planId ?? "",
        projectKey: null,
        title,
        phase: "none",
        markdown: "",
        annotations: [],
        review: { status: "none", summary: null },
        reason: null,
        scope: options.workingDir ?? null
      },
      projectTodo: null
    };
    replaceStates({
      ...statesRef.current,
      [instanceId]: next
    });
    publishMeta(next);
    try {
      const session = await desktopApi.agent.readSession({ sessionId: options.agentSessionId });
      const plan = session.plan ?? null;
      if (plan === null) {
        return;
      }
      updateInstance(instanceId, (state) =>
        state.mode === "detail"
          ? {
              ...state,
              title: plan.title,
              plan,
              projectTodo: session.projectTodo ?? null
            }
          : state
      );
    } catch {
      // The placeholder stays in place; the tab keeps its title rather than blanking.
    }
  }, [desktopApi, publishMeta, replaceStates, updateInstance]);

  const openManagedPlan = useCallback<AgentPlanBoardModel["openManagedPlan"]>(async (instanceId, planId) => {    const current = statesRef.current[instanceId];
    if (current?.mode !== "manager" || desktopApi?.agent === undefined) {
      return;
    }
    updateInstance(instanceId, (state) =>
      state.mode === "manager"
        ? { ...state, loading: true, error: null }
        : state
    );
    try {
      const response = await desktopApi.agent.readProjectPlan({
        sessionId: current.agentSessionId,
        workingDir: current.workingDir,
        planId
      });
      const selectedPlan = planSnapshotFromProjectRead(response);
      updateInstance(instanceId, (state) =>
        state.mode === "manager"
          ? {
              ...state,
              title: selectedPlan.title,
              projectKey: response.projectKey,
              loading: false,
              error: null,
              selectedPlan,
              selectedProjectTodo: response.projectTodo
            }
          : state
      );
    } catch (error: unknown) {
      updateInstance(instanceId, (state) =>
        state.mode === "manager"
          ? { ...state, loading: false, error: toErrorMessage(error) }
          : state
      );
    }
  }, [desktopApi, updateInstance]);
  openManagedPlanRef.current = openManagedPlan;

  const deleteManagedPlan = useCallback<AgentPlanBoardModel["deleteManagedPlan"]>(async (instanceId, planId) => {
    const current = statesRef.current[instanceId];
    if (current?.mode !== "manager" || desktopApi?.agent === undefined) {
      return;
    }
    updateInstance(instanceId, (state) =>
      state.mode === "manager"
        ? { ...state, loading: true, error: null }
        : state
    );
    try {
      await desktopApi.agent.deleteProjectPlan({
        sessionId: current.agentSessionId,
        workingDir: current.workingDir,
        planId
      });
      updateInstance(instanceId, (state) =>
        state.mode === "manager"
          ? {
              ...state,
              plans: state.plans.filter((plan) => plan.planId !== planId),
              loading: false,
              selectedPlan: state.selectedPlan?.activePlanId === planId ? null : state.selectedPlan,
              selectedProjectTodo: state.selectedPlan?.activePlanId === planId
                ? null
                : state.selectedProjectTodo
            }
          : state
      );
      await refreshManager(instanceId);
    } catch (error: unknown) {
      updateInstance(instanceId, (state) =>
        state.mode === "manager"
          ? { ...state, loading: false, error: toErrorMessage(error) }
          : state
      );
    }
  }, [desktopApi, refreshManager, updateInstance]);

  const revisePlan = useCallback<AgentPlanBoardModel["revisePlan"]>(async (instanceId, request) => {
    const current = statesRef.current[instanceId];
    const currentPlan =
      current?.mode === "detail"
        ? current.plan
        : current?.mode === "manager"
          ? current.selectedPlan
          : null;
    if (current === undefined || currentPlan === null || desktopApi?.agent === undefined) {
      return;
    }
    const snapshot = await desktopApi.agent.revisePlan({
      sessionId: current.agentSessionId,
      planId: currentPlan.activePlanId,
      baseVersionId: currentPlan.activeVersionId,
      markdown: request.markdown,
      source: request.source,
      annotations: request.annotations,
      summary: request.summary ?? null
    });
    const nextPlan = snapshot.plan ?? {
      ...currentPlan,
      markdown: request.markdown,
      annotations: request.annotations,
      review: {
        status: "changed" as const,
        summary: request.summary ?? null
      }
    };
    const next: AgentPlanBoardAppState = current.mode === "detail"
      ? {
          ...current,
          title: nextPlan.title,
          plan: nextPlan,
          projectTodo: snapshot.projectTodo ?? current.projectTodo
        }
      : {
          ...current,
          title: nextPlan.title,
          selectedPlan: nextPlan,
          selectedProjectTodo: snapshot.projectTodo ?? current.selectedProjectTodo
        };
    replaceStates({
      ...statesRef.current,
      [instanceId]: next
    });
    publishMeta(next);
  }, [desktopApi, publishMeta, replaceStates]);

  const syncTabInstances = useCallback((instanceIds: readonly string[]) => {
    const kept = new Set(instanceIds);
    const next = Object.fromEntries(
      Object.entries(statesRef.current).filter(([instanceId]) => kept.has(instanceId))
    );
    if (Object.keys(next).length !== Object.keys(statesRef.current).length) {
      replaceStates(next);
    }
  }, [replaceStates]);

  return {
    getState,
    ensureInstance,
    ensureManagerInstance,
    refreshManager,
    restoreDetailInstance,
    openManagedPlan,
    deleteManagedPlan,
    revisePlan,
    syncTabInstances
  };
};

export type { AgentPlanBoardAppIconKey } from "./types";
