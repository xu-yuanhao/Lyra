import { useState } from "react";

type PlanAction = ((planId: string) => Promise<void>) | undefined;

export const usePlanManagerActions = (onOpenPlan: PlanAction, onDeletePlan: PlanAction) => {
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const run = async (action: PlanAction, planId: string): Promise<void> => {
    if (action === undefined || busyPlanId !== null) return;
    setBusyPlanId(planId);
    try {
      await action(planId);
    } finally {
      setBusyPlanId(null);
    }
  };
  return {
    busyPlanId,
    canOpenPlan: onOpenPlan !== undefined,
    canDeletePlan: onDeletePlan !== undefined,
    openPlan: (id: string) => run(onOpenPlan, id),
    deletePlan: (id: string) => run(onDeletePlan, id)
  };
};
