import { useEffect, useRef, useState } from "react";
import { useLocale } from "./locale";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";

export type DotSessionDeleteReason = "invalid" | "unknown" | "busy" | "failed" | "stale";
export type DotSessionDeleteRequest =
  | { action: "prepare"; sessionId: string }
  | { action: "cancel" | "commit"; sessionId: string; token: string };
export type DotSessionDeleteResult =
  | { kind: "ready"; token: string; sessionId: string }
  | { kind: "deleted"; sessionId: string; cleanupPending: boolean }
  | { kind: "cancelled" }
  | { kind: "error"; reason: DotSessionDeleteReason };
export type DotSessionDeleteKey = `dotSessionDelete.${DotSessionDeleteReason | "menu" | "title" | "warning" | "cancel" | "confirm" | "pending" | "cleanup"}`;
export type DotSessionDeleteApi = (request: DotSessionDeleteRequest) => Promise<DotSessionDeleteResult>;

type Props = {
  target: { id: string; title: string };
  api: DotSessionDeleteApi;
  t: (key: DotSessionDeleteKey, values?: Record<string, unknown>) => string;
  onClose: () => void;
  onDeleted: (id: string, cleanupPending: boolean) => void;
  returnFocus?: () => HTMLElement | null;
};

// Mount once per target (key=target.id), outside the closing menu subtree.
export function DotSessionDelete({ target, api, t, onClose, onDeleted, returnFocus }: Props) {
  useLocale();
  const sessionId = target.id;
  const [token, setToken] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState<DotSessionDeleteReason>();
  const sending = useRef(false), used = useRef<string | undefined>(undefined);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let live = true, ready: string | undefined;
    setReason(undefined);
    setToken(undefined);
    function invalidate(value: string) {
      void api({ action: "cancel", sessionId, token: value }).catch(() => {});
    }
    void api({ action: "prepare", sessionId }).then((r) => {
      if (r.kind === "ready" && r.sessionId === sessionId) {
        ready = r.token;
        if (live) setToken(ready); else invalidate(ready);
      } else if (live) setReason(r.kind === "error" ? r.reason : "failed");
    }).catch(() => { if (live) setReason("failed"); });
    return () => { live = false; if (ready && used.current !== ready) invalidate(ready); };
  }, [api, sessionId]);
  async function commit() {
    if (!token || sending.current) return;
    sending.current = true;
    used.current = token;
    setToken(undefined);
    setBusy(true);
    let result: DotSessionDeleteResult;
    try { result = await api({ action: "commit", token, sessionId }); }
    catch { result = { kind: "error", reason: "failed" }; }
    sending.current = false;
    setBusy(false);
    if (result.kind === "deleted" && result.sessionId === sessionId)
      onDeleted(sessionId, result.cleanupPending);
    else setReason(result.kind === "error" ? result.reason : "failed");
  }
  return (
    <AlertDialog open onOpenChange={(open) => { if (!open && !sending.current) onClose(); }}>
      <AlertDialogContent size="sm" initialFocus={cancel} finalFocus={returnFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle className="min-w-0 break-words [overflow-wrap:anywhere]">
            {t("dotSessionDelete.title", { title: target.title })}
          </AlertDialogTitle>
          <AlertDialogDescription>{t("dotSessionDelete.warning")}</AlertDialogDescription>
        </AlertDialogHeader>
        {reason && <Alert variant="destructive"><AlertDescription>{t(`dotSessionDelete.${reason}`)}</AlertDescription></Alert>}
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancel} disabled={busy}>{t("dotSessionDelete.cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={!token || busy} onClick={() => void commit()}>
            {t(busy ? "dotSessionDelete.pending" : "dotSessionDelete.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}