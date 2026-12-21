import { useUserGateActivity } from "./use-user-gate-activity";

import type { AgentPlanReviewRespondAction, AgentPlanSnapshot } from "../../../../../../shared/agent";
import type { ComposerPermissionMode, DecisionQuestion, PermissionRequest } from "../../core/types";
import { DecisionPanel } from "./DecisionPanel";
import { PermissionPanel } from "./PermissionPanel";
import { PlanReviewPanel } from "./PlanReviewPanel";

export { USER_GATE_IDLE_MS, planReviewGateId } from "./use-user-gate-activity";

export type UserGateHostProps = {
  readonly sessionId: string;
  readonly permissionMode: ComposerPermissionMode;
  readonly showDecisions: boolean;
  readonly showPermission: boolean;
  readonly decisions: readonly DecisionQuestion[];
  readonly permissions: readonly PermissionRequest[];
  readonly planReview: AgentPlanSnapshot | null;
  readonly onSubmitDecisions: (answers: Record<string, string>) => void | Promise<void>;
  readonly onApprovePermission: (id: string) => void | Promise<void>;
  readonly onDenyPermission: (id: string) => void | Promise<void>;
  readonly onOpenPlanReview: (plan: AgentPlanSnapshot) => void | Promise<void>;
  readonly onRespondPlanReview: (
    action: AgentPlanReviewRespondAction,
    feedback?: string | null
  ) => void | Promise<void>;
  readonly autoResolve?: ((request: { readonly gateId: string }) => Promise<unknown>) | null;
  readonly touchActivity?: ((request: { readonly gateId: string }) => Promise<unknown>) | null;
};

export function UserGateHost({
  sessionId,
  permissionMode,
  autoResolve = null,
  touchActivity = null,
  ...props
}: UserGateHostProps) {
  const { hostRef, visibleGateCount } = useUserGateActivity({
    sessionId,
    permissionMode,
    showDecisions: props.showDecisions,
    showPermission: props.showPermission,
    decisions: props.decisions,
    permissions: props.permissions,
    planReview: props.planReview,
    autoResolve,
    touchActivity
  });
  return <UserGateView {...props} hostRef={hostRef} visibleGateCount={visibleGateCount} />;
}

function UserGateView({
  showDecisions,
  showPermission,
  decisions,
  permissions,
  planReview,
  onSubmitDecisions,
  onApprovePermission,
  onDenyPermission,
  onOpenPlanReview,
  onRespondPlanReview,
  hostRef,
  visibleGateCount
}: Omit<UserGateHostProps, "sessionId" | "permissionMode" | "autoResolve" | "touchActivity">
  & Pick<ReturnType<typeof useUserGateActivity>, "hostRef" | "visibleGateCount">) {
  if (visibleGateCount === 0) {
    return null;
  }

  return (
    <div
      ref={hostRef}
      className="lyra-agents-user-gate-host"
      data-user-gate-count={String(visibleGateCount)}
    >
      {showPermission && permissions.length > 0 ? (
        <PermissionPanel
          requests={[...permissions]}
          onApprove={onApprovePermission}
          onDeny={onDenyPermission}
          progress={1}
          onTap={() => undefined}
        />
      ) : null}
      {showDecisions && decisions.length > 0 ? (
        <DecisionPanel
          questions={[...decisions]}
          onSubmit={onSubmitDecisions}
          onDismiss={() => undefined}
          progress={1}
          onTap={() => undefined}
        />
      ) : null}
      <PlanReviewPanel
        plan={planReview}
        onReview={onOpenPlanReview}
        onRespond={onRespondPlanReview}
      />
    </div>
  );
}
