import { PlanBody } from "./plan-body";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { Spinner } from "@/components/ui/spinner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Notice } from "./shared";
import { useLocale } from "./locale";

type Target = { projectId: string; planId: string };
export type DotPlanRequest = Target &
  (
    | { action: "read" }
    | { action: "save"; baseVersionId: string; markdown: string }
    | { action: "prepareDelete" | "review"; baseVersionId: string }
    | {
        action: "delete" | "cancelDelete";
        baseVersionId: string;
        token: string;
      }
  );
type Failure = "invalid" | "scope" | "changed" | "unsupported" | "failed";
type Loaded = {
  kind: "plan";
  planId: string;
  version: string;
  markdown: string;
  title: string;
  annotationCount: number;
  canEdit: boolean;
  canDelete: boolean;
  canReview: boolean;
};
export type DotPlanResult =
  | Loaded
  | { kind: "error"; error: Failure }
  | { kind: "confirm"; token: string }
  | {
      kind: "saved";
      version: string;
      markdown: string;
      metadataPending: boolean;
    }
  | { kind: "deleted" | "cancelled" | "opened" };
export type DotPlanKey =
  `dotPlans.${"open" | "body" | "edit" | "cancel" | "save" | "delete" | "deleteTitle" | "deleteDescription" | "review" | "refresh" | "reading" | "details" | "readOnly" | "syncPending" | "savedReloadFailed" | Failure}`;
export type DotPlanAPI = (req: DotPlanRequest) => Promise<DotPlanResult>;
type Props = Target & {
  api: DotPlanAPI;
  t: (k: DotPlanKey, data?: { version: string; count: number }) => string;
  onDeleted: () => void;
  onReviewOpened: () => void;
};
export function DotPlans(props: Props) {
  // A plan/project change immediately unmounts all outstanding UI state and confirmation.
  return (
    <PlanDetail
      key={JSON.stringify([props.projectId, props.planId])}
      {...props}
    />
  );
}
function PlanDetail({
  projectId,
  planId,
  api,
  t,
  onDeleted,
  onReviewOpened,
}: Props) {
  useLocale();
  const [open, setOpen] = useState(false),
    [plan, setPlan] = useState<Loaded>(),
    [draft, setDraft] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [ticket, setTicket] = useState(""),
    [error, setError] = useState<Failure>(),
    [saveNotice, setSaveNotice] = useState<
      "syncPending" | "savedReloadFailed"
    >();
  const live = useRef(true),
    pending = useRef(false),
    input = useId(),
    trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const target = { projectId, planId };
  async function run(request: DotPlanRequest) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const r = await api(request);
      if (!live.current) return;
      if (r.kind === "saved") {
        // A committed revision is not an editable draft even if session sync
        // or the readback fails. Keep the verified version returned by core.
        setDraft(null);
        setPlan(
          (old) =>
            old && {
              ...old,
              version: r.version,
              markdown: r.markdown,
              canEdit: false,
              canDelete: false,
              canReview: false,
            },
        );
        setSaveNotice(r.metadataPending ? "syncPending" : undefined);
        if (r.metadataPending) return;
        const next = await api({ ...target, action: "read" }).catch(() => null);
        if (!live.current) return;
        if (next?.kind === "plan") setPlan(next);
        else setSaveNotice("savedReloadFailed");
        return;
      }
      if (r.kind === "error") {
        setError(r.error);
        return;
      }
      if (r.kind === "plan") {
        setPlan(r);
        setOpen(true);
        setDraft(null);
        setSaveNotice((old) => (old === "savedReloadFailed" ? undefined : old));
      }
      if (r.kind === "confirm") setTicket(r.token);
      if (r.kind === "deleted") {
        setOpen(false);
        setPlan(undefined);
        onDeleted();
      }
      if (r.kind === "opened") onReviewOpened();
    } catch {
      if (live.current) setError("failed");
    } finally {
      pending.current = false;
      if (live.current) setBusy(false);
    }
  }
  function cancelConfirmation() {
    if (!ticket || !plan || pending.current) return;
    const token = ticket;
    setTicket("");
    void run({
      ...target,
      action: "cancelDelete",
      baseVersionId: plan.version,
      token,
    });
    trigger.current?.focus();
  }
  return (
    <FieldGroup>
      <Notice text={error ? t(`dotPlans.${error}`) : ""} />
      <Notice ok text={saveNotice ? t(`dotPlans.${saveNotice}`) : ""} />
      {!open && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => void run({ ...target, action: "read" })}
        >
          {t("dotPlans.open")}
        </Button>
      )}
      {busy && <Spinner aria-label={t("dotPlans.reading")} />}
      {open && plan && (
        <>
          <Field>
            <FieldLabel htmlFor={input}>
              {plan.title || t("dotPlans.body")}
            </FieldLabel>
            <FieldDescription>
              {t("dotPlans.details", {
                version: plan.version,
                count: plan.annotationCount,
              })}
            </FieldDescription>
            {draft === null ? (
              <PlanBody heading={plan.title} text={plan.markdown} />
            ) : (
              <Textarea
                id={input}
                autoFocus
                disabled={busy}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            )}
            {!plan.canEdit && !plan.canDelete && (
              <FieldDescription>{t("dotPlans.readOnly")}</FieldDescription>
            )}
          </Field>
          <div className="flex flex-wrap gap-2">
            {draft === null ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void run({ ...target, action: "read" })}
                >
                  {t("dotPlans.refresh")}
                </Button>
                {plan.canEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setError(undefined);
                      setDraft(plan.markdown);
                    }}
                  >
                    {t("dotPlans.edit")}
                  </Button>
                )}
                {plan.canReview && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void run({
                        ...target,
                        action: "review",
                        baseVersionId: plan.version,
                      })
                    }
                  >
                    {t("dotPlans.review")}
                  </Button>
                )}
                {plan.canDelete && (
                  <Button
                    ref={trigger}
                    type="button"
                    variant="destructive"
                    disabled={busy}
                    onClick={() =>
                      void run({
                        ...target,
                        action: "prepareDelete",
                        baseVersionId: plan.version,
                      })
                    }
                  >
                    {t("dotPlans.delete")}
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setDraft(null);
                    setError(undefined);
                  }}
                >
                  {t("dotPlans.cancel")}
                </Button>
                <Button
                  type="button"
                  disabled={busy || !draft.trim() || draft === plan.markdown}
                  onClick={() =>
                    void run({
                      ...target,
                      action: "save",
                      baseVersionId: plan.version,
                      markdown: draft,
                    })
                  }
                >
                  {t("dotPlans.save")}
                </Button>
              </>
            )}
          </div>
          <AlertDialog
            open={!!ticket}
            onOpenChange={(v) => {
              if (!v) cancelConfirmation();
            }}
          >
            <AlertDialogContent size="sm" finalFocus={trigger}>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("dotPlans.deleteTitle")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {t("dotPlans.deleteDescription")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>
                  {t("dotPlans.cancel")}
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={busy}
                  onClick={() => {
                    const token = ticket;
                    setTicket("");
                    void run({
                      ...target,
                      action: "delete",
                      baseVersionId: plan.version,
                      token,
                    });
                  }}
                >
                  {t("dotPlans.delete")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </FieldGroup>
  );
}
