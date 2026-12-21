import { BookText, Eye, Archive, Check } from "@lyra/icons";
import type {
  AgentPlanReviewRespondAction,
  AgentPlanSnapshot
} from "../../../../../../shared/agent";
import { AppButton } from "@renderer/ui/components";
import { t } from "@workbench/i18n";
import { createPlanReviewModel } from "./plan-review-model";

export function PlanReviewPanel({
  plan,
  onReview,
  onRespond
}: {
  plan: AgentPlanSnapshot | null;
  onReview: (plan: AgentPlanSnapshot) => void | Promise<void>;
  onRespond: (action: AgentPlanReviewRespondAction, feedback?: string | null) => void | Promise<void>;
}) {
  const model = createPlanReviewModel(plan);
  if (model === null) return null;
  return <PlanReviewView
    title={model.plan.title}
    summary={model.summary || t("planReview.ready")}
    primaryLabel={t(model.primaryLabelKey)}
    onReview={() => onReview(model.plan)}
    onSetAside={() => onRespond("set_aside")}
    onPrimary={() => onRespond(model.primaryAction)}
  />;
}

function PlanReviewView({ title, summary, primaryLabel, onReview, onSetAside, onPrimary }: {
  readonly title: string;
  readonly summary: string;
  readonly primaryLabel: string;
  readonly onReview: () => void | Promise<void>;
  readonly onSetAside: () => void | Promise<void>;
  readonly onPrimary: () => void | Promise<void>;
}) {
  return (
    <div className="lyra-agents-decision-panel lyra-agents-plan-review-panel">
      <div className="lyra-agents-decision-header">
        <span className="lyra-agents-decision-icon">
          <BookText size={14} strokeWidth={2} />
        </span>
        <div className="lyra-agents-decision-title-block">
          <p className="lyra-agents-decision-question">{title}</p>
          <p className="lyra-agents-decision-detail">{summary}</p>
        </div>
      </div>
      <div className="lyra-agents-plan-review-actions">
        <AppButton
          variant="ghost"
          size="sm"
          type="button"
          className="lyra-agents-plan-review-btn"
          onClick={() => { void onReview(); }}
        >
          <Eye size={13} strokeWidth={2.1} />
          {t("planReview.review")}
        </AppButton>
        <AppButton
          variant="ghost"
          size="sm"
          type="button"
          className="lyra-agents-plan-review-btn lyra-agents-plan-review-btn-set-aside"
          onClick={() => { void onSetAside(); }}
        >
          <Archive size={13} strokeWidth={2.1} />
          {t("planReview.setAside")}
        </AppButton>
        <AppButton
          variant="ghost"
          size="sm"
          type="button"
          className="lyra-agents-plan-review-btn lyra-agents-plan-review-btn-approve"
          onClick={() => { void onPrimary(); }}
        >
          <Check size={13} strokeWidth={2.1} />
          {primaryLabel}
        </AppButton>
      </div>
    </div>
  );
}
