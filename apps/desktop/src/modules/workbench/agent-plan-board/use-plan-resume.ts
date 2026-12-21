import { useState } from "react";
import type { AgentPlanSnapshot } from "../../../shared/agent";

export const usePlanResume = (phase: AgentPlanSnapshot["phase"], onResumePlan: (() => Promise<void>) | undefined) => {
  const [resuming, setResuming] = useState(false);
  const handleResume = async (): Promise<void> => {
    if (phase !== "set_aside" || onResumePlan === undefined || resuming) return;
    setResuming(true);
    try {
      await onResumePlan();
    } finally {
      setResuming(false);
    }
  };
  return { canShowResume: phase === "set_aside" && onResumePlan !== undefined, resuming, handleResume };
};
