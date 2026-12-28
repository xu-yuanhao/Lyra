import {MoreRows} from "./more-rows";
import {ContextMenu as Context} from "@base-ui/react/context-menu";
import { rowAction } from "./sidebar-action";
import {
  ArchiveRestore,
  Trash2,
  ListChecks,
  MessageCircleDashed,
  ArrowLeft,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Panel } from "./project-dialog";
const ProjectDialog = lazy(() => import("./project-dialog"));
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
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
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { DialogHeading } from "./dialog-heading";
import type { Collection } from "./api";
import { msg, useLocale } from "./locale";
import { Hint } from "./hint";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import { SidebarResize } from "./sidebar-resize";
import { NavigationTrigger } from "./navigation-trigger";
import { Button } from "@/components/ui/button";
import { ContextUsage } from "./context-usage";
import { Spinner } from "@/components/ui/spinner";
import { ChatEmpty } from "./chat-empty";
import { useState, useEffect, useRef, lazy, Suspense } from "react";
import {
  Archive,
  Bookmark,
  BookmarkMinus,
  Pencil,
  Bell,
  Globe,
  Terminal,
  Settings,
  FolderTree,
  Plus,
  FolderPlus,
  SquarePen,
  SearchIcon,
  Folder,
  ChevronRight,
} from "lucide-react";
import {
  SidebarProvider,
  Sidebar,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuBadge,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuAction,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarInset,
  useSidebar,
} from "@/components/ui/sidebar";
import { RecoveryDialog } from "./checkpoint";
import { Composer, type EditDraft } from "./composer";
import { Kbd } from "@/components/ui/kbd";
import "./window.css";

import { VerticalArea, mount, errorText, Notice } from "./shared";
import type { Inbox, API, Page, Project, Row, Models } from "./api";
const Notifications = lazy(() => import("./notifications"));
const DeleteChat = lazy(() => import("./dot-session-delete").then(m => ({ default: m.DotSessionDelete })));
const Search = lazy(() => import("./search"));
const Thread = lazy(() => import("./thread"));
// Original Lyra compact mark. Inherit the current theme and the shared icon box.
function LyraMark() {
  useLocale();
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="32 32 960 960">
      <path
        fill="currentColor"
        d="M283.15 118.11c49.366-29.462 102.18-48.645 158.46-57.932 45.648-7.5325 91.43-7.7537 137.27-.733 52.024 7.9677 101.52 23.629 147.78 48.667 86.298 46.705 150.11 114.93 192.74 203.22 20.505 42.467 34.254 87.006 41.423 133.52 5.0333 32.659 6.7709 65.583 4.2551 98.599-5.7758 75.792-28.827 145.96-68.802 210.62-30.597 49.497-69.256 91.602-115.93 126.22-51.528 38.22-108.68 64.526-171.35 78.468-37.88 8.4269-76.301 12.327-115.09 10.252-79.622-4.2605-153.35-27.451-220.57-70.563-75.629-48.501-131.98-113.96-170.16-195.1-19.269-40.95-32.014-83.982-38.118-128.83-4.479-32.91-5.5399-65.932-2.5927-99.144 4.3176-48.655 15.383-95.579 34.279-140.58 27.662-65.872 67.99-122.78 121.88-169.85 19.99-17.458 41.53-32.86 64.521-46.845m270.23 152.96c21.195 14.769 39.769 32.413 56.193 52.256 29.103 35.162 50.935 74.41 64.586 118.03 10.72 34.255 15.955 69.036 8.4985 104.81-.2962 1.4209-.8193 2.9955 1.2659 3.971 1.5743-.3909 2.7194-1.596 3.7992-2.8468 4.7881-5.5465 9.8389-10.895 14.28-16.708 38.216-50.017 60.987-106.24 66.974-169 2.8366-29.736 1.331-59.257-7.316-88.047-14.581-48.546-44.185-84.943-90.295-106.29-67.086-31.051-137.64-39.914-210.65-29.041-66.453 9.8966-126.24 35.625-179.42 76.653-4.3731 3.3735-9.0114 6.5415-12.64 10.973 1.9347 1.3305 3.2909.1776 4.6282-.1986 27.404-7.7097 55.404-11.536 83.798-11.717 21.81-.1384 43.511 1.8334 65.068 5.6054 47.037 8.2305 90.88 24.419 131.23 51.543m-142.47 608.47c27.302 7.9213 55.157 12.741 83.542 14.031 38.657 1.7566 76.894-1.71 114.44-11.206 50.046-12.657 95.878-34.23 136.75-65.969 2.1487-1.6684 4.6296-3.1356 5.8902-6.0286-.8138-.2318-1.2833-.5192-1.7031-.459-1.9755.2833-3.9669.5432-5.8997 1.0238-42.514 10.573-85.379 11.021-128.37 3.8514-29.671-4.9474-58.303-13.717-85.959-25.58-41.304-17.717-77.814-42.162-107.41-76.377-25.77-29.787-45.454-63.276-60.352-99.586-14.018-34.165-23.304-69.411-21.992-106.79.0175-.4974.0474-1.0147-.0605-1.493-.6115-2.7123-2.0537-3.4832-4.128-1.3752-1.6269 1.6534-3.014 3.5578-4.4026 5.4286-35.738 48.153-57.717 101.71-63.128 161.68-2.8296 31.365-.1053 62.212 10.151 92.138 12.844 37.478 35.158 67.688 68.705 89.374 19.559 12.643 41.267 20.03 63.931 27.337m-257.78-254.07c12.704 40.337 31.1 77.762 56.504 112.5 1.7806-3.34 1.0834-5.6334.6598-7.85-2.0357-10.652-3.057-21.435-3.4802-32.23-1.2124-30.918 1.3494-61.473 8.6212-91.662 16.868-70.03 48.863-131.44 102.2-180.76 39.891-36.884 85.554-63.882 137.94-78.892 22.029-6.3116 44.5-9.904 67.572-7.969 1.6645.1395 3.6674.842 5.0485-1.0402-.4514-2.4607-2.5302-3.475-4.177-4.775-13.388-10.568-27.822-19.523-43.096-27.05-46.474-22.902-95.579-33.195-147.4-30.834-24.79 1.1292-48.948 4.996-72.264 13.689-51.155 19.072-86.332 53.897-104.6 105.58-16.593 46.948-22.902 95.197-19.589 144.87 1.9485 29.218 7.5425 57.66 16.06 86.416m728.91-192.2c-10.256-48.681-28.103-94.167-55.951-136.04-2.201 2.3188-1.3601 3.7802-1.134 5.2011 4.6858 29.437 5.4344 59.024 2.0276 88.586-4.6041 39.95-15.144 78.373-31.875 115-15.007 32.857-34.531 62.703-59.993 88.461-27.294 27.611-59.154 48.565-94.891 63.502-47.144 19.706-95.91 30.876-147.43 26.427-1.1113-.096-2.3858-.3447-3.0875 1.065.2227 1.8828 1.9096 2.6 3.1179 3.6504 15.668 13.62 32.87 25.008 51.242 34.594 38.566 20.124 79.493 32.143 122.94 35.426 28.786 2.1753 57.179.3755 85.083-7.544 49.503-14.049 86.165-43.73 107.57-90.608 18.29-40.058 27.759-82.584 29.929-126.58 1.6619-33.704-.3404-67.219-7.5413-101.14m-275.95 18.133c-36.698-52.673-103.6-65.442-156.28-29.829-40.187 27.166-58.189 79.5-42.686 126.2 16.481 49.641 66.022 83.101 120.39 76.108 45.987-5.9146 85.861-41.997 95.032-87.288 6.127-30.255.8486-58.582-16.452-85.189z"
      />
    </svg>
  );
}
function ProjectShells({
  api,
  project,
  report,
}: {
  api: API;
  project: Project;
  report: (e: unknown) => void;
}) {
  useLocale();
  const [items, set] = useState<Awaited<ReturnType<API["projectShells"]>>>();
  const request = useRef(false);
  function launch(id?: string) {
    void api.projectTool("terminal", project.id, id).catch(report);
  }
  return (
    <DropdownMenuSub
      onOpenChange={(v) => {
        if (!v || request.current) return;
        request.current = true;
        api
          .projectShells()
          .then(set)
          .catch((e) => {
            set([]);
            report(e);
          })
          .finally(() => (request.current = false));
      }}
    >
      <DropdownMenuSubTrigger>
        <Terminal />
        {msg("projectTerminal")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent sideOffset={4}>
        <DropdownMenuItem onClick={() => launch()}>
          {msg("defaultShell")}
        </DropdownMenuItem>
        {!items && (
          <DropdownMenuItem disabled>
            <Spinner />
            {msg("detecting")}
          </DropdownMenuItem>
        )}
        {items?.map((item) => (
          <DropdownMenuItem key={item.id} onClick={() => launch(item.id)}>
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
import {CircleAlert, CircleCheck} from "lucide-react";
function Chat({ api }: { api: API }) {
  const language = useLocale();
  const [gateSlot,setGateSlot]=useState<HTMLDivElement|null>(null);
  const { setOpenMobile } = useSidebar();
  const [page, show] = useState<Page | null>(null),
    [models, setModels] = useState<Models>(),
    [projects, setProjects] = useState<Project[]>([]),
    [project, bind] = useState<Project>(),
    [rows, setRows] = useState<Row[]>([]),
    [next, setNext] = useState<number | null>(null),
    [inbox, setInbox] = useState<Inbox>({ revision: -1, unread: 0, rows: [] }),
    [notices, setNotices] = useState(false),
    [search, setSearch] = useState<Collection | false>(false),
    [error, fail] = useState(""),
    [pending, wait] = useState(false),
    [draft, key] = useState(0);
  const [deleting, setDeleting] = useState<Row>();
  const deleteFocus = useRef<HTMLElement | null>(null);
  const newChatButton = useRef<HTMLButtonElement>(null);
  const pendingOpen = useRef<string | null | undefined>(undefined);
  const model =
    models?.options.find((item) => item.id === models.current)?.model ??
    (models ? null : undefined);
  const [retryPlan, setRetryPlan] =
    useState<Awaited<ReturnType<API["previewRetry"]>>>();
  const [editing, setEditing] = useState<EditDraft>();
  const [timeline, resetTimeline] = useState(0);
  const sentUser = useRef<string | undefined>(undefined);
  const currentPage = useRef(page?.id);
  useEffect(() => {
    currentPage.current = page?.id;
  }, [page?.id]);
  const generation = useRef(0),
    historyVersion = useRef(0);
  const report = (e: unknown) => fail(errorText(e));
  const [seen,setSeen]=useState<Set<string>>(()=>{
    return new Set<string>(api.seenCompletions())
  });
  const [states,updateStates]=useState<Record<string,string>>({});
  useEffect(()=>{
    const read=()=>{
      if(!document.hasFocus()||!page?.id)return;
      const item=inbox.rows.find(r=>!r.gate&&!r.proactiveId&&r.sessionId===page.id);
      if(!item||item.read||seen.has(item.id))return;
      const next=new Set(inbox.rows.filter(r=>r===item||seen.has(r.id)).map(r=>r.id));
      setSeen(next);
      api.saveSeenCompletions([...next]);
    };
    read();window.addEventListener("focus",read);return ()=>window.removeEventListener("focus",read);
  },[page?.id,inbox,seen]);
  function indicator(r:Row){
    const notice=inbox.rows.find(n=>n.sessionId===r.id&&!n.gate&&!n.proactiveId);
    const state=states[r.id]??(r.running?"running":notice?.outcome);
    const running=state==="running";
    const failed=state==="failed"||state==="interrupted";
    if(!running&&!failed&&(!notice||notice.read||seen.has(notice.id)))return null;
    const label=msg(running?"running":failed?"stateFailed":"stateDone");
    return <SidebarMenuBadge className="static ml-auto shrink-0" aria-label={label}>{running?<Spinner/>:failed?<CircleAlert className="size-3.5 text-destructive"/>:<CircleCheck className="size-3.5 text-primary"/>}</SidebarMenuBadge>
  }
  async function refresh(offset = 0) {
    const version = ++historyVersion.current;
    try {
      const result = await api.history("", offset);
      if (version !== historyVersion.current) return;
      setNext(result.next);
      setRows((old) => [
        ...new Map(
          [...(offset ? old : []), ...result.rows].map((r) => [r.id, r]),
        ).values(),
      ]);
    } catch (e) {
      report(e);
    }
  }
  function reloadProjects() {
    api.projects().then(setProjects).catch(report);
  }
  useEffect(() => {
    void refresh();
    reloadProjects();
    api.model().then(setModels).catch(report);
    const receive = (value: Inbox) =>
      setInbox((old) => (old.revision > value.revision ? old : value));
    void api.notifications().then(receive).catch(report);
    return api.subscribe((e) => {
 if(e.projectsChanged)reloadProjects()
      if (e.openSession) {
        setNotices(false);
        setSearch(false);
        setOpenMobile(false);
        if (currentPage.current !== e.openSession) void open(e.openSession);
        return;
      }
      if(e.rowState&&e.sessionId)updateStates(old=>({...old,[e.sessionId!]:e.rowState!}));
      if (e.inbox) receive(e.inbox);
      if ("model" in e) void api.model().then(setModels).catch(report);
      if (e.running === undefined) return;
      show((old) =>
        old &&
        old.id === e.sessionId &&
        (!old.running || !old.turnId || old.turnId === e.turnId)
          ? {
              ...old,
              running: !!e.running,
              turnId: e.turnId,
              status: e.status || "",
            }
          : old,
      );
      if (!e.running && e.sessionId) {
        void refresh();
        const version = generation.current;
        api
          .page(e.sessionId)
          .then((latest) => {
            if (generation.current === version)
              show((old) =>
                old?.id === latest.id && !old.running
                  ? { ...latest, status: e.status || latest.status }
                  : old,
              );
          })
          .catch(report);
      }
    });
  }, [api]);
  async function open(id: string | null, p?: Project) {
    pendingOpen.current = id;
    const version = ++generation.current;
    setOpenMobile(false);
    fail("");
    wait(true);
    setSearch(false);
    try {
      const result = await api.open(id);
      if (generation.current === version) {
        setEditing(undefined);
        setRetryPlan(undefined);
        sentUser.current = undefined;
        bind(p);
        show(result);
        key(version);
      }
    } catch (e) {
      if (generation.current === version) report(e);
    } finally {
      if (generation.current === version) { pendingOpen.current = undefined; wait(false); }
    }
  }
  async function choose() {
    try {
      const p = await api.choose();
      if (p) {
        reloadProjects();
        void open(null, p);
      }
    } catch (e) {
      report(e);
    }
  }
  const [sending, setSending] = useState(false);
  const [modifier, hints] = useState("");
  const mac = navigator.platform.startsWith("Mac");
  useEffect(() => {
    function sync(e: KeyboardEvent) {
      if (e.repeat) return;
      hints(
        e.altKey || e.shiftKey
          ? ""
          : mac && e.metaKey
            ? "⌘"
            : e.ctrlKey
              ? "Ctrl+"
              : "",
      );
    }
    function hide() {
      hints("");
    }
    window.addEventListener("keydown", sync);
    window.addEventListener("keyup", sync);
    window.addEventListener("blur", hide);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("keydown", sync);
      window.removeEventListener("keyup", sync);
      window.removeEventListener("blur", hide);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [mac]);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.isComposing ||
        !(e.ctrlKey || (mac && e.metaKey)) ||
        e.altKey ||
        e.shiftKey ||
        e.repeat
      )
        return;
      const k = e.key.toLowerCase();
      if (!["n", "k", "p"].includes(k)) return;
      e.preventDefault();
      if (k === "n") void open(null);
      if (k === "p") void choose();
      if (k === "k") {
        setOpenMobile(false);
        setSearch("all");
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  async function beginEdit(message: EditDraft["message"]) {
    if (!page || page.running || pending || editing) return;
    const version = generation.current;
    wait(true);
    fail("");
    try {
      const result = await api.previewEdit(page.id, message.id);
      if (version === generation.current)
        setEditing({ ...result, message, sessionId: page.id });
    } catch (e) {
      if (version === generation.current) report(e);
    } finally {
      if (version === generation.current) wait(false);
    }
  }
  async function beginRetry() {
    const last = page?.messages.at(-1);
    if (!page || !last || editing || pending || page.running) return;
    const version = generation.current;
    wait(true);
    fail("");
    try {
      const plan = await api.previewRetry(page.id, last.id);
      if (version !== generation.current) return;
      if (plan.files.length || plan.warnings.length) setRetryPlan(plan);
      else
        await send(undefined, [], { token: plan.token, scope: "conversation" });
    } catch (e) {
      if (version === generation.current) report(e);
    } finally {
      if (version === generation.current) wait(false);
    }
  }
  async function send(
    text?: string,
    ids: string[] = [],
    recovery?: Parameters<API["edit"]>[4],
  ) {
    if (!model) {
      await api.settings().catch(report);
      return false;
    }
    const version = generation.current;
    wait(true);
    setSending(true);
    fail("");
    try {
      const { id } =
        text !== undefined
          ? editing
            ? await api.edit(page!.id, editing.token, text, ids, recovery)
            : await api.send(page?.id || null, project?.id, text, ids)
          : await api.retry(page!.id, recovery!);
      if (version !== generation.current) return true;
      const result = await api.page(id);
      if (version === generation.current) {
        if (editing || text === undefined) {
          setEditing(undefined);
          resetTimeline((n) => n + 1);
        }
        sentUser.current =
          text === undefined
            ? undefined
            : result.messages.findLast((m) => m.role === "user")?.id;
        show(result);
        void refresh();
      }
      return true;
    } catch (e) {
      if (version === generation.current) report(e);
      return false;
    } finally {
      setSending(false);
      if (version === generation.current) wait(false);
    }
  }
  async function stop() {
    if (!page) return;
    const version = generation.current;
    try {
      const updated = await api.cancel(page.id, page.turnId);
      if (version === generation.current) show(updated);
    } catch (e) {
      if (version === generation.current) report(e);
    }
  }
  const settings = () => {
    setOpenMobile(false);
    return api.settings().catch(report);
  };
  const [expandedProjects,setExpandedProjects]=useState<Record<string,boolean>>({});
  const groups = new Map(projects.map((p) => [p.directory ?? "", [] as Row[]]));
  const standalone: Row[] = [];
  for (const row of rows)
    ((row.directory && groups.get(row.directory)) || standalone).push(row);
  const [binding, confirmProject] = useState<{ row: Row; target: Project }>();
  const [bindingError, bindingFail] = useState("");
  const [renaming, rename] = useState<Row>();
  const [name, setName] = useState("");
  const [renameError, showRenameError] = useState("");
  const [saving, setSaving] = useState(false);
  async function updateRow(
    row: Row,
    action: "rename" | "save" | "unsave" | "archive",
  ) {
    if (action === "rename") setSaving(true);
    try {
      await api.updateChat(
        row.id,
        action,
        action === "rename" ? name : undefined,
      );
      if (action === "rename") rename(undefined);
      revise((n) => n + 1);
      await refresh();
    } catch (e) {
      if (action === "rename") showRenameError(errorText(e));
      else report(e);
    } finally {
      if (action === "rename") setSaving(false);
    }
  }
  const [panel, setPanel] = useState<Panel>();
  const [collection, setCollection] = useState<"saved" | "archived">();
  const [colRows, colSet] = useState<Row[]>([]);
  const [colBusy, colWait] = useState(false);
  const [colNext, colCursor] = useState<number | null>(null);
  const [revision, revise] = useState(0);
  const collectionVersion = useRef(0);
  async function loadCollection(kind: "saved" | "archived", offset = 0) {
    const n = ++collectionVersion.current;
    colWait(true);
    if (!offset) {
      colSet([]);
      colCursor(null);
    }
    try {
      let cursor: number | null = offset;
      const found: Row[] = [];
      while (
        cursor !== null &&
        found.length === 0 &&
        n === collectionVersion.current
      ) {
        const result: Awaited<ReturnType<API["history"]>> = await api.history(
          "",
          cursor,
          kind,
        );
        cursor = result.next;
        found.push(...result.rows);
      }
      if (n === collectionVersion.current) {
        colSet((prev) => (offset ? [...prev, ...found] : found));
        colCursor(cursor);
      }
    } catch (e) {
      if (n === collectionVersion.current) report(e);
    } finally {
      if (n === collectionVersion.current) colWait(false);
    }
  }
  useEffect(() => {
    if (collection) void loadCollection(collection);
    return () => {
      collectionVersion.current++;
    };
  }, [collection, revision]);
  async function restoreChat(id: string) {
    try {
      await api.updateChat(id, "restore");
      revise((n) => n + 1);
      void refresh();
      await open(id);
    } catch (e) {
      report(e);
    }
  }
  function requestDelete(r: Row) {
    setDeleting(r);
  }
  function afterDelete(id: string, cleanup: boolean) {
    api.saveDraft("session:" + id, "");
    api.saveDraft("temporary:" + id, "");
    setDeleting(undefined);
    ++historyVersion.current; ++collectionVersion.current;
    setRows(old => old.filter(r => r.id !== id)); colSet(old => old.filter(r => r.id !== id));
    colCursor(null); setSearch(false); revise(n => n + 1);
    const removedView = currentPage.current === id || (currentPage.current === page?.id && page?.temporaryParent === id);
    if (pendingOpen.current === id) { ++generation.current; pendingOpen.current = undefined; wait(false); }
    if (removedView) {
      if (pendingOpen.current === undefined) { ++generation.current; wait(false); }
      currentPage.current = undefined; show(null);
      setEditing(undefined); setRetryPlan(undefined); sentUser.current = undefined;
      key(n => n + 1);
    }
    void refresh();
    if (cleanup) fail(msg("dotSessionDelete.cleanup"));
  }
  const sessionButton = (r: Row, owner?: Project) => (
    <>
      <Context.Root><Context.Trigger render={<SidebarMenuButton aria-label={msg("chatOptions",{title:r.title})} onFocus={e=>{deleteFocus.current=e.currentTarget}}
        isActive={page?.id === r.id}
        onClick={() => open(r.id)}
      >
        {r.saved && <Bookmark />}
        <span className="min-w-0 truncate">{r.title}</span>{indicator(r)}
      </SidebarMenuButton>}/><DropdownMenuContent side="bottom" align="start" className="w-48">
          <DropdownMenuItem
            onClick={() => {
              showRenameError("");
              setName(r.title);
              rename(r);
            }}
          >
            <Pencil />
            {msg("rename")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => void updateRow(r, r.saved ? "unsave" : "save")}
          >
            {r.saved ? <BookmarkMinus /> : <Bookmark />}
            {msg(r.saved ? "unstarChat" : "starChat")}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              void api
                .temporary(r.id)
                .then((id) => open(id))
                .catch(report);
            }}
          >
            <MessageCircleDashed />
            {msg("tempStart")}
          </DropdownMenuItem>
          {!owner && r.canBind && projects.length > 0 && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <FolderPlus />
                {msg("bindChat")}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent sideOffset={4}>
                {projects.map((target) => (
                  <DropdownMenuItem
                    key={target.id}
                    onClick={() => {
                      bindingFail("");
                      confirmProject({ row: r, target });
                    }}
                  >
                    <Folder />
                    {target.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          {owner && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() =>
                  void api.projectTool("files", owner.id).catch(report)
                }
              >
                <FolderTree />
                {msg("openProjectTree")}
              </DropdownMenuItem>
              <ProjectShells api={api} project={owner} report={report} />
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => void updateRow(r, "archive")}>
            <Archive />
            {msg("archiveChat")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => requestDelete(r)}><Trash2 />{msg("dotSessionDelete.menu")}</DropdownMenuItem>
        </DropdownMenuContent>
      </Context.Root>
    </>
  );
  const currentProject = page?.project || project?.name;
  return (
    <>
      <Sidebar variant="floating" collapsible="offcanvas">
        <SidebarHeader className="@container/actions">
          <SidebarMenu
            className={
              language === "en"
                ? "grid grid-cols-1 @min-[16rem]/actions:grid-cols-2"
                : "grid grid-cols-1 @min-[13rem]/actions:grid-cols-2"
            }
          >
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={() => open(null)}
                className="pl-2.5"
                ref={newChatButton}
                aria-keyshortcuts={mac ? "Meta+N Control+N" : "Control+N"}
              >
                <span
                  aria-hidden="true"
                  className="inline-flex size-4 shrink-0 items-center justify-center"
                >
                  {modifier ? <Kbd>N</Kbd> : <SquarePen />}
                </span>
                {msg("newChat")}
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={choose}
                className="pl-2.5"
                aria-keyshortcuts={mac ? "Meta+P Control+P" : "Control+P"}
              >
                <span
                  aria-hidden="true"
                  className="inline-flex size-4 shrink-0 items-center justify-center"
                >
                  {modifier ? <Kbd>P</Kbd> : <FolderPlus />}
                </span>
                {msg("newProject")}
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={() => {
                  setOpenMobile(false);
                  setSearch("all");
                }}
                className="pl-2.5"
                aria-keyshortcuts={mac ? "Meta+K Control+K" : "Control+K"}
              >
                <span
                  aria-hidden="true"
                  className="inline-flex size-4 shrink-0 items-center justify-center"
                >
                  {modifier ? <Kbd>K</Kbd> : <SearchIcon />}
                </span>
                {msg("searchChats")}
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                className="pr-8"
                aria-label={msg("notifications")}
                onClick={() => {
                  setOpenMobile(false);
                  setNotices(true);
                }}
              >
                <Bell />
                <span className="min-w-0 truncate">{msg("notifications")}</span>
              </SidebarMenuButton>
              {inbox.unread > 0 && (
                <SidebarMenuBadge className="bg-destructive">
                  {inbox.unread > 99 ? "99+" : inbox.unread}
                </SidebarMenuBadge>
              )}
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={() => {
                  setOpenMobile(false);
                  void api.browser().catch(report);
                }}
              >
                <Globe />
                {msg("browser")}
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={() => {
                  setOpenMobile(false);
                  void api.manager().catch(report);
                }}
              >
                <Folder />
                {msg("files")}
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                onClick={() => {
                  setOpenMobile(false);
                  void api.terminal(project?.id).catch(report);
                }}
              >
                <Terminal />
                {msg("terminal")}
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton onClick={settings}>
                <Settings />
                {msg("settings")}
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent className="overflow-hidden">
          <VerticalArea className="min-h-0 flex-1">
            <SidebarGroup>
              <SidebarMenu>
                {(["saved", "archived"] as const).map((kind) => (
                  <Collapsible
                    key={kind}
                    render={<li />}
                    className="group/collection"
                    open={collection === kind}
                    onOpenChange={(v) => {
                      colSet([]);
                      colCursor(null);
                      setCollection(v ? kind : undefined);
                    }}
                  >
                    <CollapsibleTrigger render={<SidebarMenuButton />}>
                      {kind === "saved" ? <Bookmark /> : <Archive />}
                      <span>
                        {msg(
                          kind === "saved" ? "starredChats" : "archivedChats",
                        )}
                      </span>
                      <ChevronRight className="ml-auto transition-transform group-data-open/collection:rotate-90" />
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <SidebarMenuSub>
                        {colRows.map((r) => (
                          <SidebarMenuSubItem
                            className="group/menu-item"
                            key={r.id}
                          >
                            {r.archived ? (
                              <>
                              <Context.Root><Context.Trigger render={<SidebarMenuButton aria-label={msg("restoreChat")+" "+r.title} onFocus={e=>{deleteFocus.current=e.currentTarget}}
                                onClick={() => void restoreChat(r.id)}
                                tooltip={msg("restoreChat")}
                                
                              >
                                <ArchiveRestore />
                                <span>{r.title}</span>
                              </SidebarMenuButton>}/><DropdownMenuContent side="bottom" align="start">
                                  <DropdownMenuItem onClick={() => void restoreChat(r.id)}><ArchiveRestore />{msg("restoreChat")}</DropdownMenuItem>
                                  <DropdownMenuItem variant="destructive" onClick={() => requestDelete(r)}><Trash2 />{msg("dotSessionDelete.menu")}</DropdownMenuItem>
                                </DropdownMenuContent>
                              </Context.Root>
                              </>
                            ) : (
                              sessionButton(
                                r,
                                projects.find(
                                  (p) => p.directory === r.directory,
                                ),
                              )
                            )}
                          </SidebarMenuSubItem>
                        ))}
                        {colBusy ? (
                          <SidebarMenuSubItem>
                            <Spinner />
                          </SidebarMenuSubItem>
                        ) : colNext !== null ? (
                          <SidebarMenuSubItem>
                            <MoreRows cursor={colNext} load={()=>loadCollection(kind,colNext)} />
                          </SidebarMenuSubItem>
                        ) : (
                          !colRows.length && (
                            <SidebarMenuSubItem>
                              <SidebarGroupLabel>
                                {msg("noCollection")}
                              </SidebarGroupLabel>
                            </SidebarMenuSubItem>
                          )
                        )}
                      </SidebarMenuSub>
                    </CollapsibleContent>
                  </Collapsible>
                ))}
                {projects.map((p) => {
                  const items = groups.get(p.directory ?? "") ?? [];
                  return (
                    <Collapsible
                      key={p.id}
                      render={<li />}
                      open={expandedProjects[p.id] ?? (items.length > 0)}
                      onOpenChange={(open)=>setExpandedProjects(prev=>({...prev,[p.id]:open}))}
                      className="group/project"
                    >
                      <div className="group/menu-item relative">
                        <Context.Root><Context.Trigger render={<CollapsibleTrigger
                          render={
                            <SidebarMenuButton aria-label={msg("projectOptions",{project:p.name})}
                              className="pr-8!"
                              isActive={!page && project?.id === p.id}
                            />
                          }
                        >
                          <ChevronRight className="transition-transform group-data-open/project:rotate-90" />
                          <span>{p.name}</span>
                        </CollapsibleTrigger>}/><DropdownMenuContent
                            side="bottom"
                            align="start"
                            className="w-48"
                          >
                            <DropdownMenuItem
                              onClick={() => {
                                setOpenMobile(false);
                                setPanel({ project: p, mode: "projectTasks" });
                              }}
                            >
                              <ListChecks />
                              {msg("projectTasks")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => {
                                setOpenMobile(false);
                                setPanel({ project: p, mode: "projectConfig" });
                              }}
                            >
                              <Settings />
                              {msg("projectConfig")}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <ProjectShells
                              api={api}
                              project={p}
                              report={report}
                            />
                            <DropdownMenuItem
                              onClick={() =>
                                void api
                                  .projectTool("files", p.id)
                                  .catch(report)
                              }
                            >
                              <FolderTree />
                              {msg("openProjectTree")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </Context.Root>
                        <Hint
                          label={msg("projectNewChat", { project: p.name })}
                        >
                          <SidebarMenuAction
                            className={rowAction}
                            aria-label={msg("projectNewChat", {
                              project: p.name,
                            })}
                            onClick={() => open(null, p)}
                          >
                            <Plus />
                          </SidebarMenuAction>
                        </Hint>
                      </div>
                      <CollapsibleContent>
                        <SidebarMenuSub>
                          {items.length === 0 && (
                            <SidebarMenuSubItem>
                              <SidebarGroupLabel>
                                {msg("noProjectChats")}
                              </SidebarGroupLabel>
                            </SidebarMenuSubItem>
                          )}
                          {items.map((r) => (
                            <SidebarMenuSubItem
                              className="group/menu-item"
                              key={r.id}
                            >
                              {sessionButton(r, p)}
                            </SidebarMenuSubItem>
                          ))}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </Collapsible>
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
            {(standalone.length > 0 || next !== null) && (
              <SidebarGroup>
                {standalone.length > 0 && (
                  <SidebarGroupLabel>
                    {msg("standaloneChats")}
                  </SidebarGroupLabel>
                )}
                <SidebarMenu>
                  {standalone.map((r) => (
                    <SidebarMenuItem key={r.id}>
                      {sessionButton(r)}
                    </SidebarMenuItem>
                  ))}
                  {next !== null && (
                    <SidebarMenuItem>
                      <MoreRows cursor={next} load={()=>refresh(next)} />
                    </SidebarMenuItem>
                  )}
                </SidebarMenu>
              </SidebarGroup>
            )}
          </VerticalArea>
        </SidebarContent>
        <SidebarResize />
      </Sidebar>
      <SidebarInset className="relative isolate h-svh min-w-0">
        <div
          className={
            page
              ? "flex min-h-0 min-w-0 flex-1 flex-col gap-1 pb-4"
              : "mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col justify-center-safe gap-4 px-4 pb-14 md:px-8"
          }
        >
          {page ? (
            <div className="min-h-0 min-w-0 flex-1">
              {" "}
              {retryPlan && (
                <RecoveryDialog
                  retry
                  preview={retryPlan}
                  show={setRetryPlan}
                  busy={pending}
                  disabled={page.running || !model || !!editing}
                  restore={(scope) => {
                    setRetryPlan(undefined);
                    void send(undefined, [], { token: retryPlan.token, scope });
                  }}
                />
              )}
              <Suspense fallback={<Spinner aria-label={msg("loadingChat")} />}>
                <Thread gateSlot={gateSlot}
                  key={page.id + ":" + draft + ":" + timeline}
                  onEdit={beginEdit}
                  editing={!!editing}
                  initialUser={sentUser.current}
                  restored={() => {
                    if (page.id) {
                      void open(page.id, project);
                      void refresh();
                    }
                  }}
                  pending={pending}
                  api={api}
                  page={page}
                  fail={fail}
                  retry={beginRetry}
                  disabled={pending || !model || !!editing}
                />
              </Suspense>
            </div>
          ) : (
            <ChatEmpty sending={!!sending} />
          )}
          <div
            className={
              page ? "mx-auto min-w-0 w-full max-w-3xl px-4 md:px-8" : undefined
            }
          >
            {sending && !page?.running && (
              <Spinner role="status" aria-label={msg("waitingForReply")} />
            )}
            <Notice
              text={
                error ||
                (page?.status === "failed"
                  ? msg("modelRequestFailedCheckTheAddress")
                  : "")
              }
            />
            <div ref={setGateSlot} className="peer/gate empty:hidden"/>
            <div className="peer-[:not(:empty)]/gate:hidden">
            <Composer
              draftKey={page?.id ? (page.temporaryParent ? "temporary:" : "session:") + page.id : "new:" + (project?.id ?? "")}
              editing={editing}
              cancelEdit={() => {
                setEditing(undefined);
                fail("");
              }}
              key={draft}
              running={!!page?.running}
              pending={pending}
              send={send}
              stop={stop}
              models={models}
              api={api}
              settings={settings}
              report={report}
              change={async (kind, value) => {
                wait(true);
                try {
                  setModels(await api[kind](value));
                  fail("");
                } catch (e) {
                  report(e);
                } finally {
                  wait(false);
                }
              }}
            />
            </div>
          </div>
        </div>
        <header className="drag-region title-region order-first flex shrink-0 items-center gap-2 p-2">
          <NavigationTrigger icon={<LyraMark />} />
          {page?.temporaryParent && (
            <>
              <Hint label={msg("tempBack")}>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={msg("tempBack")}
                  onClick={() => void open(page.temporaryParent!)}
                >
                  <ArrowLeft />
                </Button>
              </Hint>
              <Hint label={msg("tempInfo")}>
                <Badge variant="secondary">{msg("tempChat")}</Badge>
              </Hint>
            </>
          )}
          {currentProject && (
            <>
              <span className="truncate">{currentProject}</span>
              <Hint label={msg("projectFiles")}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={msg("projectFiles")}

                  onClick={() =>
                    void api.files(project?.id, page?.id).catch(report)
                  }
                >
                  <FolderTree />
                </Button>
              </Hint>
            </>
          )}
          {page?.tokens !== undefined && (
            <ContextUsage used={page.tokens} limit={models?.limit} />
          )}
        </header>
      </SidebarInset>
      {notices && (
        <Suspense>
          <Notifications
            inbox={inbox}
            api={api}
            close={() => setNotices(false)}
            open={(id) => {
              setNotices(false);
              if (page?.id !== id) void open(id);
            }}
          />
        </Suspense>
      )}
      <Dialog
        open={!!binding}
        onOpenChange={(v) => {
          if (!v && !saving) confirmProject(undefined);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeading
            title={binding?.row.title + " → " + binding?.target.name}
            description={msg("bindWarning")}
          />
          <Notice text={bindingError} />
          <DialogFooter>
            <DialogClose
              render={<Button variant="outline" disabled={saving} />}
            >
              {msg("cancel")}
            </DialogClose>
            <Button
              disabled={saving}
              onClick={async () => {
                if (!binding || saving) return;
                setSaving(true);
                try {
                  const { row, target } = binding;
                  await api.updateChat(row.id, "bind", target.id);
                  confirmProject(undefined);
                  if (page?.id === row.id) {
                    bind(target);
                    show({ ...page, project: target.name });
                  }
                  revise((n) => n + 1);
                  await refresh();
                } catch (e) {
                  bindingFail(errorText(e));
                } finally {
                  setSaving(false);
                }
              }}
            >
              {msg("bindChat")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!renaming}
        onOpenChange={(v) => {
          if (!v && !saving) rename(undefined);
        }}
      >
        <DialogContent showCloseButton={false}>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (renaming && !saving) void updateRow(renaming, "rename");
            }}
          >
            <DialogHeading title={msg("renameChat")} />
            <Field>
              <FieldLabel htmlFor="chat-name">{msg("name")}</FieldLabel>
              <Input
                id="chat-name"
                autoFocus
                maxLength={200}
                value={name}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Notice text={renameError} />
            <DialogFooter>
              <DialogClose
                render={
                  <Button type="button" variant="outline" disabled={saving} />
                }
              >
                {msg("cancel")}
              </DialogClose>
              <Button type="submit" disabled={saving || !name.trim()}>
                {msg("save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {deleting && <Suspense fallback={null}><DeleteChat key={deleting.id} target={deleting} api={api.deleteSession} t={msg} onClose={() => setDeleting(undefined)} onDeleted={afterDelete} returnFocus={() => deleteFocus.current?.isConnected ? deleteFocus.current : newChatButton.current} /></Suspense>}
      {panel && (
        <Suspense>
          <ProjectDialog
            panel={panel}
            api={api}
            close={() => setPanel(undefined)}
          />
        </Suspense>
      )}
      {search && (
        <Suspense>
          <Search
            key={search}
            collection={search}
            restored={() => {
              revise((n) => n + 1);
              void refresh();
            }}
            api={api}
            close={() => setSearch(false)}
            open={(id) => open(id)}
          />
        </Suspense>
      )}
    </>
  );
}
mount(
  <SidebarProvider className="data-[resizing]:**:data-[slot=sidebar-container]:transition-none data-[resizing]:**:data-[slot=sidebar-gap]:transition-none h-svh">
    <Chat api={(window as unknown as { chat: API }).chat} />
  </SidebarProvider>,
  Boolean((window as unknown as { nativeGlass?: boolean }).nativeGlass),
);
