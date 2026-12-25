import { msg, useLocale } from "./locale";
import { createContext, useContext, useState } from "react";
import { Marker, MarkerContent } from "@/components/ui/marker";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogHeader,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import {
  Item,
  ItemGroup,
  ItemContent,
  ItemTitle,
  ItemActions,
} from "@/components/ui/item";
import { Badge } from "@/components/ui/badge";
import type { API, RecoveryPreview } from "./api";
import { VerticalArea, errorText } from "./shared";

export const CheckpointActions = createContext<{
  api: API;
  sessionId: string;
  disabled: boolean;
  done: () => void;
  fail: (message: string) => void;
} | null>(null);
export function Checkpoint({ id }: { id: string }) {
  useLocale();
  const action = useContext(CheckpointActions);
  const [preview, show] = useState<RecoveryPreview>();
  const [busy, wait] = useState(false);
  if (!action) return null;
  const { api, sessionId, disabled, done, fail } = action;
  async function inspect() {
    wait(true);
    try {
      show(await api.preview(sessionId, id));
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  async function restore(scope: "workspace" | "conversation") {
    if (!preview || busy || disabled) return;
    wait(true);
    try {
      await api.restore(sessionId, preview.token, scope);
      done();
    } catch (e) {
      fail(errorText(e));
    } finally {
      show(undefined);
      wait(false);
    }
  }
  return (
    <>
      <Marker variant="separator">
        <MarkerContent className="inline-flex items-center gap-2">
          {msg("beforeThisTurn")}
          <Button
            size="xs"
            variant="outline"
            aria-label={msg("restoreToBeforeThisTurn")}
            disabled={busy || disabled}
            onClick={inspect}
          >
            {msg("restore")}
          </Button>
        </MarkerContent>
      </Marker>
      <RecoveryDialog
        preview={preview}
        busy={busy}
        disabled={disabled}
        show={show}
        restore={restore}
      />
    </>
  );
}

export type RecoveryScope = "workspace" | "conversation";
export function RecoveryDialog({
  preview,
  busy,
  disabled,
  show,
  restore,
  retry = false,
  editing = false,
}: {
  preview?: RecoveryPreview;
  busy: boolean;
  disabled: boolean;
  show: (value: undefined) => void;
  restore: (scope: RecoveryScope) => void;
  retry?: boolean;
  editing?: boolean;
}) {
  return (
    <AlertDialog
      open={!!preview}
      onOpenChange={(open) => {
        if (!open && !busy) show(undefined);
      }}
    >
      <AlertDialogContent>
        <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-[55dvh]">
          <div className="flex flex-col gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>
                {retry
                  ? msg("rewindAndRegenerate")
                  : editing
                    ? msg("rewindAndResendThisMessage")
                    : msg("restoreToBeforeThisTurnLabel")}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {msg("rewindSummary", { total: preview?.count ?? 0 })}
                {preview?.files.length
                  ? preview.allowFiles
                    ? msg("rewindingChatOnlyKeepsYourFiles")
                    : msg("someFilesCannotBeRestoredSafely")
                  : msg("noFileChangesToRestore")}
                {preview?.warnings.map((note) => (
                  <span className="block" key={note}>
                    {note}
                  </span>
                ))}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {!!preview?.files.length && (
              <>
                <ItemTitle>
                  {msg("filesInCheckpoint", { total: preview.files.length })}
                </ItemTitle>

                <ItemGroup>
                  {preview.files.map((f) => (
                    <Item key={f.path} size="sm">
                      <ItemContent className="min-w-0">
                        <ItemTitle className="line-clamp-none wrap-anywhere">
                          {f.path}
                        </ItemTitle>
                      </ItemContent>
                      <ItemActions>
                        <Badge
                          variant={
                            f.action === "removeCreatedFile"
                              ? "destructive"
                              : "secondary"
                          }
                        >
                          {
                            {
                              writePreviousContent: msg("overwrite"),
                              recreateFile: msg("recreate"),
                              removeCreatedFile: msg("delete"),
                              unavailable: msg("unsafeToRestore"),
                            }[f.action]
                          }
                        </Badge>
                      </ItemActions>
                    </Item>
                  ))}
                </ItemGroup>
              </>
            )}
          </div>
        </VerticalArea>
        <AlertDialogFooter className="flex-wrap">
          <AlertDialogCancel disabled={busy}>{msg("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="outline"
            disabled={busy || disabled}
            onClick={() => restore("conversation")}
          >
            {msg("rewindChatOnly")}
          </AlertDialogAction>
          {!!preview?.files.length && (
            <AlertDialogAction
              variant="destructive"
              disabled={busy || disabled || !preview.allowFiles}
              onClick={() => restore("workspace")}
            >
              {msg("rewindChatAndFiles")}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
