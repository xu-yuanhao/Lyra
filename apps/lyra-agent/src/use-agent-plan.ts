import { useCallback, useEffect, useState } from "react";
import type { FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { parseAgentPlanProjection, type AgentPlanProjection } from "./model";
import { CORE, labels, toMessage } from "./surface-model";

type ModuleJsonValue = FirstPartySurfaceProps["opaqueState"];

export const planMarkdown = (plan: AgentPlanProjection | null): string => {
  const value = plan?.selectedPlan?.markdown;
  return typeof value === "string" ? value : "";
};

export const planTitle = (plan: AgentPlanProjection | null): string => {
  const value = plan?.selectedPlan?.title;
  return typeof value === "string" && value.length > 0 ? value : plan?.title ?? "";
};

export const useAgentPlan = ({
  host,
  instanceId,
  presentation
}: FirstPartySurfaceProps) => {
  const copy = labels(presentation.locale);
  const [plan, setPlan] = useState<AgentPlanProjection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [markdown, setMarkdown] = useState("");
  const [busy, setBusy] = useState(false);

  const accept = useCallback((value: unknown) => {
    const next = parseAgentPlanProjection(value);
    setPlan(next);
    if (next !== null && !editing) setMarkdown(planMarkdown(next));
    setError(null);
    return next;
  }, [editing]);

  const run = useCallback(async (
    command: string,
    input: Record<string, ModuleJsonValue>
  ) => {
    setBusy(true);
    try {
      accept(await host.executeCommand(command, { instanceId, ...input }));
    } catch (cause) {
      setError(toMessage(cause));
    } finally {
      setBusy(false);
    }
  }, [accept, host, instanceId]);

  useEffect(() => {
    void run(CORE.readPlan, {});
  }, [run]);

  const retry = () => run(CORE.readPlan, {});
  const refresh = () => run(CORE.refreshPlans, {});
  const openPlan = (planId: string) => run(CORE.openPlan, { planId });
  const requestDeletePlan = (planId: string) => {
    if (window.confirm(copy.deletePlanConfirm)) void run(CORE.deletePlan, { planId });
  };
  const applyRevision = async () => {
    await run(CORE.revisePlan, { markdown });
    setEditing(false);
  };
  const savedMarkdown = planMarkdown(plan);
  const startEditing = () => {
    setMarkdown(savedMarkdown);
    setEditing(true);
  };
  const cancelEditing = () => {
    setEditing(false);
    setMarkdown(savedMarkdown);
  };
  const canApplyRevision = !busy && markdown.trim().length > 0;
  const board = plan === null ? null : {
    modeLabel: plan.mode,
    showPlanList: plan.mode === "manager",
    hasSelectedPlan: plan.selectedPlan !== null,
    alert: error ?? plan.error,
    rows: plan.plans.map(({ planId, title, status }) => ({
      id: planId,
      title,
      status,
      active: plan.selectedPlan?.planId === planId,
      open: () => void openPlan(planId),
      requestDelete: () => requestDeletePlan(planId)
    }))
  };
  return { copy, board, title: planTitle(plan) || copy.plan, savedMarkdown, error, busy, editing, startEditing, cancelEditing, markdown, setMarkdown, retry, refresh, canApplyRevision, applyRevision };
};
