import {MoreRows} from "./more-rows";
import {dragReference} from "./reference-drag";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Camera, Layers, Bookmark, History } from "lucide-react";
import { Input } from "@/components/ui/input";
import { WorkTools, type Tools } from "./work-tools";
import { ChatEmpty } from "./chat-empty";
import { msg, useLocale } from "./locale";
import { Hint } from "./hint";
import {
  Sidebar,
  SidebarContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuAction,
  SidebarMenuItem,
  SidebarHeader,
  SidebarGroup,
  useSidebar,
} from "@/components/ui/sidebar";
import { SidebarResize } from "./sidebar-resize";
import {
  WorkspacePage,
  WorkspaceContent,
  WorkspaceHeader,
} from "./workspace-page";
import { VerticalArea } from "./shared";
import "./window.css";
import { Spinner } from "@/components/ui/spinner";
import {
  Activity,
  Component,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  lazy,
  Suspense,
} from "react";
import {
  Folder,
  FolderTree,
  Home as HomeIcon,
  Globe,
  Terminal,
  Settings,
  Plus,
  X,
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Search,
  ArrowRightIcon,
} from "lucide-react";
import { Tabs } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupInput,
  InputGroupAddon,
  InputGroupButton,
} from "@/components/ui/input-group";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyContent,
} from "@/components/ui/empty";
import { TabStrip } from "./tab-strip";

import { mount, Notice, errorText } from "./shared";
import type { API } from "./settings-panel";
const Manager = lazy(() => import("./file-manager"));
import { FileContext } from "./file-context";
const ProjectFiles = lazy(() => import("./project-files"));
const TerminalPanel = lazy(() => import("./terminal-panel"));
const SettingsPanel = lazy(() => import("./settings-panel"));
type Tab = {
  id: string;
  groups?: import("./terminal-panel").Group[];
  selected?: string;
  kind: "manager" | "files" | "browser" | "settings" | "terminal";
  icon?: string;
  restored?: string[]; requestFile?:{seq:number,key:string};
  env: string;
  envName?: string;
  profiles?: [string, string][];
  url: string;
  title: string;
  error: string;
  loading: boolean;
  back: boolean;
  forward: boolean;
  zoom: number;
  manual?: boolean;
  authorization?: boolean;
  marked: boolean;
  finding: boolean;
  matches?: string;
  revision: number;
};
import {
  engineNames,
  type Engine,
  type SearchSettings,
} from "./search-engines";
import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
type State = {
  canRestore: boolean;
  pendingClose?: { id: string; names: string };
  engine: Engine;
  browserId?: string;
  active: string;
  tabs: Tab[];
};
type Bridge = {observeFiles:(id:string,read:import("./file-context").Reader)=>()=>void} & Tools &
  API &
  import("./file-manager").ManagerBridge &
  import("./project-files").FileBridge &
  import("./terminal-panel").TerminalBridge & {
    command(action:"site-values",id:string,value:{url:string}):Promise<{id:string;label:string}[]>;
    command(action:"site-fill",id:string,value:{url:string;id:string}):Promise<void>;
    command(action:"clear-site",id:string,value:{url:string;confirmed:boolean}):Promise<void>;
    command(action: "builder-frame", id: string): Promise<string | undefined>;
    command(action: "capture-page", id: string): Promise<string | undefined>;
    command(
      action: string,
      id?: string,
      value?:
        | string
        | number
        | { x: number; y: number; width: number; height: number }
        | null,
    ): Promise<State | undefined>;
    command(
      action: "browser-library",
      id: string,
      value: { kind: string; query: string; limit: number },
    ): Promise<{ title: string; url: string }[]>;
    subscribe(listener: (state: State | null) => void): () => void;
  };
const api = (window as unknown as { settings: Bridge }).settings;
function profileLabel(t: Tab) {
  return (
    t.envName ??
    msg(
      t.env === "temporary"
        ? "temporary"
        : t.env === "work"
          ? "work"
          : "personal",
    )
  );
}
function BrowserSidebar({ tabs, tab }: { tabs: Tab[]; tab: Tab }) {
  useLocale();
  const { setOpenMobile } = useSidebar();
  const selected = useRef<HTMLButtonElement>(null);
  const [section, pick] = useState(""),
    [query, search] = useState(""),
    [limit, more] = useState(50),
    [items, list] = useState<{ title: string; url: string }[]>([]),
    [problem, issue] = useState("");
  useEffect(() => {
    if (!section) return;
    let active = true;
    const timer = setTimeout(
      () =>
        void api
          .command("browser-library", tab.id, { kind: section, query, limit })
          .then((data) => {
            if (active) list(data);
          })
          .catch((e) => {
            if (active) issue(errorText(e));
          }),
      150,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [section, query, limit, tab.id, tab.revision]);
  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest" });
  }, [tab.id]);
  return (
    <Sidebar variant="floating" collapsible="offcanvas" className="h-full">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              aria-label={msg("newTab")}
              onClick={() => {
                setOpenMobile(false);
                void api.command("new");
              }}
            >
              <Plus />
              {msg("newTab")}
            </SidebarMenuButton>
          </SidebarMenuItem>
          {(["bookmark", "history"] as const).map((k) => (
            <SidebarMenuItem key={k}>
              <SidebarMenuButton
                isActive={section === k}
                onClick={() => {
                  pick(section === k ? "" : k);
                  search("");
                  list([]);
                  more(50);
                  issue("");
                }}
              >
                {k === "bookmark" ? <Bookmark /> : <History />}
                {msg(k === "bookmark" ? "libraryMarks" : "libraryHistory")}
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="overflow-hidden">
        <VerticalArea className="min-h-0 flex-1">
          <SidebarGroup>
            {section ? (
              <SidebarMenu>
                <SidebarMenuItem>
                  <Input
                    aria-label={msg("librarySearch")}
                    placeholder={msg("librarySearch")}
                    value={query}
                    onChange={(e) => {
                      search(e.target.value);
                      more(50);
                    }}
                  />
                </SidebarMenuItem>
                {items.map((item) => (
                  <SidebarMenuItem key={item.url}>
                    <Hint align="start" label={item.url}>
                      <SidebarMenuButton
                        onClick={() => {
                          void api.command("library-open", tab.id, item.url);
                          pick("");
                          setOpenMobile(false);
                        }}
                      >
                        <Globe />
                        <span>{item.title}</span>
                      </SidebarMenuButton>
                    </Hint>
                    <SidebarMenuAction
                      showOnHover
                      aria-label={msg("removeEntry")}
                      onClick={() =>
                        void api
                          .command("remove-" + section, tab.id, item.url)
                          .catch((e) => issue(errorText(e)))
                      }
                    >
                      <X />
                    </SidebarMenuAction>
                  </SidebarMenuItem>
                ))}
                {!items.length && (
                  <SidebarMenuItem>
                    <SidebarMenuButton disabled>
                      {problem || msg("wkEmpty")}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )}
                {items.length === limit && (
                  <SidebarMenuItem>
                    <MoreRows cursor={limit} load={()=>more(n=>n+50)} />
                  </SidebarMenuItem>
                )}
              </SidebarMenu>
            ) : (
              <SidebarMenu aria-label={msg("browserTabs")}>
                {tabs.map((t) => (
                  <SidebarMenuItem key={t.id} {...(t.url&&!t.authorization?dragReference("quote-page",t.id,t.url):{})} onContextMenu={e=>{e.preventDefault();void api.command("browser-menu",t.id)}}>
                    <Hint
                      align="start"
                      label={profileLabel(t) + " · " + t.title}
                    >
                      <SidebarMenuButton
                        ref={tab.id === t.id ? selected : undefined}
                        isActive={tab.id === t.id}
                        aria-current={tab.id === t.id ? "page" : undefined}
                        onAuxClick={(e) => {
                          if (e.button === 1) void api.command("close", t.id);
                        }}
                        onClick={() => {
                          setOpenMobile(false);
                          void api.command("select", t.id);
                        }}
                      >
                        <span className="flex size-4 shrink-0 items-center justify-center group-hover/menu-item:opacity-0 group-focus-within/menu-item:opacity-0">
                          {t.loading ? (
                            <Spinner />
                          ) : !t.url ? (
                            <HomeIcon />
                          ) : t.icon ? (
                            <img className="size-4" alt="" src={t.icon} />
                          ) : (
                            <Globe />
                          )}
                        </span>
                        <span>{t.title}</span>
                      </SidebarMenuButton>
                    </Hint>
                    <Hint
                      align="start"
                      label={t.loading ? msg("stopLoading") : msg("refresh")}
                    >
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 opacity-0 group-hover/menu-item:pointer-events-auto group-hover/menu-item:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100"
                        aria-label={
                          t.loading ? msg("stopLoading") : msg("refresh")
                        }
                        onClick={() =>
                          void api.command(t.loading ? "stop" : "reload", t.id)
                        }
                      >
                        {t.loading ? <X /> : <RotateCw />}
                      </Button>
                    </Hint>
                    <Hint align="end" label={msg("close")}>
                      <SidebarMenuAction
                        aria-label={msg("closeLabel") + t.title}
                        onClick={() => api.command("close", t.id)}
                      >
                        <X />
                      </SidebarMenuAction>
                    </Hint>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            )}
          </SidebarGroup>
        </VerticalArea>
      </SidebarContent>
      <SidebarResize />
    </Sidebar>
  );
}
import { KeyRound, Hand, Trash2, Ellipsis, Star, ChevronUp, ZoomIn, ZoomOut } from "lucide-react";
import { BuildCanvas, isPreview } from "./build-canvas";
function Browser({
  tabs,canvas,showCanvas,
  tab,
  engine,
  changeEngine,
  overlay,
}: { tabs: Tab[]; canvas:boolean; showCanvas:(open:boolean)=>void; tab: Tab; overlay: boolean } & SearchSettings) {
  useLocale();
  const { isMobile, openMobile } = useSidebar();
  const [term, setTerm] = useState(""),
    [menu, setMenu] = useState(false);
  const [choices,setChoices]=useState<{id:string;label:string}[]>([]);
  useEffect(()=>{
    setChoices([]);
    if(!menu||!tab.manual||!tab.url.startsWith("https://"))return;
    let live=true;
    void api.command("site-values",tab.id,{url:tab.url}).then(rows=>{if(live)setChoices(rows)}).catch(e=>{if(live)fail(errorText(e))});
    return ()=>{live=false};
  },[menu,tab.id,tab.manual,tab.url]);
  const [operation, setOperation] = useState<
    "env-create" | "env-rename" | "env-delete"
  >();
  const [profileName, setProfileName] = useState("");
  const [profileError, setProfileError] = useState("");
  const [writing, setWriting] = useState(false);
  const [shot, setShot] = useState("");
  const [downloads, showDownloads] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const names = engineNames();
  const building = canvas && isPreview(tab);
  const obscured =
    building ||
    !!shot ||
    downloads ||
    choosing ||
    menu ||
    overlay ||
    (isMobile && openMobile);
  const [backdrop, paint] = useState("");
  useLayoutEffect(() => {
    if (!tab.url || !obscured) return;
    if(building){
      void api.command("overlay",tab.id,1);
      return ()=>{void api.command("overlay",tab.id,0)};
    }
    let live = true;
    void api
      .command("backdrop", tab.id)
      .then((image) => {
        if (!live) return;
        if (typeof image === "string") paint(image);
        else void api.command("overlay", tab.id, 1);
      })
      .catch(() => {
        if (live) void api.command("overlay", tab.id, 1);
      });
    return () => {
      live = false;
      paint("");
      void api.command("overlay", tab.id, 0);
    };
  }, [tab.id, building, obscured, tab.url]);
  const [draft, set] = useState(tab.url),
    [error, fail] = useState(""),
    [clearUrl, setClearUrl] = useState<string>();
  const surface = useRef<HTMLDivElement>(null);
  const home = !tab.url;
  const run = (action: string, value?: string | number) => {
    fail("");
    void api.command(action, tab.id, value).catch((e) => fail(errorText(e)));
  };
  useEffect(() => {
    set(tab.url);
    fail("");
  }, [tab.url]);
  useLayoutEffect(() => {
    const node = surface.current;
    if (!node) return;

    const layout = () => {
      const { x, y, width, height } = node.getBoundingClientRect();
      void api.command("layout", tab.id, { x, y, width, height });
    };
    const observer = new ResizeObserver(layout);
    observer.observe(node);
    layout();
    return () => observer.disconnect();
  }, [tab.id, home, tab.error, error, obscured, tab.finding]);
  const address = (
    <form
      className="min-w-0 w-full"
      onSubmit={(e) => {
        e.preventDefault();
        run("navigate", draft);
      }}
    >
      <InputGroup className={home ? "h-10" : undefined}>
        <InputGroupInput
          id="address"
          aria-label={msg("searchOrEnterURL")}
          autoFocus={home}
          autoComplete="off"
          spellCheck={false}
          placeholder={msg("searchOrEnterURL")}
          value={draft}
          onChange={(e) => set(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
        />
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupAddon align="inline-end">
          <DropdownMenu modal={false} onOpenChange={setChoosing}>
            <DropdownMenuTrigger
              render={
                <InputGroupButton
                  id="engine-menu"
                  aria-label={msg("searchEngine")}
                />
              }
            >
              {names[engine]}
              <ChevronDown />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup
                value={engine}
                onValueChange={(value) => {
                  fail("");
                  void changeEngine(value).catch((e) => fail(errorText(e)));
                }}
              >
                {Object.entries(names).map(([id, label]) => (
                  <DropdownMenuRadioItem closeOnClick key={id} value={id}>
                    {label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Hint label={msg("go")}>
            <InputGroupButton
              type="submit"
              size="icon-xs"
              aria-label={msg("go")}
              disabled={!draft.trim()}
            >
              <ArrowRightIcon />
            </InputGroupButton>
          </Hint>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
  if (home)
    return (
      <>
        <WorkspaceHeader current="" label={msg("browserTabs")} icon={<Globe />}>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={msg("browserEnv")}
                />
              }
            >
              <Layers />
              {profileLabel(tab)}
              <ChevronDown />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup
                value={tab.env}
                onValueChange={(v) => run("environment", v)}
              >
                {(["personal", "work", "temporary"] as const).map((e) => (
                  <DropdownMenuRadioItem key={e} value={e}>
                    {msg(e)}
                  </DropdownMenuRadioItem>
                ))}
                {tab.profiles?.map(([id, title]) => (
                  <DropdownMenuRadioItem key={id} value={id}>
                    {title}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              {(["env-create", "env-rename", "env-delete"] as const).map(
                (op) =>
                  (op === "env-create" || tab.envName) && (
                    <DropdownMenuItem
                      key={op}
                      onClick={() => {
                        setProfileName(
                          op === "env-create" ? "" : (tab.envName ?? ""),
                        );
                        setProfileError("");
                        setOperation(op);
                      }}
                    >
                      {msg(
                        op === "env-create"
                          ? "newProfile"
                          : op === "env-rename"
                            ? "rename"
                            : "delete",
                      )}
                    </DropdownMenuItem>
                  ),
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Dialog
            open={!!operation}
            onOpenChange={(open) => {
              if (!open && !writing) setOperation(undefined);
            }}
          >
            <DialogContent aria-describedby={undefined}>
              <DialogHeader>
                <DialogTitle>
                  {msg(
                    operation === "env-create"
                      ? "newProfile"
                      : operation === "env-rename"
                        ? "rename"
                        : "delete",
                  )}
                </DialogTitle>
              </DialogHeader>
              <form
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!operation || writing) return;
                  setWriting(true);
                  void api
                    .command(operation, tab.id, profileName)
                    .then(() => setOperation(undefined))
                    .catch((err) => setProfileError(errorText(err)))
                    .finally(() => setWriting(false));
                }}
              >
                {operation === "env-delete" ? (
                  <p>
                    {msg("envDelete")} {profileName}
                  </p>
                ) : (
                  <Input
                    autoFocus
                    aria-label={msg("name")}
                    placeholder={msg("name")}
                    maxLength={48}
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                  />
                )}
                <Notice text={profileError} />
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={writing}
                    onClick={() => setOperation(undefined)}
                  >
                    {msg("cancel")}
                  </Button>
                  <Button
                    type="submit"
                    disabled={writing || !profileName.trim()}
                    variant={
                      operation === "env-delete" ? "destructive" : "default"
                    }
                  >
                    {msg(operation === "env-delete" ? "delete" : "save")}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
          <WorkTools api={api} id={tab.id} overlay={showDownloads} />
        </WorkspaceHeader>
        <Empty className="justify-center-safe px-4 pb-14 pt-0">
          <ChatEmpty />
          <EmptyContent className="max-w-lg">
            {address}
            <Notice text={error} />
          </EmptyContent>
        </Empty>
      </>
    );
  return (
    <>
      <WorkspaceHeader
        current=""
        label={msg("browserTabs")}
        icon={<Globe />}
        toolbar
      >
        <Hint label={msg("back")}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={msg("back")}
            disabled={!tab.back}
            onClick={() => run("back")}
          >
            <ArrowLeft />
          </Button>
        </Hint>
        <Hint label={msg("forward")}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={msg("forward")}
            disabled={!tab.forward}
            onClick={() => run("forward")}
          >
            <ArrowRight />
          </Button>
        </Hint>
        {address}
        {tab.manual && <Button size="sm" onClick={()=>run("manual-end",tab.url)}>{msg("resumeBrowser")}</Button>}
        {isPreview(tab) && <Hint label={msg("buildCanvas")}>
          <Button size="icon-sm" variant={building?"secondary":"ghost"} aria-label={msg("buildCanvas")} aria-pressed={building} onClick={()=>showCanvas(!building)}><Layers /></Button>
        </Hint>}
        <Hint label={msg(tab.marked ? "unmarkPage" : "markPage")}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={msg(tab.marked ? "unmarkPage" : "markPage")}
            aria-pressed={tab.marked}
            onClick={() => run("mark")}
          >
            <Star fill={tab.marked ? "currentColor" : "none"} />
          </Button>
        </Hint>
        <DropdownMenu open={menu} onOpenChange={setMenu}>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={msg("pageActions")}
              />
            }
          >
            <Ellipsis />
          </DropdownMenuTrigger>
          <AlertDialog
            open={!!clearUrl}
            onOpenChange={(open) => {
              if (!open) setClearUrl(undefined);
            }}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{msg("clearSite")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {clearUrl
                    ? (() => {
                        try {
                          return new URL(clearUrl).origin + " · " + msg("clearSiteDetail");
                        } catch {
                          return msg("clearSiteDetail");
                        }
                      })()
                    : msg("clearSiteDetail")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{msg("cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => {
                    const target = clearUrl;
                    setClearUrl(undefined);
                    if (!target) return;
                    fail("");
                    void api
                      .command("clear-site", tab.id, {
                        url: target,
                        confirmed: true,
                      })
                      .catch((e) => fail(errorText(e)));
                  }}
                >
                  {msg("clearSite")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <DropdownMenuContent align="end">
            {!tab.authorization && <>
            <DropdownMenuItem onClick={()=>run(tab.manual?"manual-end":"manual-start",tab.url)}>
              <Hand />{msg(tab.manual?"resumeBrowser":"takeBrowser")}
            </DropdownMenuItem>
            {tab.manual && choices.map(row=><DropdownMenuItem key={row.id} onClick={()=>void api.command("site-fill",tab.id,{url:tab.url,id:row.id}).catch(e=>fail(errorText(e)))}>
              <KeyRound/>{msg("fillOnce")} · {row.label}
            </DropdownMenuItem>)}
            <DropdownMenuItem onClick={()=>setClearUrl(tab.url)}><Trash2/>{msg("clearSite")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            </>}
            <DropdownMenuItem
              onClick={() =>
                void api
                  .command("capture-page", tab.id)
                  .then((s) => {
                    if (s) setShot(s);
                  })
                  .catch((e) => fail(errorText(e)))
              }
            >
              <Camera />
              {msg("capturePage")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => run("find-open")}>
              <Search />
              {msg("pageFind")}
            </DropdownMenuItem>
            <DropdownMenuItem
              closeOnClick={false}
              onClick={() => run("zoom", -1)}
            >
              <ZoomOut />
              {msg("zoomOutPage")}
            </DropdownMenuItem>
            <DropdownMenuItem
              closeOnClick={false}
              onClick={() => run("zoom", 0)}
            >
              {msg("pageZoom")} {tab.zoom}%
            </DropdownMenuItem>
            <DropdownMenuItem
              closeOnClick={false}
              onClick={() => run("zoom", 1)}
            >
              <ZoomIn />
              {msg("zoomInPage")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <WorkTools api={api} id={tab.id} overlay={showDownloads} />
      </WorkspaceHeader>
      {tab.finding && (
        <InputGroup>
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            autoFocus
            value={term}
            aria-label={msg("pageFind")}
            placeholder={msg("pageFind")}
            onChange={(e) => {
              setTerm(e.target.value);
              run("find", e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter")
                run(e.shiftKey ? "find-back" : "find-next", term);
              if (e.key === "Escape") {
                setTerm("");
                run("find-close");
              }
            }}
          />
          <InputGroupAddon align="inline-end">
            {tab.matches}
            <InputGroupButton
              aria-label={msg("previousHit")}
              onClick={() => run("find-back", term)}
            >
              <ChevronUp />
            </InputGroupButton>
            <InputGroupButton
              aria-label={msg("nextHit")}
              onClick={() => run("find-next", term)}
            >
              <ChevronDown />
            </InputGroupButton>
            <InputGroupButton
              aria-label={msg("closeFind")}
              onClick={() => {
                setTerm("");
                run("find-close");
              }}
            >
              <X />
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      )}
      <Dialog
        open={!!shot}
        onOpenChange={(open) => {
          if (!open) {
            setShot("");
            run("release-shot");
          }
        }}
      >
        <DialogContent className="sm:max-w-3xl" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{msg("capturePage")}</DialogTitle>
          </DialogHeader>
          {shot && (
            <img
              className="max-h-[60vh] w-full object-contain"
              alt={msg("capturePage")}
              src={shot}
            />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => run("copy-shot")}>
              {msg("copy")}
            </Button>
            <Button onClick={() => run("save-shot")}>{msg("save")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Notice text={error || tab.error} />
      {!tab.error && (
        <div data-no-drag="" ref={surface} className="min-h-0 flex-1">
          {building && <BuildCanvas tabs={tabs} active={tab.id} read={(id)=>api.command("builder-frame",id)}
            close={()=>showCanvas(false)} select={(id)=>{showCanvas(false);void api.command("select",id)}}/>}
          {backdrop && (
            <img
              alt=""
              className={building?"hidden":"size-full"}
              src={backdrop}
              onLoad={() => void api.command("overlay", tab.id, 1)}
            />
          )}
        </div>
      )}
    </>
  );
}
// Keep the tab strip and adjacent sessions alive if one page fails to render.
class TabBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>{msg("tabFailedToLoad")}</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button
            variant="outline"
            onClick={() => this.setState({ failed: false })}
          >
            {msg("reloadTab")}
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
}
function Workspace() {
  const [canvas, showCanvas] = useState(false);
  useLocale();
  const [state, set] = useState<State>();
  const [creating, setCreating] = useState(false);
  const refreshers = useRef(new Map<string, () => void>());
  const [refreshState, setRefreshState] = useState<
    Record<string, { loading: boolean; disabled: boolean; label: string }>
  >({});
  const onRefreshChange = useCallback(
    (
      tabId: string,
      info: {
        loading: boolean;
        disabled: boolean;
        label: string;
        run: () => void;
      } | null,
    ) => {
      if (!info) {
        refreshers.current.delete(tabId);
        setRefreshState((prev) => {
          if (!(tabId in prev)) return prev;
          const next = { ...prev };
          delete next[tabId];
          return next;
        });
        return;
      }
      refreshers.current.set(tabId, info.run);
      setRefreshState((prev) => {
        const cur = prev[tabId];
        if (
          cur &&
          cur.loading === info.loading &&
          cur.disabled === info.disabled &&
          cur.label === info.label
        )
          return prev;
        return {
          ...prev,
          [tabId]: {
            loading: info.loading,
            disabled: info.disabled,
            label: info.label,
          },
        };
      });
    },
    [],
  );
  const changeEngine = async (value: string) => {
    await api.command("engine", undefined, value);
  };
  const active = state?.tabs.find((t) => t.id === state.active);
  useEffect(() => {
    let live = true;
    const off = api.subscribe((s) => {
      if (s) set(s);
      else
        (
          document.getElementById("address") as HTMLInputElement | null
        )?.select();
    });
    void api.command("state").then((s) => {
      if (live) set((old) => old ?? s);
    });
    return () => {
      live = false;
      off();
    };
  }, []);
  // Each mounted provider listens globally. Route its shortcut only to the visible page.
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.key !== "b" || !(e.ctrlKey || e.metaKey)) return;
      e.stopPropagation();
      if (e.isComposing || e.altKey || e.repeat || e.defaultPrevented) return;
      if (
        e.target instanceof Element &&
        e.target.closest(".xterm, input, textarea, [contenteditable=true]")
      )
        return;
      const trigger = Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '[data-sidebar="trigger"]',
        ),
      ).find((button) => button.getClientRects().length > 0);
      if (trigger) {
        e.preventDefault();
        trigger.click();
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    document.title = active?.title ? active.title + " · Lyra" : "Lyra";
  }, [active?.title]);
  if (!active || !state) return null;
  const pages = state.tabs.filter((t) => t.kind === "browser");
  const browser = pages.find((t) => t.id === state.browserId) ?? pages[0];
  const modules = state.tabs.flatMap((t) =>
    t.kind !== "browser"
      ? [t]
      : t === pages[0]
        ? [{ ...browser, title: msg("browser") }]
        : [],
  );
  return (
    <Tabs
      value={state.active}
      onValueChange={(id) => {
        if (typeof id === "string") void api.command("select", id);
      }}
      className="flex h-svh min-w-0 flex-col gap-0"
    >
      {state.pendingClose && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open)
              void api.command("resolve-close", state.pendingClose?.id, 0);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{msg("wkLose")}</AlertDialogTitle>
              <AlertDialogDescription>
                {state.pendingClose.names}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{msg("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() =>
                  void api.command("resolve-close", state.pendingClose?.id, 1)
                }
              >
                {msg("wkDiscard")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
      {state.tabs.some((t) => t.kind === "settings") && (
        <div hidden={active.kind !== "settings"} className="min-h-0 flex-1">
          <TabBoundary>
            <Suspense
              fallback={<Spinner aria-label={msg("loadingSettings")} />}
            >
              <SettingsPanel
                api={api}
                engine={state.engine}
                changeEngine={changeEngine}
              />
            </Suspense>
          </TabBoundary>
        </div>
      )}
      {state.tabs
        .filter((t) => t.kind === "terminal")
        .map((t) => (
          <div
            key={t.id}
            hidden={active.id !== t.id}
            className="min-h-0 flex-1"
          >
            <TabBoundary>
              <Suspense
                fallback={<Spinner aria-label={msg("loadingTerminal")} />}
              >
                <TerminalPanel
                  groups={t.groups!}
                  selected={t.selected!}
                  api={api}
                  active={active.id === t.id}
                />
              </Suspense>
            </TabBoundary>
          </div>
        ))}
      {state.tabs
        .filter((t) => t.kind === "files")
        .map((t) => (
          <div
            key={t.id}
            hidden={active.id !== t.id}
            className="min-h-0 flex-1"
          >
            <TabBoundary>
              <Suspense
                fallback={<Spinner aria-label={msg("loadingProjectFiles")} />}
              >
                <Activity mode={active.id === t.id ? "visible" : "hidden"}>
                  <FileContext api={api} id={t.id}><ProjectFiles api={api} id={t.id} requestFile={t.requestFile} restored={t.restored} onRefreshChange={onRefreshChange} /></FileContext>
                </Activity>
              </Suspense>
            </TabBoundary>
          </div>
        ))}
      {state.tabs
        .filter((t) => t.kind === "manager")
        .map((t) => (
          <div
            key={t.id}
            hidden={active.id !== t.id}
            className="min-h-0 flex-1"
          >
            <TabBoundary>
              <Suspense
                fallback={<Spinner aria-label={msg("loadingFileManager")} />}
              >
                <FileContext api={api} id={t.id}><Manager api={api} id={t.id} active={active.id === t.id} onRefreshChange={onRefreshChange} /></FileContext>
              </Suspense>
            </TabBoundary>
          </div>
        ))}
      {browser && (
        <div hidden={active.kind !== "browser"} className="min-h-0 flex-1">
          <TabBoundary>
            <WorkspacePage>
              {active.kind === "browser" && (
                <BrowserSidebar tabs={pages} tab={active} />
              )}
              <WorkspaceContent>
                {active.kind === "browser" && (
                  <Browser
                    key={active.id}
                    tabs={state.tabs}
                    canvas={canvas} showCanvas={showCanvas}
                    tab={active}
                    engine={state.engine}
                    changeEngine={changeEngine}
                    overlay={creating}
                  />
                )}
              </WorkspaceContent>
            </WorkspacePage>
          </TabBoundary>
        </div>
      )}
      <header className="drag-region title-region order-first -mb-2 flex min-w-0 shrink-0 items-center gap-1 px-2">
        <TabStrip
          label={msg("workspaceTabs")}
          active={state.active}
          onClose={(id) => void api.command("close", id)}
          modules={modules.map((tab) => {
            const refresh = refreshState[tab.id];
            return {
              id: tab.id,
              title: tab.title,
              closeLabel:
                tab.kind === "browser"
                  ? msg("closeCurrentPage")
                  : msg("closeLabel") + tab.title,
              refresh: refresh
                ? {
                    label: refresh.label,
                    loading: refresh.loading,
                    disabled: refresh.disabled,
                    onRefresh: () => refreshers.current.get(tab.id)?.(),
                  }
                : undefined,
              icon:
                tab.kind === "settings" ? (
                  <Settings />
                ) : tab.kind === "manager" ? (
                  <Folder />
                ) : tab.kind === "files" ? (
                  <FolderTree />
                ) : tab.kind === "terminal" ? (
                  <Terminal />
                ) : (
                  <Globe />
                ),
            };
          })}
        />
        <DropdownMenu modal={false} onOpenChange={setCreating}>
          <Hint label={msg("newWorkspace")}>
            <DropdownMenuTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={msg("newWorkspace")}
                />
              }
            >
              <Plus />
            </DropdownMenuTrigger>
          </Hint>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => api.command("new")}>
              <Globe />
              {msg("newWeb")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => api.command("manager")}>
              <Folder />
              {msg("files")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => api.command("terminal")}>
              <Terminal />
              {msg("newTerminal")}
            </DropdownMenuItem>
            {state.canRestore && (
              <DropdownMenuItem
                onClick={() => api.command("restore-workspace")}
              >
                <History />
                {msg("restoreWorkspace")}
              </DropdownMenuItem>
            )}
            {!state.tabs.some((t) => t.kind === "settings") && (
              <DropdownMenuItem onClick={() => api.command("settings")}>
                <Settings />
                {msg("settings")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <div
          aria-hidden="true"
          className="drag-region h-full min-w-12 flex-1"
        />
      </header>
    </Tabs>
  );
}
mount(
  <Workspace />,
  Boolean((window as unknown as { nativeGlass?: boolean }).nativeGlass),
);
