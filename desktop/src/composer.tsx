import { msg, useLocale, type Key } from "./locale";
import { Hint } from "./hint";
import { VerticalArea } from "./shared";
import { useLayoutEffect, useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ChevronDown,
  ShieldCheck, ShieldAlert, ShieldHalf,
  Paperclip,
  Plus,
  Settings,
  Square,
  X,
} from "lucide-react";
import {
  Attachment,
  AttachmentAction,
  AttachmentActions,
  AttachmentContent,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupTextarea,
  InputGroupButton,
} from "@/components/ui/input-group";
import type { API, Models, FileRef, MessageData } from "./api";

import { RecoveryDialog, type RecoveryScope } from "./checkpoint";
import type { RecoveryPreview } from "./api";
export type EditDraft = {
  sessionId: string;
  message: MessageData;
  token: string;
  count: number;
};
type Props = {
  editing?: EditDraft;
  cancelEdit: () => void;
  api: API;
  models?: Models;
  running: boolean;
  pending: boolean;
  settings: () => void;
  report: (error: unknown) => void;
  send: (
    text: string,
    ids: string[],
    recovery?: { token: string; scope: RecoveryScope },
  ) => Promise<boolean>;
  change: (kind: "switchModel" | "effort", value: string) => Promise<void>;
  stop: () => void;
};

const levels: Record<string, Key> = {
  default: "default",
  minimal: "minimal",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "extraHigh",
};

// Official Base UI patterns: Chat, Prompt Input and Model Selector.
export function Composer({
  editing,
  cancelEdit,
  api,
  models,
  running,
  pending,
  settings,
  report,
  send,
  change,
  stop,
}: Props) {
  useLocale();
  const normalText = useState(""),
    normalFiles = useState<FileRef[]>([]);
  const editText = useState(""),
    editFiles = useState<FileRef[]>([]);
  const [draft, set] = editing ? editText : normalText;
  const [files, setFiles] = editing ? editFiles : normalFiles;
  const input = useRef<HTMLTextAreaElement>(null);
  const [confirm, ask] = useState<RecoveryPreview>();
  const [inspecting, inspect] = useState(false);
  const setEditText = editText[1],
    setEditFiles = editFiles[1];
  useLayoutEffect(() => {
    ask(undefined);
    setEditText(editing?.message.text ?? "");
    setEditFiles(editing?.message.files ?? []);
    if (editing) input.current?.focus();
  }, [editing, setEditText, setEditFiles]);
  const owned = useRef(new Set<string>());
  const alive = useRef(false);
  const ime = useRef(false);
  const busy = pending || running || inspecting;
  const ready = !!models && !busy && !!draft.trim();
  const current = models?.options.find((item) => item.id === models.current);
  const effort = models?.effort;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (owned.current.size) void api.releaseFiles([...owned.current]);
    };
  }, [api]);

  async function pick(image?: File) {
    try {
      const refs = image ? await api.pasteImage(new Uint8Array(await image.arrayBuffer())) : await api.pickFiles();
      if (!alive.current) return void api.releaseFiles(refs.map((f) => f.id));
      refs.forEach((f) => owned.current.add(f.id));
      setFiles((old) => [...old, ...refs]);
    } catch (error) {
      report(error);
    }
  }

  function cancel() {
    if (!editing || busy) return;
    const release = files.filter((file) => owned.current.delete(file.id));
    if (release.length)
      void api.releaseFiles(release.map((file) => file.id)).catch(report);
    cancelEdit();
    input.current?.focus();
  }
  async function previewChanges(target: EditDraft) {
    inspect(true);
    try {
      ask(await api.preview(target.sessionId, target.message.id));
    } catch (e) {
      report(e);
    } finally {
      inspect(false);
    }
  }
  async function submit(scope?: RecoveryScope) {
    if (!ready || (editing && (!scope || !confirm))) return;
    ask(undefined);
    if (
      !(await send(
        draft,
        files.map((f) => f.id),
        confirm && scope ? { token: confirm.token, scope } : undefined,
      ))
    )
      return;
    for (const f of files) owned.current.delete(f.id);
    if (!editing) {
      set((old) => (old === draft ? "" : old));
      setFiles([]);
    }
  }
  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (editing) {
            if (ready) void previewChanges(editing);
          } else void submit();
        }}
      >
        <InputGroup>
          {editing && (
            <InputGroupAddon align="block-start">
              <InputGroupText>{msg("editMessage")}</InputGroupText>
              <Hint label={msg("cancelEdit")}>
                <InputGroupButton
                  type="button"
                  className="ml-auto"
                  aria-label={msg("cancelEdit")}
                  size="icon-sm"
                  disabled={busy}
                  onClick={cancel}
                >
                  <X />
                </InputGroupButton>
              </Hint>
            </InputGroupAddon>
          )}
          {!!files.length && (
            <InputGroupAddon align="block-start">
              <VerticalArea className="w-full min-w-0 **:data-[slot=scroll-area-viewport]:max-h-[15svh]">
                <div className="flex flex-wrap gap-2">
                  {files.map((file) => (
                    <Attachment key={file.id} size="sm" className="max-w-full">
                      <AttachmentMedia>
                        <Paperclip />
                      </AttachmentMedia>
                      <AttachmentContent>
                        <AttachmentTitle>{file.name}</AttachmentTitle>
                      </AttachmentContent>
                      <AttachmentActions>
                        <Hint label={msg("removeV0", { v0: file.name })}>
                          <AttachmentAction
                            type="button"
                            aria-label={msg("removeV0", { v0: file.name })}
                            disabled={pending}
                            onClick={() => {
                              owned.current.delete(file.id);
                              void api.releaseFiles([file.id]).catch(report);
                              setFiles((old) =>
                                old.filter((f) => f.id !== file.id),
                              );
                            }}
                          >
                            <X />
                          </AttachmentAction>
                        </Hint>
                      </AttachmentActions>
                    </Attachment>
                  ))}
                </div>
              </VerticalArea>
            </InputGroupAddon>
          )}
          <VerticalArea className="w-full min-w-0 **:data-[slot=scroll-area-viewport]:max-h-[30svh]">
            <InputGroupTextarea
              onPaste={(event) => {
                if(event.currentTarget.readOnly)return;
                const image=Array.from(event.clipboardData.files).find(file=>file.type==="image/png");
                if(!image)return;
                event.preventDefault();
                void pick(image);
              }}
              ref={input}
              readOnly={!!editing && pending}
              autoFocus
              value={draft}
              maxLength={64000}
              aria-label={msg("message")}
              placeholder={msg("messageLyra")}
              className="min-h-14"
              onChange={(e) => set(e.target.value)}
              onCompositionStart={() => {
                ime.current = true;
              }}
              onCompositionEnd={() => {
                ime.current = false;
              }}
              onKeyDown={(e) => {
                if (
                  e.key === "Escape" &&
                  editing &&
                  !e.nativeEvent.isComposing &&
                  !ime.current
                ) {
                  e.preventDefault();
                  cancel();
                  return;
                }
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !ime.current &&
                  !e.nativeEvent.isComposing &&
                  e.keyCode !== 229
                ) {
                  e.preventDefault();
                  if (!e.repeat) e.currentTarget.form?.requestSubmit();
                }
              }}
            />
          </VerticalArea>
          <InputGroupAddon align="block-end" className="min-w-0 pt-1">
            <DropdownMenu modal={false}>
              <Hint label={msg("addContext")}>
                <DropdownMenuTrigger
                  disabled={pending}
                  render={
                    <InputGroupButton
                      size="icon-sm"
                      variant="outline"
                      aria-label={msg("addContext")}
                    />
                  }
                >
                  <Plus />
                </DropdownMenuTrigger>
              </Hint>
              <DropdownMenuContent
                align="start"
                side="top"
                className="w-44 overflow-hidden"
              >
                <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-[min(50svh,var(--available-height))]">
                  <DropdownMenuItem onClick={()=>void pick()}>
                    <Paperclip />
                    {msg("addPhotosAndFiles")}
                  </DropdownMenuItem>
                </VerticalArea>
              </DropdownMenuContent>
            </DropdownMenu>
            <PolicyMenu api={api} disabled={busy} report={report} />
            {models?.options.length ? (
              <DropdownMenu modal={false}>
                <Hint label={msg("switchModel")}>
                  <DropdownMenuTrigger
                    disabled={busy}
                    render={
                      <InputGroupButton
                        size="sm"
                        variant="outline"
                        className="ml-auto min-w-0 shrink"
                        aria-label={msg("switchModel")}
                      />
                    }
                  >
                    <span className="truncate">
                      {current?.model ?? msg("chooseModel")}
                    </span>
                    <ChevronDown />
                  </DropdownMenuTrigger>
                </Hint>
                <DropdownMenuContent
                  align="start"
                  className="w-48 overflow-hidden"
                >
                  <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-[min(50svh,var(--available-height))]">
                    <DropdownMenuRadioGroup
                      value={models.current}
                      onValueChange={(id) => change("switchModel", id)}
                    >
                      {Object.entries(
                        Object.groupBy(models.options, (m) => m.provider),
                      ).map(
                        ([provider, items]) =>
                          items && (
                            <DropdownMenuGroup key={provider}>
                              <DropdownMenuLabel>
                                {items[0].label}
                              </DropdownMenuLabel>
                              {items.map((item) => (
                                <DropdownMenuRadioItem
                                  key={item.id}
                                  value={item.id}
                                  closeOnClick
                                >
                                  {item.model}
                                </DropdownMenuRadioItem>
                              ))}
                            </DropdownMenuGroup>
                          ),
                      )}
                    </DropdownMenuRadioGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={settings}>
                      <Settings />
                      {msg("manageModels")}
                    </DropdownMenuItem>
                  </VerticalArea>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <InputGroupButton
                size="sm"
                variant="outline"
                className="ml-auto"
                onClick={settings}
              >
                <Settings />
                {msg("configureModel")}
              </InputGroupButton>
            )}
            {effort && (
              <DropdownMenu modal={false}>
                <Hint label={msg("reasoningEffort")}>
                  <DropdownMenuTrigger
                    disabled={busy}
                    render={
                      <InputGroupButton
                        size="sm"
                        variant="outline"
                        aria-label={msg("reasoningEffort")}
                      />
                    }
                  >
                    <span className="text-muted-foreground">
                      {msg("effort")}
                    </span>
                    {Object.hasOwn(levels, effort.current)
                      ? msg(levels[effort.current])
                      : effort.current}
                    <ChevronDown />
                  </DropdownMenuTrigger>
                </Hint>
                <DropdownMenuContent
                  align="start"
                  className="w-36 overflow-hidden"
                >
                  <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-[min(50svh,var(--available-height))]">
                    <DropdownMenuRadioGroup
                      value={effort.current}
                      onValueChange={(value) => change("effort", value)}
                    >
                      {effort.options.map((value) => (
                        <DropdownMenuRadioItem
                          key={value}
                          value={value}
                          closeOnClick
                        >
                          {Object.hasOwn(levels, value)
                            ? msg(levels[value])
                            : value}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </VerticalArea>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {running ? (
              <Hint label={msg("stop")}>
                <InputGroupButton
                  type="button"
                  size="icon-sm"
                  variant="secondary"
                  aria-label={msg("stop")}
                  onClick={stop}
                >
                  <Square />
                </InputGroupButton>
              </Hint>
            ) : (
              <Hint label={editing ? msg("resend") : msg("send")}>
                <InputGroupButton
                  type="submit"
                  size="icon-sm"
                  variant="default"
                  aria-label={editing ? msg("resend") : msg("send")}
                  disabled={!ready}
                >
                  <ArrowUp />
                </InputGroupButton>
              </Hint>
            )}
          </InputGroupAddon>
        </InputGroup>
      </form>
      {editing && (
        <RecoveryDialog
          editing
          preview={confirm}
          show={ask}
          busy={busy}
          disabled={!ready}
          restore={submit}
        />
      )}
    </>
  );
}

import { Dialog as SystemDialog, DialogContent as SystemContent, DialogHeader as SystemHeader, DialogTitle as SystemTitle, DialogDescription as SystemDescription, DialogFooter as SystemFooter } from "@/components/ui/dialog";
import { Input as SystemInput } from "@/components/ui/input";
import { Button as SystemButton } from "@/components/ui/button";
function PolicyMenu({
  api,
  disabled,
  report,
}: {
  api: API;
  disabled: boolean;
  report: (e: unknown) => void;
}) {
  useLocale();
  const [admin,updateAdmin]=useState<{active:boolean;native:boolean}>();
  const [auth,showAuth]=useState(false);
  const authorize=(action:"clear"|"enable",password?:string)=>{
    wait(true);
    showAuth(false);
    void api.adminSession(action,password).then(updateAdmin).catch(report).finally(()=>wait(false));
  };
  const [mode, set] = useState<Awaited<ReturnType<API["policy"]>>>(),
    [saving, wait] = useState(false);
  useEffect(() => {
    let live = true;
    void api
      .policy()
      .then((v) => {
        if (live) set(v);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [api]);
  const label = mode
    ? msg(
        mode === "custom"
          ? "dotPolicy.customMode"
          : (("dotPolicy." + mode) as Key),
      )
    : msg("dotPolicy.title");
  return (
    <>
    <SystemDialog open={auth} onOpenChange={showAuth}>
      <SystemContent>
        <SystemHeader><SystemTitle>{msg("adminConfirm")}</SystemTitle><SystemDescription>{msg("adminScope")}</SystemDescription></SystemHeader>
        <form onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const password=String(new FormData(form).get("password")??"");form.reset();if(password)authorize("enable",password)}}>
          <SystemInput placeholder={msg("vaultPassword")} name="password" type="password" autoComplete="off" aria-label={msg("adminAccess")} autoFocus />
          <SystemFooter><SystemButton type="button" variant="outline" onClick={()=>showAuth(false)}>{msg("cancel")}</SystemButton><SystemButton type="submit">{msg("adminAccess")}</SystemButton></SystemFooter>
        </form>
      </SystemContent>
    </SystemDialog>
    <DropdownMenu modal={false} onOpenChange={open=>{if(open){updateAdmin(undefined);void api.adminSession("status").then(updateAdmin).catch(report)}}}>
      <Hint label={msg("dotPolicy.title") + " · " + label}>
        <DropdownMenuTrigger
          disabled={disabled || saving}
          render={
            <InputGroupButton
              size="icon-sm"
              variant="outline"
              aria-label={msg("dotPolicy.title") + " · " + label}
            />
          }
        >
          {mode==="full_auto"?<ShieldAlert className="text-destructive"/>:mode==="autonomous"?<ShieldHalf className="text-primary"/>:<ShieldCheck className="text-chart-2"/>}
        </DropdownMenuTrigger>
      </Hint>
      <DropdownMenuContent side="top" align="start">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{msg("dotPolicy.modes")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={mode ?? ""}
            onValueChange={(value) => {
              if (value === mode) return;
              wait(true);
              void api
                .policy(value as "approval" | "full_auto" | "autonomous")
                .then(set)
                .catch(report)
                .finally(() => wait(false));
            }}
          >
            {(["approval", "full_auto", "autonomous"] as const).map((key) => (
              <DropdownMenuRadioItem
                key={key}
                value={key}
                disabled={mode === "custom"}
              >
                {key==="full_auto"?<ShieldAlert className="text-destructive"/>:key==="autonomous"?<ShieldHalf className="text-primary"/>:<ShieldCheck className="text-chart-2"/>}{msg(`dotPolicy.${key}`)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          {mode === "custom" && <DropdownMenuLabel>{label}</DropdownMenuLabel>}
        </DropdownMenuGroup>
        {admin && (admin.active || mode==="full_auto" || mode==="autonomous") && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={()=>admin.active?authorize("clear"):admin.native?authorize("enable"):showAuth(true)}>
            <ShieldCheck/>{msg(admin.active?"revokeAdmin":"adminAccess")}
          </DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  );
}
