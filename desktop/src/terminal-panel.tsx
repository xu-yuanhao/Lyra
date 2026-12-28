import {dragReference} from "./reference-drag";
import {ContextMenu as Context} from "@base-ui/react/context-menu";
import { rowAction } from "./sidebar-action";
import { msg, useLocale } from "./locale";
import { Hint } from "./hint";
import { SidebarResize } from "./sidebar-resize";
import { DialogHeading } from "./dialog-heading";
import {
  WorkspacePage,
  WorkspaceHeader,
  WorkspaceContent,
} from "./workspace-page";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Pencil,
  ChevronDown,
  Plus,
  Columns2,
  Rows2,
  X,
  SquareTerminal,
  Terminal as TerminalIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "@/components/ui/resizable";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuAction,
  SidebarGroup,
  SidebarGroupContent,
  useSidebar,
} from "@/components/ui/sidebar";
import { Notice, VerticalArea, errorText } from "./shared";

export type Layout =
  | string
  | {
      key: string;
      orientation: "vertical" | "horizontal";
      a: Layout;
      b: Layout;
    };
type Profile = { id: string; label: string };
export type Group = {
  shellName?: string;
  id: string;
  title: string;
  layout: Layout;
};
const terminals=new Map<string,Terminal>();
function paneText(id:string){
  const term=terminals.get(id);
  if(!term)return;
  const buffer=term.buffer.active;
  const text=term.getSelection() || Array.from({length:term.rows},(_,i)=>buffer.getLine(buffer.viewportY+i)?.translateToString(true)).join("\n").trim();
  return text;
}
function quotePane(api:TerminalBridge,id:string){
  return api.command("quote-pane",id,paneText(id)??"");
}
export type TerminalBridge = {
  command(action:"quote-pane",id:string,text:string):Promise<void>;
  command(action: "shell-profiles", id: string): Promise<Profile[]>;
  command(
    action: "new-terminal" | "rename-group",
    id: string,
    value: string,
  ): Promise<void>;
  command(
    action: "select-group" | "close-group" | "split" | "close-pane",
    id: string,
    value?: "vertical" | "horizontal",
  ): Promise<string | undefined>;
  command(
    action: "write" | "resize",
    id: string,
    value: string | { cols: number; rows: number },
  ): Promise<unknown>;
  terminal(
    id: string,
    listener: (kind: string, data: string, code: number | null) => void,
  ): () => void;
};

// Convert the shared CSS colors to sRGB for the terminal's color parser.
function theme() {
  const vars = getComputedStyle(document.documentElement);
  const ctx = document.createElement("canvas").getContext("2d")!;
  function color(token: string) {
    ctx.fillStyle = vars.getPropertyValue(token).trim();
    ctx.fillRect(0, 0, 1, 1);
    return (
      "#" +
      Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3), (v) =>
        v.toString(16).padStart(2, "0"),
      ).join("")
    );
  }
  const background = color("--background"),
    foreground = color("--foreground");
  return {
    background,
    foreground,
    cursor: foreground,
    cursorAccent: background,
    selectionBackground: color("--muted"),
  };
}

function Pane({
  focused,
  id,
  api,
  active,
}: {
  focused: boolean;
  id: string;
  api: TerminalBridge;
  active: boolean;
}) {
  useLocale();
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<{ term: Terminal; fit: FitAddon } | null>(null);
  const [error, fail] = useState("");
  const [exit, setExit] = useState("");
  useLayoutEffect(() => {
    const term = new Terminal({ theme: theme(), allowProposedApi: false });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host.current!);
    terminals.set(id,term);
    view.current = { term, fit };
    const observer = new MutationObserver(() => {
      term.options.theme = theme();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    const off = api.terminal(id, (kind, data, code) => {
      if (kind === "data") term.write(data);
      if (kind === "error") fail(msg("terminalConnectionFailed"));
      if (kind === "exit") {
        term.options.disableStdin = true;
        setExit(
          code == null
            ? msg("terminalExited")
            : msg("terminalExitedWithCode") + code,
        );
      }
    });
    return () => {
      off();
      observer.disconnect();
      terminals.delete(id);
      term.dispose();
      view.current = null;
    };
  }, [api, id]);
  useLayoutEffect(() => {
    if (!active || !view.current) return;
    fail("");
    const { term, fit } = view.current;
    const node = host.current!;
    let live = true;
    let size = "";
    function report(e: unknown) {
      if (live) fail(errorText(e));
    }
    function resize() {
      if (!node.clientWidth || !node.clientHeight) return;
      fit.fit();
      const { cols, rows } = term;
      const key = cols + "x" + rows;
      if (size === key) return;
      size = key;
      void api.command("resize", id, { cols, rows }).catch(report);
    }
    resize();

    const observer = new ResizeObserver(resize);
    observer.observe(node);
    let queue = Promise.resolve();
    const input = term.onData((data) => {
      queue = queue
        .then(async () => {
          for (let offset = 0; live && offset < data.length;) {
            let end = Math.min(offset + 32768, data.length);
            if (
              end < data.length &&
              data.charCodeAt(end - 1) >= 0xd800 &&
              data.charCodeAt(end - 1) <= 0xdbff
            )
              end--;
            const reply = await api.command("write", id, data.slice(offset, end));
            if (reply === "inactive") return;
            offset = end;
          }
        })
        .catch(report);
    });
    return () => {
      live = false;
      observer.disconnect();
      input.dispose();
    };
  }, [api, id, active]);
  useLayoutEffect(() => {
    if (active && focused) view.current?.term.focus();
  }, [active, focused]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Notice text={error || exit} ok={!error} />
      <Context.Root><Context.Trigger render={<div ref={host} className="min-h-0 flex-1" />}/>
        <DropdownMenuContent>
          <DropdownMenuItem onClick={()=>void quotePane(api,id)?.catch(e=>fail(errorText(e)))}>{msg("quoteChat")}</DropdownMenuItem>
          <DropdownMenuItem onClick={()=>void navigator.clipboard.writeText(view.current?.term.getSelection()||"")}>{msg("copy")}</DropdownMenuItem>
          <DropdownMenuItem onClick={()=>void navigator.clipboard.readText().then(s=>view.current?.term.paste(s))}>{msg("refPaste")}</DropdownMenuItem>
          <DropdownMenuItem onClick={()=>view.current?.term.selectAll()}>{msg("refSelectAll")}</DropdownMenuItem>
        </DropdownMenuContent></Context.Root>
    </div>
  );
}

const getActions = () =>
  [
    [msg("splitHorizontally"), Columns2, "split", "horizontal"],
    [msg("splitVertically"), Rows2, "split", "vertical"],
    [msg("closeActivePane"), X, "close-pane"],
  ] as const;

function leaves(node: Layout): string[] {
  return typeof node === "string"
    ? [node]
    : [...leaves(node.a), ...leaves(node.b)];
}

// Keep the xterm instance and scrollback mounted while the split tree changes.
function Surface({
  id,
  api,
  active,
  focused,
  select,
  layout,
}: {
  id: string;
  api: TerminalBridge;
  active: boolean;
  focused: boolean;
  select: (id: string) => void;
  layout: Layout;
}) {
  const [container] = useState(() => document.createElement("div"));
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const slot = document.getElementById("slot-" + id);
    if (!slot) return;
    container.className = "h-full min-h-0";
    if (container.parentNode !== slot) slot.append(container);
    setReady(true);
  }, [id, container, layout]);
  useLayoutEffect(() => {
    const activate = () => select(id);
    container.addEventListener("focusin", activate);
    container.addEventListener("pointerdown", activate);
    return () => {
      container.removeEventListener("focusin", activate);
      container.removeEventListener("pointerdown", activate);
      container.remove();
    };
  }, [container, id, select]);
  return ready
    ? createPortal(
        <Pane id={id} api={api} active={active} focused={focused} />,
        container,
      )
    : null;
}
function Split({ node }: { node: Layout }) {
  useLocale();
  if (typeof node === "string")
    return <div className="h-full min-h-0" id={"slot-" + node} />;
  return (
    <ResizablePanelGroup key={node.key} orientation={node.orientation}>
      <ResizablePanel minSize="10%">
        <Split node={node.a} />
      </ResizablePanel>
      <ResizableHandle withHandle />
      <ResizablePanel minSize="10%">
        <Split node={node.b} />
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
function TerminalGroup({
  title,
  layout,
  api,
  active,
}: {
  title: string;
  layout: Layout;
  api: TerminalBridge;
  active: boolean;
}) {
  useLocale();
  const ids = leaves(layout);
  const [focus, select] = useState(ids[0]);
  const current = ids.includes(focus) ? focus : ids[0];
  const [error, fail] = useState("");
  const actions = getActions();
  async function run([, , action, orientation]: (typeof actions)[number]) {
    try {
      const next = await api.command(action, current, orientation);
      if (next) select(next);
      fail("");
    } catch (e) {
      fail(errorText(e));
    }
  }
  return (
    <div className="flex h-full min-h-0 flex-col">
      <WorkspaceHeader
        label={msg("terminalSessions")}
        icon={<TerminalIcon />}
        current={title}
      >
        <ButtonGroup aria-label={msg("splitOptions")}>
          {actions.map((item) => {
            const [label, Icon] = item;
            return (
              <Tooltip key={label}>
                <TooltipTrigger
                  render={
                    <Button
                      aria-label={label}
                      variant="outline"
                      size="icon-sm"
                      onClick={() => void run(item)}
                    />
                  }
                >
                  <Icon />
                </TooltipTrigger>
                <TooltipContent side="bottom">{label}</TooltipContent>
              </Tooltip>
            );
          })}
        </ButtonGroup>
      </WorkspaceHeader>
      <Notice text={error} />
      <div className="min-h-0 min-w-0 flex-1 px-4 pb-4">
        <Split node={layout} />
        {ids.map((id) => (
          <Surface
            key={id}
            id={id}
            layout={layout}
            active={active}
            select={select}
            focused={current === id}
            api={api}
          />
        ))}
      </div>
    </div>
  );
}
type Props = {
  groups: Group[];
  selected: string;
  api: TerminalBridge;
  active: boolean;
};
function Sessions({ groups, selected, api, active }: Props) {
  useLocale();
  const { setOpenMobile } = useSidebar();
  const [error, fail] = useState("");
  const [profiles, list] = useState<Profile[]>();
  const [editing, edit] = useState<Group>();
  const [name, rename] = useState("");
  async function action(
    kind: "new-terminal" | "select-group" | "close-group" | "rename-group",
    id: string,
    value = "",
  ) {
    try {
      if (kind === "new-terminal" || kind === "rename-group")
        await api.command(kind, id, value);
      else await api.command(kind, id);
      if (kind === "rename-group") edit(undefined);
      if (kind !== "close-group") setOpenMobile(false);
      fail("");
    } catch (e) {
      fail(errorText(e));
    }
  }
  async function discover() {
    list(undefined);
    try {
      list(await api.command("shell-profiles", selected));
    } catch (e) {
      list([]);
      fail(errorText(e));
    }
  }
  return (
    <>
      <Sidebar variant="floating" collapsible="offcanvas" className="h-full">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu
                modal={false}
                onOpenChange={(open) => {
                  if (open) void discover();
                }}
              >
                <DropdownMenuTrigger
                  render={<SidebarMenuButton aria-label={msg("newTerminal")} />}
                >
                  <Plus />
                  <span>{msg("newTerminal")}</span>
                  <ChevronDown className="ml-auto" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {profiles?.length ? (
                    profiles.map((p) => (
                      <DropdownMenuItem
                        key={p.id}
                        onClick={() =>
                          void action("new-terminal", selected, p.id)
                        }
                      >
                        <SquareTerminal />
                        {p.label}
                      </DropdownMenuItem>
                    ))
                  ) : (
                    <DropdownMenuItem disabled>
                      {profiles ? msg("noShellsFound") : msg("detecting")}
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent className="overflow-hidden">
          <VerticalArea className="min-h-0 flex-1">
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {groups.map((group) => (
                    <SidebarMenuItem key={group.id} {...dragReference("quote-pane",leaves(group.layout)[0],()=>paneText(leaves(group.layout)[0])??"")}>
                      <Context.Root><Context.Trigger render={<SidebarMenuButton aria-label={msg("actionsFor")+group.title}
                        isActive={group.id === selected}
                        onClick={() => void action("select-group", group.id)}
                      >
                        <SquareTerminal />
                        <span>{group.title}</span>
                      </SidebarMenuButton>}/><DropdownMenuContent
                          side="bottom"
                          align="start"
                          className="w-48"
                        >
                          <DropdownMenuItem onClick={()=>void quotePane(api,leaves(group.layout)[0])}>{msg("quoteChat")}</DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              edit(group);
                              rename(group.title);
                            }}
                          >
                            <Pencil />
                            {msg("rename")}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => void action("close-group", group.id)}
                          >
                            <X />
                            {msg("closeTerminal")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </Context.Root>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </VerticalArea>
        </SidebarContent>
        <SidebarResize />
      </Sidebar>
      <WorkspaceContent>
        <Notice text={error} />
        {groups.map((group) => (
          <div
            key={group.id}
            hidden={group.id !== selected}
            className="min-h-0 flex-1"
          >
            <TerminalGroup
              title={group.title}
              layout={group.layout}
              active={active && group.id === selected}
              api={api}
            />
          </div>
        ))}
      </WorkspaceContent>
      <Dialog
        open={!!editing && active}
        onOpenChange={(open) => {
          if (!open) edit(undefined);
        }}
      >
        <DialogContent showCloseButton={false}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (editing) void action("rename-group", editing.id, name);
            }}
            className="flex flex-col gap-4"
          >
            <DialogHeading
              title={msg("renameTerminal")}
              description={msg("clearToRestoreTheShellName")}
            />
            <Field>
              <FieldLabel htmlFor="terminal-name">{msg("name")}</FieldLabel>
              <Input
                id="terminal-name"
                autoFocus
                maxLength={80}
                value={name}
                onFocus={(e) => e.target.select()}
                onChange={(e) => rename(e.target.value)}
              />
            </Field>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>
                {msg("cancel")}
              </DialogClose>
              <Button type="submit">{msg("save")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
export default function TerminalPanel(props: Props) {
  useLocale();
  return (
    <WorkspacePage>
      <Sessions {...props} />
    </WorkspacePage>
  );
}
