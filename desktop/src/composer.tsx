import {takeMessage,messageType} from "./reference-drag";
import { msg, useLocale, type Key } from "./locale";
import { Hint } from "./hint";
import { VerticalArea } from "./shared";
import { useLayoutEffect, useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  ShieldCheck, ShieldAlert, ShieldHalf,
  Paperclip,
  Plus,
  Settings,
  Square,
  X,
} from "lucide-react";
import {ReferenceEditor,marker,pattern} from "./inline-reference";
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
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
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
  draftKey: string;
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
  draftKey,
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
  const normalText = useState(() => api.readDraft(draftKey)),
    normalFiles = useState<FileRef[]>([]);
  // The first successful send gives a new chat its permanent session id.
  // Persist any text typed while the send was pending under that id.
  useLayoutEffect(() => {
    api.saveDraft(draftKey, normalText[0].replace(pattern,""));
  }, [api, draftKey, normalText[0]]);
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
    const text=editing?.message.text??"";
    setEditText((editing?.message.files??[]).filter(f=>!text.includes(marker(f))).map(marker).join("")+text);
    setEditFiles(editing?.message.files ?? []);
    if (editing) input.current?.focus();
  }, [editing, setEditText, setEditFiles]);
  const owned = useRef(new Set<string>());
  const cursor=useRef({from:0,to:0});
  const activeDraft=useRef(draft);
  activeDraft.current=draft;
  function insert(refs:FileRef[]){
    const current=activeDraft.current;
    if(!refs.length)return;
    const {from,to}=input.current&&input.current.value===current?{from:input.current.selectionStart,to:input.current.selectionEnd}:cursor.current;
    const added=refs.map(marker).join("");
    const next=current.slice(0,from)+added+current.slice(to);
    if(next.length>64000){void api.releaseFiles(refs.map(f=>f.id));report(Error(msg("send1To64000Characters")));return}
    activeDraft.current=next;
    cursor.current={from:from+added.length,to:from+added.length};
    refs.forEach(f=>owned.current.add(f.id));
    setFiles(old=>[...old,...refs].filter(f=>next.includes(marker(f))));
    set(next);
  }
  const insertRef=useRef(insert);
  insertRef.current=insert;
  useLayoutEffect(()=>api.subscribe(({reference})=>{if(reference)insertRef.current([reference])}),[api]);
  function changeReferences(next:string){
    activeDraft.current=next;
    for(const f of files)if(!next.includes(marker(f))&&owned.current.delete(f.id))void api.releaseFiles([f.id]);
    setFiles(old=>old.filter(f=>next.includes(marker(f))));
    set(next);
  }
  const alive = useRef(false);
  const ime = useRef(false);
  const busy = pending || running || inspecting;
  const ready = !!models && !busy && !!draft.trim();
  const current = models?.options.find((item) => item.id === models.current);
  const effort = models?.effort;
  const effortLabel = effort
    ? Object.hasOwn(levels, effort.current)
      ? msg(levels[effort.current])
      : effort.current
    : undefined;
  const providerGroups = Object.entries(
    Object.groupBy(models?.options ?? [], (m) => m.provider),
  ).filter((entry): entry is [string, Models["options"]] => !!entry[1]?.length);
  const [activeProvider, setActiveProvider] = useState("");
  const [modelAlignOffset, setModelAlignOffset] = useState(0);
  const modelTriggerRef = useRef<HTMLButtonElement>(null);
  const rightPaneRef = useRef<HTMLDivElement>(null);
  const measureModelOffset = () => {
    const el = modelTriggerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const viewWidth = el.ownerDocument.documentElement.clientWidth;
    const popoverWidth = Math.min(460, viewWidth - 32);
    const spaceRight = viewWidth - rect.right;
    const submenuClearance = 176;
    const neededShift = Math.max(0, submenuClearance - spaceRight);
    const maxShift = Math.max(0, rect.right - popoverWidth - 16);
    return Math.round(Math.min(neededShift, maxShift));
  };
  const lastPointerRef = useRef<{ x: number; y: number } | undefined>(
    undefined,
  );
  const hoverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cancelHover = () => {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = undefined;
    }
  };
  const inSafeTriangle = (x: number, y: number) => {
    const prev = lastPointerRef.current;
    const rect = rightPaneRef.current?.getBoundingClientRect();
    if (!prev || !rect || x <= prev.x) return false;
    const ax = prev.x;
    const ay = prev.y;
    const bx = rect.left;
    const by = rect.top;
    const cx = rect.left;
    const cy = rect.bottom;
    const sign = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
      (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
    const d1 = sign(x, y, ax, ay, bx, by);
    const d2 = sign(x, y, bx, by, cx, cy);
    const d3 = sign(x, y, cx, cy, ax, ay);
    const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
    const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
    return !(hasNeg && hasPos);
  };
  const commitProvider = (provider: string) => {
    cancelHover();
    setActiveProvider(provider);
  };
  const handleProviderPointerMove = (
    provider: string,
    clientX: number,
    clientY: number,
  ) => {
    if (provider === selectedProvider) {
      cancelHover();
      lastPointerRef.current = { x: clientX, y: clientY };
      return;
    }
    if (inSafeTriangle(clientX, clientY)) {
      cancelHover();
      hoverTimer.current = setTimeout(() => {
        hoverTimer.current = undefined;
        setActiveProvider(provider);
      }, 220);
      return;
    }
    lastPointerRef.current = { x: clientX, y: clientY };
    commitProvider(provider);
  };
  useEffect(() => cancelHover, []);
  const selectedProvider =
    providerGroups.find(([provider]) => provider === activeProvider)?.[0] ??
    providerGroups.find(([provider]) => provider === current?.provider)?.[0] ??
    providerGroups[0]?.[0] ??
    "";
  const activeGroup = providerGroups.find(
    ([provider]) => provider === selectedProvider,
  );
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (owned.current.size) void api.releaseFiles([...owned.current]);
    };
  }, [api]);

  async function png(image: File) {
    if (image.size > 20 * 1024 * 1024) throw Error(msg("pasteLimit"));
    if (image.type === "image/png") return new Uint8Array(await image.arrayBuffer());
    const bitmap = await createImageBitmap(image);
    try {
      if (bitmap.width * bitmap.height > 64000000) throw Error(msg("fileInvalid"));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
      return new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
    } finally { bitmap.close(); }
  }
  function receive(data: DataTransfer) {
    const images = Array.from(data.files).filter(f => /^image\/(png|jpeg|webp|bmp)$/.test(f.type));
    if (!images.length || pending) return false;
    void (async () => {
      for (const image of images) if (alive.current) await pick(image);
    })();
    return true;
  }
  async function pick(image?: File) {
    try {
      const refs = image ? await api.pasteImage(await png(image)) : await api.pickFiles();
      if (!alive.current) return void api.releaseFiles(refs.map((f) => f.id));
      insertRef.current(refs);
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
      if (api.readDraft(draftKey) === draft.replace(pattern,"") || (alive.current && draftKey.startsWith("new:"))) api.saveDraft(draftKey, "");
      set((old) => (old === draft ? "" : old));
      setFiles([]);
    }
  }
  return (
    <>
      <form
        onDragOver={event => {
          if(event.dataTransfer.types.some(t=>[messageType,"Files","application/x-lyra-reference"].includes(t)))event.preventDefault();
        }}
        onDrop={event => {
          const message=takeMessage(event.dataTransfer);
          if(message){
            event.preventDefault();
            if(!pending)void api.quoteMessage(message.id,message.role,message.text,false).catch(report);
            return;
          }
          const token=event.dataTransfer.getData("application/x-lyra-reference");
          if(!token&&!event.dataTransfer.types.includes("Files"))return;
          event.preventDefault();
          if(pending)return;
          if(token)void api.dropReference(token).catch(report);
          else {
            const files=Array.from(event.dataTransfer.files);
            void api.dropFiles(files).then(async refs=>{
              if(refs===null){
                for(const file of files) if(alive.current) await pick(file);
              } else if(alive.current) insertRef.current(refs);
              else await api.releaseFiles(refs.map(f=>f.id));
            }).catch(report);
          }
        }}
        onSubmit={(event) => {
          event.preventDefault();
          if (editing) {
            if (ready) void previewChanges(editing);
          } else void submit();
        }}
      >
        <InputGroup data-composer="">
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
          <VerticalArea className="w-full min-w-0 **:data-[slot=scroll-area-viewport]:max-h-[30svh]">
            {files.length?<ReferenceEditor value={draft} files={files} cursor={cursor} change={changeReferences} paste={receive} cancel={cancel} locked={!!editing&&pending}/>:<InputGroupTextarea
              onPaste={(event) => {
                if (!event.currentTarget.readOnly && receive(event.clipboardData)) event.preventDefault();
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
            />}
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
              <DropdownMenu
                modal={false}
                onOpenChange={(open) => {
                  cancelHover();
                  lastPointerRef.current = undefined;
                  if (open) {
                    setModelAlignOffset(measureModelOffset());
                    setActiveProvider(
                      current?.provider ?? providerGroups[0]?.[0] ?? "",
                    );
                  }
                }}
              >
                <Hint
                  label={
                    effortLabel
                      ? msg("switchModel") +
                        " · " +
                        msg("effort") +
                        " " +
                        effortLabel
                      : msg("switchModel")
                  }
                >
                  <DropdownMenuTrigger
                    disabled={busy}
                    render={
                      <InputGroupButton
                        ref={modelTriggerRef}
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
                  align="end"
                  alignOffset={modelAlignOffset}
                  side="top"
                  sideOffset={6}
                  className="w-[min(460px,calc(100vw-2rem))] overflow-hidden p-0"
                >
                  <div className="flex h-[min(360px,var(--available-height))]">
                    <div className="flex w-40 shrink-0 flex-col border-r border-border/50 p-1.5">
                      <VerticalArea className="min-h-0 flex-1">
                        <div className="flex flex-col gap-0.5">
                          {providerGroups.map(([provider, items]) => {
                            const selected = provider === selectedProvider;
                            const hasCurrent = items.some(
                              (item) => item.id === models.current,
                            );
                            return (
                              <DropdownMenuItem
                                key={provider}
                                closeOnClick={false}
                                onPointerMove={(event) =>
                                  handleProviderPointerMove(
                                    provider,
                                    event.clientX,
                                    event.clientY,
                                  )
                                }
                                onPointerLeave={cancelHover}
                                onFocus={() => commitProvider(provider)}
                                onClick={() => commitProvider(provider)}
                                className={
                                  selected
                                    ? "bg-accent font-medium text-accent-foreground"
                                    : "text-muted-foreground"
                                }
                              >
                                <span className="min-w-0 flex-1 truncate">
                                  {items[0].label}
                                </span>
                                {hasCurrent && (
                                  <span
                                    aria-hidden="true"
                                    className="ml-auto size-1.5 shrink-0 rounded-full bg-chart-2"
                                  />
                                )}
                              </DropdownMenuItem>
                            );
                          })}
                        </div>
                      </VerticalArea>
                      <DropdownMenuSeparator className="mx-0 my-1.5" />
                      <DropdownMenuItem onClick={settings}>
                        <Settings />
                        {msg("manageModels")}
                      </DropdownMenuItem>
                    </div>
                    <div
                      ref={rightPaneRef}
                      onPointerEnter={cancelHover}
                      className="flex min-w-0 flex-1 flex-col p-1.5"
                    >
                      {activeGroup && (
                        <DropdownMenuGroup className="flex min-h-0 flex-1 flex-col">
                          <DropdownMenuLabel className="flex items-center justify-between gap-2 px-2 py-1.5">
                            <span className="truncate">
                              {activeGroup[1][0].label}
                            </span>
                            <span className="shrink-0 tabular-nums">
                              {activeGroup[1].length}
                            </span>
                          </DropdownMenuLabel>
                          <VerticalArea className="min-h-0 flex-1">
                            <DropdownMenuRadioGroup
                              value={models.current}
                              onValueChange={(id) => change("switchModel", id)}
                              className="flex flex-col gap-0.5"
                            >
                              {activeGroup[1].map((item) =>
                                item.id === models.current && effort ? (
                                  <DropdownMenuSub key={item.id}>
                                    <DropdownMenuSubTrigger className="bg-accent/60 font-medium text-accent-foreground">
                                      <span className="min-w-0 flex-1 truncate">
                                        {item.model}
                                      </span>
                                      <span className="shrink-0 text-xs font-normal text-muted-foreground">
                                        {effortLabel}
                                      </span>
                                      <Check className="size-4 shrink-0" />
                                    </DropdownMenuSubTrigger>
                                    <DropdownMenuSubContent
                                      side="right"
                                      align="start"
                                      sideOffset={4}
                                      className="w-40 overflow-hidden"
                                    >
                                      <DropdownMenuGroup>
                                        <DropdownMenuLabel>
                                          {msg("reasoningEffort")}
                                        </DropdownMenuLabel>
                                        <DropdownMenuRadioGroup
                                          value={effort.current}
                                          onValueChange={(value) =>
                                            change("effort", value)
                                          }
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
                                      </DropdownMenuGroup>
                                    </DropdownMenuSubContent>
                                  </DropdownMenuSub>
                                ) : (
                                  <DropdownMenuRadioItem
                                    key={item.id}
                                    value={item.id}
                                    closeOnClick
                                  >
                                    <span className="truncate">
                                      {item.model}
                                    </span>
                                  </DropdownMenuRadioItem>
                                ),
                              )}
                            </DropdownMenuRadioGroup>
                          </VerticalArea>
                        </DropdownMenuGroup>
                      )}
                    </div>
                  </div>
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
  const [confirmAdmin,showConfirmAdmin]=useState(false);
  const [pendingMode,setPendingMode]=useState<"full_auto"|"autonomous">();
  const authorize=(action:"clear"|"enable",password?:string,confirmed?:boolean)=>{
    wait(true);
    showAuth(false);
    showConfirmAdmin(false);
    void api.adminSession(action,password,confirmed).then(updateAdmin).catch(report).finally(()=>wait(false));
  };
  const applyPolicy=(next:"approval"|"full_auto"|"autonomous",confirmed?:boolean)=>{
    wait(true);
    setPendingMode(undefined);
    void api.policy(next,confirmed).then(set).catch(report).finally(()=>wait(false));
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
    <AlertDialog open={!!pendingMode} onOpenChange={(open)=>{if(!open)setPendingMode(undefined)}}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {pendingMode ? msg(`dotPolicy.${pendingMode}`) : msg("dotPolicy.title")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {pendingMode
              ? msg(`dotPolicy.detail.${pendingMode}`) + " " + msg("dotPolicy.scope")
              : msg("dotPolicy.scope")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{msg("cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={()=>{if(pendingMode)applyPolicy(pendingMode,true)}}>
            {msg("applyMode")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <AlertDialog open={confirmAdmin} onOpenChange={showConfirmAdmin}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{msg("adminConfirm")}</AlertDialogTitle>
          <AlertDialogDescription>{msg("adminScope")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{msg("cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={()=>authorize("enable",undefined,true)}>
            {msg("adminAccess")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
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
              if (value === "full_auto" || value === "autonomous") {
                setPendingMode(value);
                return;
              }
              applyPolicy("approval");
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
          <DropdownMenuItem onClick={()=>admin.active?authorize("clear"):admin.native?showConfirmAdmin(true):showAuth(true)}>
            <ShieldCheck/>{msg(admin.active?"revokeAdmin":"adminAccess")}
          </DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  );
}
