import {MoreRows} from "./more-rows";
import {dragReference} from "./reference-drag";
import {OfficeView} from "./office-view";
import {useFileReader,excerpt,entries} from "./file-context";
import { ContextMenu as Context } from "@base-ui/react/context-menu";
import { msg, useLocale, localizedLabel } from "./locale";
import { Hint } from "./hint";
import { SidebarResize } from "./sidebar-resize";
import { useEffect, useRef, useState } from "react";
import {
  House,
  Monitor,
  Download,
  Image as ImageIcon,
  Music,
  Video,
  Files,
  Folder,
  FolderOpen,
  FileText,
  Trash2,
  ArrowUp,
  ArrowLeft,
  Plus,
  Star,
  Search,
  Settings2,
  HardDrive,
  Eject,
  History,
  RotateCcw,
  Eye,
  Save,
  Pencil,
} from "lucide-react";
import {
  WorkspacePage,
  WorkspaceHeader,
  WorkspaceContent,
} from "./workspace-page";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuAction,
  useSidebar,
} from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemGroup,
  ItemContent,
  ItemMedia,
  ItemTitle,
  ItemDescription,
  ItemActions,
} from "@/components/ui/item";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { DialogHeading } from "./dialog-heading";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FileEditor, MediaViewer } from "./file-viewer";
import { PlanBody } from "./plan-body";
import { ClipboardPaste, Copy, Scissors } from "lucide-react";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyMedia,
} from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { VerticalArea, Notice, errorText } from "./shared";
import { FilePreview } from "./project-files";

type Place = {
  id: string;
  title: string;
  group: "locations" | "favorites" | "recent" | "drives" | "devices";
  specialId?: string;
  selected: boolean;
  device?: "mount" | "eject";
};
type Row = {
  key: string;
  id: string;
  name: string;
  folder: boolean;
  detail?: string;
  size?: number;
};
type View = {
  specialId?: string;
  title: string;
  version: number;
  folder: string;
  parent: boolean;
  parentLabel?: string;
  trash: boolean;
  favorite: boolean;
  navigation: Place[];
  rows: Row[];
  more: boolean;
  hidden: boolean;
  query: string;
  truncated: boolean;
  paste?: string;
  file?: {
    format?: string;
    bytes?: Uint8Array;
    ticket?: string;
    name: string;
    content: string;
    editable: boolean;
  };
};
type Request = {
  action: string;
  id?: string;
  input?: string;
  version?: number;
};
export type ManagerBridge = import("./office-view").OfficeBridge & {
  command(action: "file-dirty", id: string, value: string): Promise<void>;
  command(
    action: "manage",
    id: string,
    value: Request,
  ): Promise<View | undefined>;
  directory(id: string, fn: () => void): () => void;
};
type Prompt = {
  action: string;
  title: string;
  id?: string;
  description?: string;
  field?: string;
  danger?: boolean;
};
const icons: Record<string, typeof Folder> = {
  home: House,
  desktop: Monitor,
  downloads: Download,
  documents: Files,
  pictures: ImageIcon,
  music: Music,
  videos: Video,
  trash: Trash2,
};
const sizes = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
function size(n?: number) {
  if (n == null) return "";
  let unit = 0;
  while (n >= 1024 && unit < 4) {
    n /= 1024;
    unit++;
  }
  return sizes.format(n) + " " + ["B", "KiB", "MiB", "GiB", "TiB"][unit];
}
function Places({
  items,
  go,
  ask,
  disabled,
}: {
  items: Place[];
  go: (p: Place) => void;
  ask: (p: Prompt) => void;
  disabled: boolean;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <Sidebar variant="floating" collapsible="offcanvas" className="h-full">
      <SidebarContent className="overflow-hidden">
        <VerticalArea className="min-h-0 flex-1">
          {Array.from(new Set(items.map((i) => i.group))).map((group) => (
            <SidebarGroup key={group}>
              {group !== "locations" && (
                <SidebarGroupLabel>{msg(group)}</SidebarGroupLabel>
              )}
              <SidebarGroupContent>
                <SidebarMenu>
                  {items
                    .filter((i) => i.group === group)
                    .map((p) => {
                      const Icon =
                        group === "favorites"
                          ? Star
                          : group === "recent"
                            ? History
                            : group === "drives" || group === "devices"
                              ? HardDrive
                              : (icons[p.specialId ?? ""] ?? Folder);
                      return (
                        <SidebarMenuItem key={p.id}>
                          <Hint
                            label={
                              p.specialId ? localizedLabel(p.title) : p.title
                            }
                          >
                            <SidebarMenuButton
                              disabled={disabled}
                              isActive={p.selected}

                              onClick={() => {
                                if (isMobile) setOpenMobile(false);
                                if (p.device === "mount")
                                  ask({
                                    action: "mount",
                                    title: msg("mountDevice"),
                                    id: p.id,
                                    description: p.title,
                                  });
                                else go(p);
                              }}
                            >
                              <Icon />
                              <span>
                                {p.specialId
                                  ? localizedLabel(p.title)
                                  : p.title}
                              </span>
                            </SidebarMenuButton>
                          </Hint>
                          {p.device === "eject" && (
                            <Hint label={msg("eject")}>
                              <SidebarMenuAction
                                disabled={disabled}
                                aria-label={msg("eject")}
                                onClick={() =>
                                  ask({
                                    action: "eject",
                                    id: p.id,
                                    title: msg("safelyEjectDevice"),
                                    description: p.title,
                                  })
                                }
                              >
                                <Eject />
                              </SidebarMenuAction>
                            </Hint>
                          )}
                        </SidebarMenuItem>
                      );
                    })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </VerticalArea>
      </SidebarContent>
      <SidebarResize />
    </Sidebar>
  );
}
export type TabRefreshInfo = {
  loading: boolean;
  disabled: boolean;
  label: string;
  run: () => void;
};
export default function Manager({
  api,
  id,
  active,
  onRefreshChange,
}: {
  api: ManagerBridge;
  id: string;
  active: boolean;
  onRefreshChange?: (id: string, info: TabRefreshInfo | null) => void;
}) {
  useLocale();
  const [view, set] = useState<View>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [prompt, ask] = useState<Prompt>(),
    [draft, edit] = useState<string>(),
    [input, type] = useState("");
  const current = useRef<View | undefined>(undefined),
    running = useRef(false),
    again = useRef(false),
    changed = useRef(false),
    live = useRef(active);
  const pending = useRef(false);
  pending.current = !!prompt || draft !== undefined;
  async function run(action: string, key?: string, value?: string) {
    if (!live.current || running.current) return;
    running.current = true;
    wait(true);
    fail("");
    try {
      const v = await api.command("manage", id, {
        action,
        version: current.current?.version,
        id: key,
        input: value,
      });
      if (!v) return;
      current.current = v;
      set(v);
      if (action === "save") edit(undefined);
      ask(undefined);
    } catch (e) {
      fail(errorText(e));
    } finally {
      running.current = false;
      wait(false);
      if (live.current && again.current) {
        again.current = false;
        void run("start");
      }
    }
  }
  useEffect(() => {
    live.current = active;
    if (!active) return;
    if (running.current) again.current = true;
    else void run("start");
    const off = api.directory(id, () => {
      if (pending.current || running.current) {
        changed.current = true;
        return;
      }
      void run("reload");
    });
    return () => {
      live.current = false;
      off();
    };
  }, [active, api, id]);
  useEffect(() => {
    if (active && changed.current && !pending.current && !busy) {
      changed.current = false;
      void run("reload");
    }
  }, [active, prompt, busy, draft]);
  useEffect(() => {
    if (!active) ask(undefined);
  }, [active]);
  function show(p: Prompt, initial = "") {
    type(initial);
    ask(p);
  }
  const file = view?.file,
    editing = draft !== undefined,
    locked = busy || editing;
  useFileReader("manager",p=>view?{
    folder:view.folder,query:view.query,hidden:view.hidden,trash:view.trash,more:view.more||view.truncated,busy,
    entries:entries(view.rows.map(({name,folder,size})=>({name,folder,size})),p),
    selected:file?.name,format:file?.format,editing,dirty:editing&&draft!==file?.content,
    ...(file&&!file.bytes?{buffer:excerpt(draft??file.content??"",p)}:{})
  }:{loading:true});
  const unsaved = editing && draft !== file?.content ? (file?.name ?? "") : "";
  useEffect(() => {
    void api.command("file-dirty", id, unsaved);
  }, [api, id, unsaved]);
  const back = !!(file || view?.query);
  const refreshFn = useRef<() => void>(() => {});
  refreshFn.current = () => {
    void run(view ? "refresh" : "start");
  };
  useEffect(() => {
    if (!onRefreshChange) return;
    onRefreshChange(id, {
      loading: busy,
      disabled: busy,
      label: msg("refresh"),
      run: () => refreshFn.current(),
    });
    return () => onRefreshChange(id, null);
  }, [onRefreshChange, id, busy]);
  return (
    <WorkspacePage>
      <Places
        items={view?.navigation ?? []}
        disabled={locked}
        go={(p) => void run("place", p.id)}
        ask={show}
      />
      <WorkspaceContent>
        <WorkspaceHeader
          icon={<Folder />}
          label={msg("fileManagerSidebar")}
          parents={
            view && (file || view.query)
              ? [view.specialId ? localizedLabel(view.title) : view.title]
              : view?.parent && view.parentLabel
                ? [view.parentLabel]
                : []
          }
          current={
            file?.name ||
            view?.query ||
            (view?.specialId ? localizedLabel(view.title) : view?.title) ||
            ""
          }
        >
          {busy && <Spinner aria-label={msg("readingLabel")} />}
          {back ? (
            <Hint
              label={
                file && view?.query ? msg("backToResults") : msg("backToFolder")
              }
            >
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={locked}
                aria-label={
                  file && view?.query
                    ? msg("backToResults")
                    : msg("backToFolder")
                }
                onClick={() => run("back")}
              >
                <ArrowLeft />
              </Button>
            </Hint>
          ) : (
            <Hint label={msg("parentFolder")}>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={locked || !view?.parent}
                aria-label={msg("parentFolder")}
                onClick={() => run("up")}
              >
                <ArrowUp />
              </Button>
            </Hint>
          )}
          {file ? (
            editing ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => edit(undefined)}
                >
                  {msg("cancel")}
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => run("save", undefined, draft)}
                >
                  <Save data-icon="inline-start" />
                  {msg("save")}
                </Button>
              </>
            ) : (
              file.editable && (
                <Hint label={msg("editFile")}>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={msg("editFile")}
                    disabled={busy}
                    onClick={() => edit(file.content)}
                  >
                    <Pencil />
                  </Button>
                </Hint>
              )
            )
          ) : (
            <>
              {view &&
                !back &&
                (view.trash ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || !view.rows.length}
                    onClick={() =>
                      show({
                        action: "empty",
                        title: msg("emptySystemTrash"),
                        description: msg("allItemsInTheTrashIncluding"),
                        danger: true,
                      })
                    }
                  >
                    {msg("empty")}
                  </Button>
                ) : (
                  <>
                    <Hint label={msg("searchFileContents")}>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={msg("searchFileContents")}
                        disabled={busy}
                        onClick={() =>
                          show({
                            action: "search",
                            title: msg("searchFileContents"),
                            field: msg("keyword"),
                          })
                        }
                      >
                        <Search />
                      </Button>
                    </Hint>
                    <DropdownMenu>
                      <Hint label={msg("new")}>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={msg("new")}
                              disabled={busy}
                            />
                          }
                        >
                          <Plus />
                        </DropdownMenuTrigger>
                      </Hint>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onClick={() =>
                            show({
                              action: "new-folder",
                              title: msg("newFolder"),
                              field: msg("folderName"),
                            })
                          }
                        >
                          <Folder />
                          {msg("newFolder")}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() =>
                            show({
                              action: "new-file",
                              title: msg("newFile"),
                              field: msg("fileName"),
                            })
                          }
                        >
                          <FileText />
                          {msg("newFile")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <DropdownMenu>
                      <Hint label={msg("folderActions")}>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              aria-label={msg("folderActions")}
                              disabled={busy}
                            />
                          }
                        >
                          <Settings2 />
                        </DropdownMenuTrigger>
                      </Hint>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => run("favorite")}>
                          <Star />
                          {view.favorite
                            ? msg("removeFavorite")
                            : msg("addFolderToFavorites")}
                        </DropdownMenuItem>
                        {view.paste && (
                          <DropdownMenuItem onClick={() => run("paste")}>
                            <ClipboardPaste />
                            {msg("filePaste")}
                            <span className="truncate">{view.paste}</span>
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => run("hidden")}>
                          <Eye />
                          {view.hidden
                            ? msg("hideHiddenItems")
                            : msg("showHiddenItems")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </>
                ))}
            </>
          )}
        </WorkspaceHeader>
        {file?.ticket && file.format && file.bytes ? (
          <OfficeView api={api} key={file.ticket} file={{format:file.format,bytes:file.bytes,ticket:file.ticket}}
            saved={next=>set(v=>v?.file?.ticket===file.ticket&&v?.file?{...v,file:{...v.file,...next}}:v)}/>
        ) : <VerticalArea
          key={(file?.name ?? "") + view?.folder + view?.query}
          className="min-h-0 flex-1"
        >
          <div className="flex min-w-0 flex-col gap-4 p-4 pt-0">
            {!prompt && <Notice text={error} />}
            {file ? (
              editing ? (
                <FileEditor
                  name={file.name}
                  value={draft}
                  locked={busy}
                  change={edit}
                  save={() => void run("save", undefined, draft)}
                />
              ) : file.format && file.bytes ? (
                <MediaViewer
                  file={{ format: file.format, bytes: file.bytes }}
                  name={file.name}
                />
              ) : /\.(md|mdx|markdown)$/i.test(file.name) ? (
                <PlanBody text={file.content} />
              ) : (
                <FilePreview path={file.name} content={file.content} />
              )
            ) : (
              view && (
                <>
                  {view.rows.length ? (
                    <ItemGroup className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,var(--container-xs)),1fr))]">
                      {view.rows.map((row) => (
                        <Context.Root
                          key={row.key}
                          disabled={busy || !!view.query || view.trash}
                        >
                          <Context.Trigger
                            render={
                              <Item size="xs" key={row.key} {...(!view.trash?dragReference("manage",id,{action:"quote",id:row.id,version:view.version}):{})}>
                                {view.trash && (
                                  <ItemMedia variant="icon">
                                    {row.folder ? <Folder /> : <FileText />}
                                  </ItemMedia>
                                )}
                                <ItemContent className="min-w-0">
                                  {view.trash ? (
                                    <ItemTitle className="max-w-full">
                                      <Hint label={row.name}>
                                        <span className="truncate">
                                          {row.name}
                                        </span>
                                      </Hint>
                                    </ItemTitle>
                                  ) : (
                                    <Hint label={row.name}>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="w-full min-w-0 justify-start"

                                        disabled={busy}
                                        onClick={() => run("open", row.id)}
                                      >
                                        {row.folder ? (
                                          <Folder data-icon="inline-start" />
                                        ) : (
                                          <FileText data-icon="inline-start" />
                                        )}
                                        <span className="truncate">
                                          {row.name}
                                        </span>
                                      </Button>
                                    </Hint>
                                  )}
                                  {(row.detail || row.size != null) && (
                                    <Hint label={row.detail}>
                                      <ItemDescription
                                        data-copyable=""
                                        className="truncate"
                                      >
                                        {[size(row.size), row.detail]
                                          .filter(Boolean)
                                          .join(" · ")}
                                      </ItemDescription>
                                    </Hint>
                                  )}
                                </ItemContent>
                                {!view.query && (
                                  <ItemActions>
                                    {view.trash ? (
                                      <Hint
                                        label={msg("restoreLabel") + row.name}
                                      >
                                        <Button
                                          variant="ghost"
                                          size="icon-sm"
                                          aria-label={
                                            msg("restoreLabel") + row.name
                                          }
                                          disabled={busy}
                                          onClick={() =>
                                            show({
                                              action: "restore",
                                              id: row.id,
                                              title: msg("restoreThisItem"),
                                              description:
                                                row.detail || row.name,
                                            })
                                          }
                                        >
                                          <RotateCcw />
                                        </Button>
                                      </Hint>
                                    ) : null}
                                  </ItemActions>
                                )}
                              </Item>
                            }
                          />
                          {!view.query && !view.trash && (
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={()=>run("quote",row.id)}>{msg("quoteChat")}</DropdownMenuItem>
                              <DropdownMenuItem onClick={()=>run("copy-path",row.id)}>{msg("refPath")}</DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => run("open", row.id)}
                              >
                                {row.folder ? <FolderOpen /> : <FileText />}
                                {row.folder ? msg("open") : msg("preview")}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() =>
                                  show(
                                    {
                                      action: "rename",
                                      id: row.id,
                                      title: msg("rename"),
                                      field: msg(
                                        row.folder ? "folderName" : "fileName",
                                      ),
                                    },
                                    row.name,
                                  )
                                }
                              >
                                <Pencil />
                                {msg("rename")}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => run("copy", row.id)}
                              >
                                <Copy />
                                {msg("copy")}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => run("cut", row.id)}
                              >
                                <Scissors />
                                {msg("fileCut")}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() =>
                                  show({
                                    action: "trash",
                                    id: row.id,
                                    title: msg("moveToTrash"),
                                    description: row.name,
                                    danger: true,
                                  })
                                }
                              >
                                <Trash2 />
                                {msg("moveToTrashLabel")}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          )}
                        </Context.Root>
                      ))}
                    </ItemGroup>
                  ) : (
                    <Empty>
                      <EmptyHeader>
                        <EmptyMedia variant="icon">
                          <FolderOpen />
                        </EmptyMedia>
                        <EmptyTitle>
                          {view.query
                            ? msg("noMatches")
                            : view.trash
                              ? msg("trashIsEmpty")
                              : msg("noVisibleItems")}
                        </EmptyTitle>
                      </EmptyHeader>
                    </Empty>
                  )}
                  {view.more ? (
                    <MoreRows cursor={view.rows.length} busy={busy} load={()=>run("more")} />
                  ) : (
                    view.truncated && (
                      <Notice
                        text={msg("showingTheFirst200ResultsNarrow")}
                        ok
                      />
                    )
                  )}
                </>
              )
            )}
          </div>
        </VerticalArea>}
      </WorkspaceContent>
      {active && prompt && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) {
              ask(undefined);
              fail("");
            }
          }}
        >
          <DialogContent showCloseButton={false}>
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                void run(prompt.action, prompt.id, input);
              }}
            >
              <DialogHeading
                title={prompt.title}
                description={prompt.description}
              />
              {prompt.field && (
                <Field>
                  <FieldLabel htmlFor={id + "-field"}>
                    {prompt.field}
                  </FieldLabel>
                  <Input
                    id={id + "-field"}
                    autoFocus
                    required
                    value={input}
                    onChange={(e) => type(e.target.value)}
                  />
                </Field>
              )}
              <Notice text={error} />
              <DialogFooter>
                <DialogClose
                  render={
                    <Button type="button" variant="outline" disabled={busy} />
                  }
                >
                  {msg("cancel")}
                </DialogClose>
                <Button
                  type="submit"
                  disabled={busy || (!!prompt.field && !input.trim())}
                  variant={prompt.danger ? "destructive" : "default"}
                >
                  {prompt.field
                    ? prompt.action === "search"
                      ? msg("search")
                      : msg("new")
                    : msg("confirm")}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </WorkspacePage>
  );
}
