import { useEffect, useMemo, useRef } from "react";
import type { LyraDesktopApi } from "../../../../../../shared/desktop-bridge";
import type { UserGateHostProps } from "./UserGateHost";

export const getUserGateActivityActions = (desktopApi: LyraDesktopApi | null) => ({
  autoResolve: desktopApi?.agent?.autoResolveUserGate ?? null,
  touchActivity: desktopApi?.agent?.touchUserGateActivity ?? null
});

export const USER_GATE_IDLE_MS = 10_000;

type VisibleGate = {
  readonly id: string;
  readonly kind: "clarification" | "permission" | "plan_review";
};

export const planReviewGateId = (sessionId: string): string => `plan-review:${sessionId}`;

export const useUserGateActivity = ({
  sessionId, permissionMode, showDecisions, showPermission, decisions, permissions, planReview, autoResolve, touchActivity
}: Pick<UserGateHostProps, "sessionId" | "permissionMode" | "showDecisions" | "showPermission" | "decisions" | "permissions" | "planReview" | "autoResolve" | "touchActivity">) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const lastActivityAtRef = useRef(Date.now());
  const inFlightRef = useRef(false);
  const visibleGates = useMemo<readonly VisibleGate[]>(() => {
    const gates: VisibleGate[] = [];
    if (showPermission) {
      for (const permission of permissions) {
        gates.push({ id: permission.id, kind: "permission" });
      }
    }
    if (showDecisions) {
      for (const decision of decisions) {
        gates.push({ id: decision.id, kind: "clarification" });
      }
    }
    if (planReview !== null && planReview.phase === "reviewing") {
      gates.push({ id: planReviewGateId(sessionId), kind: "plan_review" });
    }
    return gates;
  }, [decisions, permissions, planReview, sessionId, showDecisions, showPermission]);
  const gateKey = visibleGates.map((gate) => gate.id).join("|");

  useEffect(() => {
    lastActivityAtRef.current = Date.now();
  }, [gateKey]);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null || visibleGates.length === 0) {
      return;
    }
    const bump = (): void => {
      lastActivityAtRef.current = Date.now();
      const gateId = visibleGates[0]?.id;
      if (gateId !== undefined && touchActivity != null) {
        void touchActivity({ gateId });
      }
    };
    const events: Array<keyof HTMLElementEventMap> = [
      "pointerdown",
      "keydown",
      "input",
      "focusin"
    ];
    for (const event of events) {
      host.addEventListener(event, bump);
    }
    return () => {
      for (const event of events) {
        host.removeEventListener(event, bump);
      }
    };
  }, [touchActivity, visibleGates]);

  useEffect(() => {
    if (
      permissionMode !== "autonomous"
      || autoResolve == null
      || visibleGates.length === 0
    ) {
      return;
    }
    const tick = window.setInterval(() => {
      if (inFlightRef.current) {
        return;
      }
      if (Date.now() - lastActivityAtRef.current < USER_GATE_IDLE_MS) {
        return;
      }
      const gateId = visibleGates[0]?.id;
      if (gateId === undefined) {
        return;
      }
      inFlightRef.current = true;
      void autoResolve({ gateId }).finally(() => {
        inFlightRef.current = false;
        lastActivityAtRef.current = Date.now();
      });
    }, 250);
    return () => {
      window.clearInterval(tick);
    };
  }, [autoResolve, permissionMode, visibleGates]);

  return { hostRef, visibleGateCount: visibleGates.length };
};
