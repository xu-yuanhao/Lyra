import type { AgentPlanSnapshot } from "../../../../../../shared/agent";

export const createPlanReviewModel = (plan: AgentPlanSnapshot | null) => {
  if (plan?.phase !== "reviewing") return null;
  const needsRevision = plan.review.status === "changed";
  return {
    plan,
    summary: plan.review.summary?.trim() || plan.reason?.trim(),
    primaryAction: needsRevision ? "request_revision" : "approve",
    primaryLabelKey: needsRevision ? "planReview.revise" : "planReview.approve"
  } as const;
};
