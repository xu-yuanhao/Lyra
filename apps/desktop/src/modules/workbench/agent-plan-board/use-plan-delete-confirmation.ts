import { useMemo } from "react";
import type { AgentPlanBoardSurfaceProps } from "./types";

export const usePlanDeleteConfirmation = ({ state, labels, onDeleteManagedPlan, openDialog }: Pick<AgentPlanBoardSurfaceProps, "state" | "labels" | "onDeleteManagedPlan" | "openDialog">) => {
  // Deleting a managed plan is destructive and irreversible, so route it through
  // the global confirmation dialog. Without a dialog host we fall back to the raw
  // delete so the action still works (e.g. in tests).
  return useMemo(() => {
    if (onDeleteManagedPlan === undefined) return undefined;
    if (openDialog === undefined) return onDeleteManagedPlan;
    const plans = state.mode === "manager" ? state.plans : [];
    return (planId: string): Promise<void> =>
      new Promise<void>((resolve) => {
        const target = plans.find((entry) => entry.planId === planId);
        openDialog({
          title: labels.deleteConfirmTitle,
          description: labels.deleteConfirmDescription,
          source: {
            title: labels.title,
            subtitle: target?.title ?? labels.manager,
            iconLabel: "AI",
            iconTone: "danger"
          },
          actions: [
            { id: "cancel", label: labels.cancel, onSelect: () => resolve() },
            {
              id: "delete",
              label: labels.deleteConfirmAction,
              tone: "danger",
              onSelect: () => {
                void onDeleteManagedPlan(planId).finally(() => resolve());
              }
            }
          ]
        });
      });
  }, [
    onDeleteManagedPlan,
    openDialog,
    state,
    labels.deleteConfirmTitle,
    labels.deleteConfirmDescription,
    labels.deleteConfirmAction,
    labels.title,
    labels.manager,
    labels.cancel
  ]);
};
