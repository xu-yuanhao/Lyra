import {MoreRows} from "./more-rows";
import {dragReference} from "./reference-drag";
import {ContextMenu as Context} from "@base-ui/react/context-menu";
import {DropdownMenuContent,DropdownMenuItem} from "@/components/ui/dropdown-menu";
import {OfficeView} from "./office-view";
import {useFileReader,excerpt,entries} from "./file-context";
import { GitBranch, Save, Undo2, History } from "lucide-react";
import { FileEditor, MediaViewer, type Media } from "./file-viewer";
import { PlanBody } from "./plan-body";
import { Tabs } from "@/components/ui/tabs";
import { TabStrip } from "./tab-strip";
import { Input } from "@/components/ui/input";
import { Eye, Code } from "lucide-react";
type Hit = { path: string; line: number; detail: string };
type Draft = {
  text: string;
  original: string;
  preview: boolean;
  readonly: boolean;
};
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { useRef } from "react";
type Change = {
  path: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  conflicted: boolean;
  status: string;
};
type Commit = {
  hash: string;
  shortHash: string;
  subject: string;
  authorName: string;
  authoredAt: string;
};
type GitRequest = { op: string; scope?: string; path?: string; hash?: string };
type GitResult =
  boolean | { branch: string; rows: Change[] } | Commit[] | string | void;
import { msg, useLocale } from "./locale";
import { Hint } from "./hint";
import { SidebarResize } from "./sidebar-resize";
import {
  WorkspacePage,
  WorkspaceHeader,
  WorkspaceContent,
} from "./workspace-page";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { FileCode, FolderTree } from "lucide-react";

import { Spinner } from "@/components/ui/spinner";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockCopyButton,
  CodeBlockContent,
  CodeBlockLine,
} from "@/components/ui/code-block";
import { useSourceLines } from "./use-source-lines";
import { VerticalArea, Notice, errorText } from "./shared";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenuBadge,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuButton,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import { ChevronRightIcon, FileIcon, FolderIcon } from "lucide-react";
type Row = { type: "file" | "folder"; name: string; path: string };
export type FileBridge = import("./office-view").OfficeBridge & {
  command(action:"tree-action",id:string,value:{path:string;op:string;name?:string}):Promise<void>;
  command(action:"quote-git",id:string,value:GitRequest):Promise<void>;
  command(action: "file-tabs", id: string, value: string[]): Promise<void>;
  command(
    action: "language" | "end-language",
    id: string,
    value: {
      path: string;
      content?: string;
      op?: string;
      line?: number;
      column?: number;
    },
  ): Promise<import("./file-viewer").LanguageResult>;
  command(action: "file-dirty", id: string, value: string): Promise<void>;
  command(
    action: "git-tools",
    id: string,
    value: GitRequest,
  ): Promise<GitResult>;
  command(
    action: "save-file",
    id: string,
    value: { path: string; content: string; original: string },
  ): Promise<string>;
  command(
    action: "list-files",
    id: string,
    value: { path: string; offset: number },
  ): Promise<{ items: Row[]; more: boolean }>;
  command(
    action: "preview-file",
    id: string,
    value: { path: string; metadata: true },
  ): Promise<{ content: string; editable: boolean } | Media>;
  command(
    action: "release-file",
    id: string,
    value: { path: string },
  ): Promise<void>;
  command(
    action: "search-files",
    id: string,
    value: { query: string },
  ): Promise<{ hits: Hit[]; truncated: boolean }>;
};
type TabRefreshInfo = { loading: boolean; disabled: boolean; label: string; run: () => void };
type Props = { api: FileBridge; id: string; requestFile?:{seq:number,key:string};restored?: string[]; onRefreshChange?: (id: string, info: TabRefreshInfo | null) => void };
function treeItems(path:string,folder:boolean,run:(path:string,op:string)=>void){
  const items=[["quote","quoteChat"],["copy","refPath"],["relative","refRelative"],["manager","refManager"],["reveal","refReveal"],["terminal","refTerminal"],["newFile","newFile"],["newFolder","newFolder"],["rename","rename"],["trash","refTrash"]] as const;
  return items.filter(([op])=> (folder||!op.startsWith("new"))&&(path||!["relative","trash","rename"].includes(op))).map(([op,label])=>
    <DropdownMenuItem key={op} variant={op==="trash"?"destructive":"default"} onClick={()=>run(path,op)}>{msg(label)}</DropdownMenuItem>);
}

function Directory(
  props: Props & {
    path: string;
    revision: number;
    tree:(path:string,op:string)=>void;
    selected: string;
    select: (path: string) => void;
  },
) {
  const { api, id, path, selected, select, revision } = props;
  const [items, setItems] = useState<Row[]>([]),
    [page, setPage] = useState({ revision, offset: 0 }),
    [more, setMore] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true);
  useEffect(() => {
    let live = true;
    const offset = page.revision === revision ? page.offset : 0;
    setError("");
    setBusy(true);
    api
      .command("list-files", id, { path, offset })
      .then((result) => {
        if (!live) return;
        if (!result) throw Error(msg("refreshTheProjectFolder"));
        setItems((old) => (offset ? [...old, ...result.items] : result.items));
        setMore(result.more);
      })
      .catch((e) => {
        if (live) setError(errorText(e));
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [api, id, path, page, revision]);
  return (
    <>
      {items.map((row) => (
        <Context.Root key={row.path}><Context.Trigger render={<SidebarMenuItem {...dragReference("tree-action",id,{op:"quote",path:row.path})}/>}>

          {row.type === "file" ? (
            <Hint label={row.name}>
              <SidebarMenuButton
                isActive={selected === row.path}
                aria-current={selected === row.path ? "page" : undefined}
                onClick={() => select(row.path)}
              >
                <FileIcon />
                <span>{row.name}</span>
              </SidebarMenuButton>
            </Hint>
          ) : (
            <Collapsible className="group/collapsible [&>button[data-panel-open]>svg:first-child]:rotate-90">
              <Hint label={row.name}>
                <SidebarMenuButton render={<CollapsibleTrigger />}>
                  <ChevronRightIcon className="transition-transform" />
                  <FolderIcon />
                  <span>{row.name}</span>
                </SidebarMenuButton>
              </Hint>
              <CollapsibleContent>
                <SidebarMenuSub>
                  <Directory {...props} path={row.path} />
                </SidebarMenuSub>
              </CollapsibleContent>
            </Collapsible>
          )}
        </Context.Trigger>
          <DropdownMenuContent>
            {row.type==="file"&&<DropdownMenuItem onClick={()=>select(row.path)}>{msg("refOpen")}</DropdownMenuItem>}
            {treeItems(row.path,row.type==="folder",props.tree)}
          </DropdownMenuContent>
        </Context.Root>
      ))}
      {(error || busy || more || !items.length) && (
        <SidebarMenuItem>
          {error ? (
            <Notice text={error} />
          ) : busy ? (
            <Spinner />
          ) : more ? (
            <MoreRows cursor={items.length} busy={busy} load={()=>setPage({revision,offset:items.length})} />
          ) : (
            <SidebarMenuButton disabled>{msg("emptyFolder")}</SidebarMenuButton>
          )}
        </SidebarMenuItem>
      )}
    </>
  );
}
function Highlight({ content, path }: { content: string; path: string }) {
  useLocale();
  const lines = useSourceLines(
    content,
    path.split(".").pop()!.toLowerCase(),
  );
  return (
    <CodeBlockContent wrap lineNumbers>
      {lines.map((line, i) => (
        <CodeBlockLine key={i}>{line}</CodeBlockLine>
      ))}
    </CodeBlockContent>
  );
}
export function FilePreview({
  content,
  path,
}: {
  content: string;
  path: string;
}) {
  useLocale();
  return (
    <CodeBlock className="bg-background">
      <CodeBlockActions>
        <CodeBlockCopyButton value={content} />
      </CodeBlockActions>
      {!content ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{msg("emptyFile")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : content.length > 64000 || content.split("\n", 2001).length > 2000 ? (
        <CodeBlockContent wrap>{content}</CodeBlockContent>
      ) : (
        <Highlight path={path} content={content} />
      )}
    </CodeBlock>
  );
}

function Explorer(props: Props) {
  useLocale();
  const { api, id, onRefreshChange } = props;
  const [selected, select] = useState(""),
    [revision, refresh] = useState(0),
    [git, toggle] = useState(false);
  const [text, edit] = useState(""),
    [original, base] = useState(""),
    [ready, loaded] = useState(false),
    [error, fail] = useState(""),
    [saving, saveBusy] = useState(false);
  const [changes, list] = useState<Change[]>([]),
    [commits, log] = useState<Commit[]>([]),
    [branch, branchName] = useState(""),
    [entry, pick] = useState<Change>(),
    [commit, view] = useState<Commit>(),
    [diff, render] = useState<string>(),
    [scope, compare] = useState("unstaged"),
    [loading, wait] = useState(false);
  const seq = useRef(0);
  const { setOpenMobile } = useSidebar();
  const [nextFile, ask] = useState<string>();
  const [mutation,request]=useState<{path:string;op:string}>(),[name,setName]=useState("");
  function tree(path:string,op:string){
    if(["rename","trash","newFile","newFolder"].includes(op)){
      setName(op==="rename"?path.split("/").pop()!:"");request({path,op});return;
    }
    void api.command("tree-action",id,{path,op}).catch(e=>fail(errorText(e)));
  }
  async function applyTree(){
    if(!mutation)return;
    try{await api.command("tree-action",id,{...mutation,name});refresh(n=>n+1)}
    catch(e){fail(errorText(e))}
  }
  const dirty = text !== original;
  const [readonly, lock] = useState(false);
  const [tabs, setTabs] = useState<string[]>(props.restored ?? []),
    [media, setMedia] = useState<Media>(),
    [preview, display] = useState(false),
    [line, jump] = useState<number>();
  const lastRequest=useRef(0);
  useEffect(()=>{
    if(props.requestFile && lastRequest.current!==props.requestFile.seq){
      lastRequest.current=props.requestFile.seq;
      load(props.requestFile.key);
    }
  },[props.requestFile?.seq]);
  const restorePath = useRef(props.restored?.at(-1));
  useEffect(() => {
    if (restorePath.current && !selected) load(restorePath.current);
    restorePath.current = undefined;
  }, []);
  useEffect(() => {
    const list = tabs.filter((t) => t !== selected);
    if (tabs.includes(selected)) list.push(selected);
    void api.command("file-tabs", id, list).catch(() => {});
  }, [api, id, tabs, selected]);
  const drafts = useRef(new Map<string, Draft>());
  const [query, filter] = useState(""),
    [results, found] = useState<{ hits: Hit[]; truncated: boolean }>(),
    [searching, search] = useState(false),
    [searchError, warn] = useState("");
  const unsaved = tabs
    .filter((t) =>
      t === selected
        ? dirty
        : drafts.current.get(t)?.text !== drafts.current.get(t)?.original,
    )
    .join(", ");
  useEffect(() => {
    void api.command("file-dirty", id, unsaved);
  }, [api, id, unsaved]);
  const [closing, closeTab] = useState(false);
  const [epoch, bump] = useState(0);
  const markdown = /\.(md|markdown|mdx)$/i.test(selected);
  useEffect(() => {
    let live = true;
    warn("");
    found(undefined);
    if (!query.trim() || git) {
      search(false);
      return;
    }
    search(true);
    const timer = setTimeout(() => {
      void api
        .command("search-files", id, { query })
        .then((r) => {
          if (live) found(r);
        })
        .catch((e) => {
          if (live) warn(errorText(e));
        })
        .finally(() => {
          if (live) search(false);
        });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, id, api, git, revision]);
  function removeTab(path: string) {
    const rest = tabs.filter((t) => t !== path);
    setTabs(rest);
    drafts.current.delete(path);
    void api.command("release-file", id, { path }).catch(() => {});
    if (selected === path)
      load(rest[Math.max(0, tabs.indexOf(path) - 1)] ?? "", false, true);
  }
  function close(path: string) {
    const cached = drafts.current.get(path);
    if (path === selected ? dirty : cached?.text !== cached?.original) {
      closeTab(true);
      ask(path);
    } else removeTab(path);
  }
  const run = (req: GitRequest) => api.command("git-tools", id, req);
  const [repo, setRepo] = useState(false);
  useFileReader("project",p=>({
    mode:git?"git":!selected?"tree":media?.format??(markdown&&preview?"markdown":"editor"),
    openFiles:entries(tabs,p),unsaved,repository:repo,
    ...(git?{branch,loading,scope,change:entry,commit,changes:entries(changes,p),commits:entries(commits,p),...(diff!==undefined&&!loading?{diff:excerpt(diff,p)}:{})}:
    {selected,ready,dirty,readonly,search:query?{query,searching,hits:entries(results?.hits??[],p),truncated:results?.truncated}:undefined,
      ...(ready&&!media?{buffer:excerpt(text,p)}:{})})
  }));
  useEffect(() => {
    let live = true;
    void api
      .command("git-tools", id, { op: "available" })
      .then((v) => {
        if (live) setRepo(v === true);
      })
      .catch(() => {
        if (live) setRepo(false);
      });
    return () => {
      live = false;
    };
  }, [api, id, revision]);
  function load(path: string, discard = false, removing = false, at?: number) {
    if (saving) return;
    setOpenMobile(false);
    jump(at);
    if (at) display(false);
    if (path === selected && !discard && ready) return;
    if (selected && ready && !media && !removing && !discard)
      drafts.current.set(selected, { text, original, preview, readonly });
    if (discard) drafts.current.delete(path);
    lock(false);
    setMedia(undefined);
    bump((n) => n + 1);
    display(!at && /\.(md|markdown|mdx)$/i.test(path));
    const n = ++seq.current;
    select(path);
    loaded(false);
    base("");
    edit("");
    fail("");
    setOpenMobile(false);
    if (!path) return;
    const cached = drafts.current.get(path);
    if (cached) {
      lock(cached.readonly);
      base(cached.original);
      edit(cached.text);
      display(!at && cached.preview);
      loaded(true);
      return;
    }
    void api
      .command("preview-file", id, { path, metadata: true })
      .then((v) => {
        if (n !== seq.current) return;
        setTabs((old) => (old.includes(path) ? old : [...old, path]));
        if ("bytes" in v) {
          setMedia(v);
          loaded(true);
          return;
        }
        lock(!v.editable);
        edit(v.content);
        base(v.content);
        loaded(true);
      })
      .catch((e) => {
        if (n === seq.current) fail(errorText(e));
      });
  }
  async function save() {
    if (!dirty || saving) return;
    saveBusy(true);
    fail("");
    try {
      const v = await api.command("save-file", id, {
        path: selected,
        content: text,
        original,
      });
      if (typeof v !== "string") throw Error(msg("fileUnavailable"));
      drafts.current.delete(selected);
      base(v);
      edit(v);
    } catch (e) {
      fail(errorText(e));
    } finally {
      saveBusy(false);
    }
  }
  async function reload() {
    const n = ++seq.current;
    wait(true);
    fail("");
    pick(undefined);
    view(undefined);
    render(undefined);
    list([]);
    log([]);
    branchName("");
    try {
      const result = await run({ op: "list" });
      if (
        n !== seq.current ||
        !result ||
        typeof result !== "object" ||
        Array.isArray(result)
      )
        return;
      list(result.rows);
      branchName(result.branch || "HEAD");
      const history = await run({ op: "history" }).catch(() => []);
      if (n === seq.current && Array.isArray(history)) log(history);
    } catch (e) {
      if (n === seq.current) fail(errorText(e));
    } finally {
      if (n === seq.current) wait(false);
    }
  }
  async function inspect(row: Change | Commit, next = "unstaged") {
    const n = ++seq.current;
    setOpenMobile(false);
    fail("");
    render(undefined);
    compare(next);
    wait(true);
    pick("path" in row ? row : undefined);
    view("hash" in row ? row : undefined);
    try {
      const result = await run(
        "hash" in row
          ? { op: "show", hash: row.hash }
          : { op: "diff", path: row.path, scope: next },
      );
      if (n === seq.current && typeof result === "string")
        render(result || msg("wkEmpty"));
    } catch (e) {
      if (n === seq.current) fail(errorText(e));
    } finally {
      if (n === seq.current) wait(false);
    }
  }
  async function mutate(op: string) {
    if (!entry || loading) return;
    wait(true);
    try {
      await run({ op, path: entry.path });
      await reload();
    } catch (e) {
      fail(errorText(e));
      wait(false);
    }
  }
  const parts = selected.split("/");
  const unlocked =
    entry &&
    !entry.conflicted &&
    !entry.path.endsWith("/") &&
    !["renamed", "copied"].includes(entry.status);
  const sidebar = (
    <Sidebar variant="floating" className="h-full">
      <SidebarContent className="overflow-hidden">
        <VerticalArea className="min-h-0 flex-1">
          <SidebarGroup>
            <SidebarGroupContent>
              {git ? (
                <>
                  <SidebarGroupLabel>
                    <GitBranch />
                    {branch || msg("wkChanges")}
                  </SidebarGroupLabel>
                  <SidebarMenu>
                    {changes.map((c) => (
                      <Context.Root key={c.path}><Context.Trigger render={<SidebarMenuItem {...dragReference("quote-git",id,{op:"diff",path:c.path,scope:c.staged&&!c.unstaged?"staged":"unstaged"})}/>}>
                        <Hint label={c.path}>
                          <SidebarMenuButton
                            isActive={entry === c}
                            onClick={() =>
                              void inspect(
                                c,
                                c.staged && !c.unstaged ? "staged" : "unstaged",
                              )
                            }
                          >
                            <FileIcon />
                            <span className="min-w-0 truncate">{c.path}</span>
                            <SidebarMenuBadge className="static ml-auto shrink-0">
                              {c.conflicted
                                ? "!"
                                : c.untracked
                                  ? "U"
                                  : c.staged
                                    ? "+"
                                    : "M"}
                            </SidebarMenuBadge>
                          </SidebarMenuButton>
                        </Hint>
                      </Context.Trigger><DropdownMenuContent>
 <DropdownMenuItem onClick={()=>void api.command("quote-git",id,{op:"diff",path:c.path,scope:c.staged&&!c.unstaged?"staged":"unstaged"}).catch(e=>fail(errorText(e)))}>{msg("quoteChat")}</DropdownMenuItem>
 <DropdownMenuItem onClick={()=>void navigator.clipboard.writeText(c.path)}>{msg("refRelative")}</DropdownMenuItem>
 </DropdownMenuContent></Context.Root>
                    ))}
                  </SidebarMenu>
                </>
              ) : (
                <div className="flex flex-col gap-2">
                  <Context.Root><Context.Trigger render={<div/>}>
                  <Input
                    type="search"
                    aria-label={msg("fileSearch")}
                    placeholder={msg("fileSearch")}
                    value={query}
                    onChange={(e) => filter(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") filter("");
                    }}
                  />
                  </Context.Trigger><DropdownMenuContent>{treeItems("",true,tree)}</DropdownMenuContent></Context.Root>
                  {query.trim() ? (
                    <>
                      <Notice text={searchError} />
                      {searching ? (
                        <Spinner />
                      ) : (
                        results && (
                          <SidebarMenu>
                            {!results.hits.length && (
                              <SidebarGroupLabel>
                                {msg("noMatches")}
                              </SidebarGroupLabel>
                            )}
                            {results.hits.map((hit, i) => (
                              <SidebarMenuItem key={i}>
                                <Hint
                                  label={
                                    hit.path +
                                    " · " +
                                    hit.line +
                                    " " +
                                    hit.detail
                                  }
                                >
                                  <SidebarMenuButton
                                    size="lg"
                                    isActive={
                                      hit.path === selected && hit.line === line
                                    }
                                    onClick={() =>
                                      load(hit.path, false, false, hit.line)
                                    }
                                  >
                                    <FileIcon />
                                    <span className="flex min-w-0 flex-col">
                                      <span className="truncate">
                                        {hit.path} · {hit.line}
                                      </span>
                                      <span className="truncate text-muted-foreground">
                                        {hit.detail}
                                      </span>
                                    </span>
                                  </SidebarMenuButton>
                                </Hint>
                              </SidebarMenuItem>
                            ))}
                            {results.truncated && (
                              <Notice text={msg("fileTruncated")} />
                            )}
                          </SidebarMenu>
                        )
                      )}
                    </>
                  ) : (
                    <SidebarMenu>
                      <Directory
                        tree={tree}
                        revision={revision}
                        {...props}
                        path=""
                        selected={selected}
                        select={load}
                      />
                    </SidebarMenu>
                  )}
                </div>
              )}
            </SidebarGroupContent>
          </SidebarGroup>
          {git && !!commits.length && (
            <SidebarGroup>
              <SidebarGroupLabel>{msg("commitHistory")}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {commits.map((c) => (
                    <Context.Root key={c.hash}><Context.Trigger render={<SidebarMenuItem {...dragReference("quote-git",id,{op:"show",hash:c.hash})}/>}>
                      <Hint
                        label={
                          c.shortHash + " · " + c.authorName + " · " + c.subject
                        }
                      >
                        <SidebarMenuButton
                          isActive={commit === c}
                          onClick={() => void inspect(c)}
                        >
                          <History />
                          <span>{c.subject}</span>
                        </SidebarMenuButton>
                      </Hint>
                    </Context.Trigger><DropdownMenuContent>
 <DropdownMenuItem onClick={()=>void api.command("quote-git",id,{op:"show",hash:c.hash}).catch(e=>fail(errorText(e)))}>{msg("quoteChat")}</DropdownMenuItem>
 <DropdownMenuItem onClick={()=>void navigator.clipboard.writeText(c.hash)}>{msg("refHash")}</DropdownMenuItem>
 </DropdownMenuContent></Context.Root>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}
        </VerticalArea>
      </SidebarContent>
      <AlertDialog open={!!mutation} onOpenChange={open=>{if(!open)request(undefined)}}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>{msg(mutation?.op==="trash"?"refTrash":mutation?.op==="newFile"?"newFile":mutation?.op==="newFolder"?"newFolder":"rename")}</AlertDialogTitle>
            <AlertDialogDescription>{mutation?.path||msg("files")}</AlertDialogDescription></AlertDialogHeader>
          {mutation?.op!=="trash"&&<Input aria-label={msg("name")} autoFocus value={name} onChange={e=>setName(e.target.value)}/>}
          <AlertDialogFooter><AlertDialogCancel>{msg("refCancel")}</AlertDialogCancel><AlertDialogAction onClick={()=>void applyTree()}>{msg("refConfirm")}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <SidebarResize />
    </Sidebar>
  );
  const refreshFn = useRef<() => void>(() => {});
  refreshFn.current = () => {
    if (git) void reload();
    else {
      refresh((n) => n + 1);
      load(selected, true);
    }
  };
  useEffect(() => {
    if (!onRefreshChange) return;
    onRefreshChange(id, {
      loading,
      disabled: dirty || saving || loading,
      label: msg("refreshFolder"),
      run: () => refreshFn.current(),
    });
    return () => onRefreshChange(id, null);
  }, [onRefreshChange, id, loading, dirty, saving]);
  return (
    <>
      {sidebar}
      <WorkspaceContent>
        <AlertDialog
          open={nextFile !== undefined}
          onOpenChange={(v) => {
            if (!v) ask(undefined);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{msg("wkLose")}</AlertDialogTitle>
              <AlertDialogDescription>{nextFile}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{msg("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => {
                  if (nextFile !== undefined) {
                    if (closing) removeTab(nextFile);
                    else load(nextFile, true);
                  }
                  closeTab(false);
                  ask(undefined);
                }}
              >
                {msg("wkDiscard")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <WorkspaceHeader
          label={git ? msg("wkChanges") : msg("projectFileList")}
          icon={git ? <GitBranch /> : <FolderTree />}
          parents={
            !git && parts.length > 1 ? [parts.slice(0, -1).join(" / ")] : []
          }
          current={
            git
              ? entry?.path || commit?.shortHash || branch
              : (parts.at(-1) ?? "")
          }
        >
          {!git && readonly && (
            <span className="text-sm text-muted-foreground">
              {msg("fileReadOnly")}
            </span>
          )}
          {!git && markdown && ready && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => display(!preview)}
            >
              {preview ? <Code /> : <Eye />}
              {msg(preview ? "fileSource" : "preview")}
            </Button>
          )}
          {!git && dirty && (
            <>
              <Hint label={msg("wkDiscard")}>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={msg("wkDiscard")}
                  disabled={saving}
                  onClick={() => {
                    closeTab(false);
                    ask(selected);
                  }}
                >
                  <Undo2 />
                </Button>
              </Hint>
              <Button size="sm" disabled={saving} onClick={save}>
                <Save />
                {msg("wkSave")}
              </Button>
            </>
          )}
          {(repo || git) && (
            <Hint label={git ? msg("projectFileList") : msg("wkChanges")}>
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={!!unsaved || saving}
                aria-label={git ? msg("projectFileList") : msg("wkChanges")}
                onClick={() => {
                  toggle(!git);
                  if (!git) void reload();
                  else {
                    wait(false);
                    drafts.current.clear();
                    load(selected, true);
                  }
                }}
              >
                {git ? <FolderTree /> : <GitBranch />}
              </Button>
            </Hint>
          )}
        </WorkspaceHeader>
        {!git && tabs.length > 0 && (
          <Tabs
            className="mx-4 min-w-0 shrink-0 items-start"
            value={selected}
            onValueChange={(v) => {
              if (typeof v === "string") load(v);
            }}
          >
            <TabStrip
              label={msg("fileOpenTabs")}
              active={selected}
              disabled={saving}
              onClose={close}
              modules={tabs.map((path) => {
                const d = drafts.current.get(path);
                const modified =
                  selected === path ? dirty : d?.text !== d?.original;
                const name = path.split("/").at(-1)!;
                return {
                  id: path,
                  title: tabs.some(
                    (other) =>
                      other !== path && other.split("/").at(-1) === name,
                  )
                    ? path
                    : name,
                  hint: path,
                  closeLabel: msg("closeLabel") + path,
                  icon: <FileIcon />,
                  dirty: modified ? msg("fileUnsaved") : undefined,
                };
              })}
            />
          </Tabs>
        )}
        <Notice text={error} />
        {!git && selected && ready && media?.ticket ? (
          <OfficeView api={api} key={media.ticket} file={media} saved={setMedia}/>
        ) : <VerticalArea
          key={git ? "git" : selected + (preview ? "preview" : "source")}
          className="min-h-0 flex-1"
        >
          <div className="flex min-w-0 flex-col gap-4 p-4 pt-0">
            {git ? (
              <>
                {entry && (
                  <div className="flex flex-wrap gap-2">
                    {entry.staged && entry.unstaged && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          inspect(
                            entry,
                            scope === "staged" ? "unstaged" : "staged",
                          )
                        }
                      >
                        {msg(scope === "staged" ? "wkDiff" : "wkIndex")}
                      </Button>
                    )}
                    {unlocked && (
                      <Button
                        disabled={loading}
                        size="sm"
                        onClick={() =>
                          mutate(scope === "staged" ? "unstage" : "stage")
                        }
                      >
                        {msg(scope === "staged" ? "wkUnstage" : "wkStage")}
                      </Button>
                    )}
                    {unlocked && !entry.staged && !entry.untracked && (
                      <AlertDialog>
                        <AlertDialogTrigger
                          render={
                            <Button
                              disabled={loading}
                              variant="destructive"
                              size="sm"
                            />
                          }
                        >
                          {msg("wkDiscard")}
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>
                              {msg("wkDiscardAsk")}
                            </AlertDialogTitle>
                            <AlertDialogDescription>
                              {entry.path}
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>
                              {msg("cancel")}
                            </AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => mutate("discard")}
                            >
                              {msg("wkDiscard")}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </div>
                )}
                {loading ? (
                  <Spinner />
                ) : diff !== undefined ? (
                  <FilePreview content={diff} path="change.diff" />
                ) : (
                  !error && (
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle>
                          {msg(changes.length ? "chooseDiff" : "wkClean")}
                        </EmptyTitle>
                      </EmptyHeader>
                    </Empty>
                  )
                )}
              </>
            ) : selected ? (
              ready ? (
                media ? (
                  <MediaViewer key={selected} file={media} name={selected} />
                ) : markdown && preview ? (
                  <PlanBody text={text} />
                ) : (
                  <FileEditor
                    language={(query) =>
                      api.command(query ? "language" : "end-language", id, {
                        path: selected,
                        ...query,
                      })
                    }
                    key={epoch}
                    name={selected}
                    value={text}
                    line={line}
                    change={edit}
                    locked={saving || readonly}
                    save={() => void save()}
                  />
                )
              ) : (
                !error && <Spinner />
              )
            ) : (
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FileCode />
                  </EmptyMedia>
                  <EmptyTitle>{msg("selectAFileToPreview")}</EmptyTitle>
                </EmptyHeader>
              </Empty>
            )}
          </div>
        </VerticalArea>}
      </WorkspaceContent>
    </>
  );
}
export default function ProjectFiles(props: Props) {
  useLocale();
  return (
    <WorkspacePage>
      <Explorer {...props} />
    </WorkspacePage>
  );
}
