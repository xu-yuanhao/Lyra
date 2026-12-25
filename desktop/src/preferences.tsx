import {ContextMenu as Context} from "@base-ui/react/context-menu";
import { lazy, Suspense, useEffect, useState, useRef } from "react";
import type { DotMemoryAPI, DotExportFile } from "./dot-memory-details";
const MemoryDetails = lazy(() => import("./dot-memory-details").then(m => ({default:m.DotMemoryDetails})));
const ExportFiles = lazy(() => import("./dot-memory-details").then(m => ({default:m.DotMemoryExportFiles})));
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldGroup,
  FieldTitle,
  FieldDescription,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import {
  ItemGroup,
  Item,
  ItemTitle,
  ItemContent,
  ItemDescription,
  ItemActions,
} from "@/components/ui/item";
import { Empty, EmptyHeader, EmptyDescription } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import { ChevronDown } from "lucide-react";
import { SettingsHeading } from "./settings-heading";
import { Choices } from "./settings-choice";
import { Hint } from "./hint";
import { DialogHeading } from "./dialog-heading";
import { Notice } from "./shared";
import { msg, useLocale, type Key } from "./locale";
type Row = {
  id: string;
  name: string;
  fact?: string;
  revision?: number;
  scope?: string;
  projectId?: string;
  status?: string;
  layer?: string;
  updatedAt?: string;
  sourceType?: string;
  tags?: string[];
  relatedTo?: { targetId: string; name?: string }[];
  proposedAction?: string;
  previous?: string;
  confidence?: number;
  accessCount?: number;
  expiresAt?: string;
  reasons?: string[];
};
type Layer = {
  layer: string;
  messageCount?: number;
  archiveCount?: number;
  activeCount?: number;
};
type Result = {
  rows?: Row[];
  projects?: { id: string; name: string; path: string }[];
  more?: boolean;
  limited?: boolean;
  layers?: Layer[];
  files?: DotExportFile[];
  paths?: string[];
  ftsRecords?: number;
  recallItems?: number;
  matches?: { fact: string }[];
  sessions?: { content: string }[];
  health?: string;
  low?: number;
  stale?: number;
  conflicts?: number;
  turns?: number;
  selected?: {
    fact?: string;
    record?: { fact?: string };
    id?: string;
    memoryId?: string;
  }[];
  canRecover?: boolean;
};
type Query = { action: string; [key: string]: unknown };
export type PreferencesAPI = {
  memoryDetails: DotMemoryAPI;
  preferences: (
    section: "memories",
    d: Query,
  ) => Promise<Result & Partial<Row>>;
};
const pages = {
  frozen: "pinnedFacts",
  shared: "memShared",
  review: "memoryReview",
  history: "memHistory",
  archived: "archivedFlag",
  superseded: "memSuperseded",
  forgotten: "memForgotten",
  cleanup: "memCleanup",
  sessions: "memSessions",
  recall: "memRecall",
  maintenance: "memTools",
} as const;
const labels: Record<string, Key> = {
  assign: "memAssign",
  create: "createFact",
  edit: "editFact",
  archive: "archiveFact",
  restore: "memRestore",
  hard_delete: "memErase",
  tombstone: "memForget",
  link: "memLink",
  apply: "memApply",
  reject: "ignoreFact",
  recover: "memRecover",
  rebuild: "memRebuild",
  export: "memAudit",
  projectFiles: "memFiles",
  shared: "memShared",
  frozen: "pinnedFacts",
  live: "memLive",
  cut: "memCut",
  project: "memProject",
  global: "memGlobal",
  user_declaration: "memMine",
  agent_inference: "memAgent",
  project_fact: "memProjectFact",
  tool_observation: "memObserved",
  imported: "memImported",
  goal_sync: "memTask",
  update: "memChange",
  replace: "memReplace",
  merge: "memMerge",
  supersede: "memReplace",
  deprecate: "archiveFact",
  forget: "archiveFact",
  superseded: "memSuperseded",
  low_confidence: "memLow",
  stale: "memStale",
  expired: "memExpired",
  duplicate: "memDuplicate",
  conflict: "memConflictTag",
};
const label = (s?: string) =>
  msg(s && Object.hasOwn(labels, s) ? labels[s] : "memOther");
const date = (s?: string) =>
  s ? new Date(s).toLocaleString(document.documentElement.lang) : "";
const percent = (v: number) =>
  Intl.NumberFormat(document.documentElement.lang, { style: "percent" }).format(
    v,
  );
export function Preferences({
  api,
  section,
}: {
  api: PreferencesAPI;
  section: "memories";
}) {
  useLocale();
  const [page, go] = useState<keyof typeof pages>("frozen"),
    [scope, filter] = useState("all"),
    [query, search] = useState(""),
    [offset, skip] = useState(0),
    [data, set] = useState<Result>({}),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [note, tell] = useState(""),
    [detail, view] = useState<Row>(),
    [report, inspect] = useState<Result>(),
    [draft, dialog] = useState<{ action: string; r?: Row }>(),
    [value, write] = useState(""),
    [tags, tag] = useState(""),
    [area, choose] = useState("global"),
    [target, link] = useState<Row>();
  const [exportFiles, setExportFiles] = useState<DotExportFile[]>([]);
  const [projects, options] = useState<Record<string, string>>({});
  useEffect(() => {
    let dead = false;
    api
      .preferences(section, { managed: true, action: "projects" })
      .then(({ projects = [] }) => {
        if (!dead)
          options(
            Object.fromEntries(
              projects.map((p) => [
                p.id,
                projects.some((q) => q.name === p.name && q.id !== p.id)
                  ? p.path
                  : p.name,
              ]),
            ),
          );
      })
      .catch(() => {
        if (!dead) fail(msg("memFailed"));
      });
    return () => {
      dead = true;
    };
  }, [api, section]);
  const location = (r: Row) =>
    r.scope === "project"
      ? r.projectId
        ? projects[r.projectId] || msg("memMissing")
        : msg("memUnassigned")
      : label(r.scope);
  useEffect(() => () => { void api.preferences(section, {action:"releaseContext", managed:true}).catch(() => {}); }, [api,section]);
  const seq = useRef(0);
  const call = (action: string, params: object = {}) =>
    api.preferences(section, { ...params, action, managed: true });
  const active = page === "frozen" || page === "shared",
    review = page === "review",
    tools = page === "maintenance",
    recall = page === "recall";
  const a = draft?.action || "",
    editing = a === "create" || a === "edit";
  async function run(task: (n: number) => Promise<void>) {
    const n = ++seq.current;
    wait(true);
    fail("");
    tell("");
    try {
      await task(n);
    } catch {
      if (n === seq.current) fail(msg("memFailed"));
    } finally {
      if (n === seq.current) wait(false);
    }
  }
  function load() {
    return run(async (n) => {
      const result = await call("list", {
        page: target ? "targets" : page,
        scope: target ? target.projectId || "global" : scope,
        query,
        offset,
      });
      if (n === seq.current) set(result);
    });
  }
  useEffect(() => {
    set({});
    fail("");
    tell("");
    wait(false);
    if (recall) return;
    const t = setTimeout(load, query ? 240 : 0);
    return () => {
      clearTimeout(t);
      seq.current++;
    };
  }, [page, scope, query, offset, target]);
  function reset() {
    setExportFiles([]);
    void api.preferences(section, {action:"releaseContext",managed:true}).catch(() => {});
    view(undefined);
    inspect(undefined);
    dialog(undefined);
    link(undefined);
    skip(0);
    search("");
    fail("");
    tell("");
  }
  function begin(action: string, r?: Row) {
    write(action === "edit" ? r!.name : "");
    tag(r?.tags?.join(", ") || "");
    choose(
      r?.projectId ||
        (action === "assign"
          ? ""
          : scope.startsWith("project-")
            ? scope
            : "global"),
    );
    fail("");
    dialog({ action, r });
  }
  async function open(r: Row) {
    if (page !== "history")
      await run(async (n) => {
        const res = await call(
          page === "sessions" ? "session" : review ? "reviewInfo" : "detail",
          { id: r.id },
        );
        if (n !== seq.current) return;
        if (page === "sessions") inspect(res);
        view(
          page === "sessions" ? r : { ...r, ...res, name: res.fact || r.name },
        );
      });
    else view(r);
  }
  function submit() {
    if (busy || !draft) return;
    setExportFiles([]);
    const r = draft.r;
    void run(async (n) => {
      const result = await call(a, {
        id: (target || r)?.id,
        revision: (target || r)?.revision,
        previous: (target || r)?.name,
        proposedAction: r?.proposedAction,
        target: r?.previous,
        value,
        tags,
        scope: area === "global" ? "global" : "project",
        projectId: area === "global" ? undefined : area,
        layer: page === "shared" ? "shared" : "frozen",
        other: r?.id,
      });
      if (n !== seq.current) return;
      dialog(undefined);
      view(undefined);
      inspect(undefined);
      if (tools) {
        if (result?.files) { setExportFiles(result.files); return; }
        tell(
          result?.paths?.join("\n") ||
            msg("memIndexed") +
              " · " +
              result?.ftsRecords +
              " / " +
              msg("memIndexRecall") +
              " · " +
              result?.recallItems,
        );
        return;
      }
      if (target) {
        reset();
        return;
      }
      if (a === "create" && scope !== "all" && scope !== area) {
        filter(area);
        skip(0);
        search("");
        return;
      }
      if (offset || (a === "create" && query)) {
        skip(0);
        search("");
        return;
      }
      await load();
    });
  }
  const notice = (
    <>
      {busy && <Spinner aria-label={msg("loadingSettings")} />}
      <Notice text={error} />
      {note && (
        <Item variant="outline" size="sm">
          <ItemContent
            data-copyable=""
            className="wrap-anywhere whitespace-pre-wrap"
          >
            {note}
          </ItemContent>
        </Item>
      )}
    </>
  );
  const empty = (
    <Empty>
      <EmptyHeader>
        <EmptyDescription>
          {msg(
            query
              ? "noMatches"
              : page === "frozen" && !target
                ? "noFacts"
                : "memEmpty",
          )}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
  const scopes: Record<string, string> = {
    global: msg("memGlobal"),
    ...projects,
  };
  const layers = (r: Result) =>
    r.layers?.map((l) =>
      line(label(l.layer), l.activeCount ?? l.messageCount ?? l.archiveCount),
    );
  function line(name: string, text?: string | number) {
    return text === undefined || text === "" ? null : (
      <Item variant="outline" size="sm" key={name}>
        <ItemContent className="min-w-0 wrap-anywhere" data-copyable="">
          <ItemTitle>{name}</ItemTitle>
          <div className="whitespace-pre-wrap">{text}</div>
        </ItemContent>
      </Item>
    );
  }
  function button(action: string, r?: Row) {
    return (
      <Button
        key={action}
        size="sm"
        disabled={busy}
        variant={action === "apply" ? "default" : "outline"}
        onClick={() => begin(action, r)}
      >
        {label(action)}
      </Button>
    );
  }
  function menu(r: Row) {
    const actions =
      r.scope === "project" && !r.projectId
        ? ["assign", "hard_delete"]
        : r.status === "active"
          ? ["edit", "link", "archive", "tombstone", "hard_delete"]
          : r.status === "archived"
            ? ["restore", "tombstone", "hard_delete"]
            : ["hard_delete"];
    return (
      <DropdownMenuContent align="end">
          {actions.map((k) => (
            <DropdownMenuItem
              key={k}
              variant={k === "hard_delete" ? "destructive" : "default"}
              onClick={() => {
                if (k === "link") {
                  reset();
                  link(r);
                } else begin(k, r);
              }}
            >
              {label(k)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      
    );
  }
  const pager = (data.more || offset > 0) && (
    <Field orientation="horizontal">
      <Button
        size="sm"
        variant="outline"
        disabled={busy || !offset}
        onClick={() => skip(offset - 50)}
      >
        {msg("memPrev")}
      </Button>
      <Button
        className="ml-auto"
        variant="outline"
        size="sm"
        disabled={busy || !data.more}
        onClick={() => skip(offset + 50)}
      >
        {msg("memNext")}
      </Button>
    </Field>
  );
  const warning: Record<string, Key> = {
    hard_delete: "memGone",
    tombstone: "memRedact",
    recover: "memRecoverHint",
    export: "memPrivacy",
    projectFiles: "memPrivacy",
  };
  const status = (r: Row) =>
    r.status === "expired"
      ? msg("memExpired")
      : r.status === "auto_applied"
        ? msg("memAuto")
        : r.status === "approved"
          ? msg("memApplied")
          : r.status === "rejected"
            ? msg("memRejected")
            : r.status === "stability_pending"
              ? msg("memOlder")
              : "";
  const verb = (r: Row) =>
    r.proposedAction === "create" ? msg("memNew") : label(r.proposedAction);
  return (
    <FieldGroup>
      {detail ? (
        <>
          <Field orientation="horizontal">
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                void call("list", {page,scope,query,offset}).catch(() => {});
                view(undefined);
                inspect(undefined);
                fail("");
              }}
            >
              {msg("skillReturn")}
            </Button>
            <FieldTitle>
              {page === "sessions" ? detail.name : msg("memDetails")}
            </FieldTitle>
          </Field>
          {report ? (
            <>
              <ItemGroup>
                {line(
                  msg("memStatus"),
                  msg(report.health === "healthy" ? "memHealthy" : "memCheck"),
                )}
                {line(msg("memTurns"), report.turns)}
                {layers(report)}
                {line(msg("memLow"), report.low)}
                {line(msg("memStale"), report.stale)}
                {line(msg("memConflicts"), report.conflicts)}
              </ItemGroup>
              <Suspense fallback={<Spinner aria-label={msg("dotMemoryDetails.loading")}/>}><MemoryDetails key={detail.id} sessionId={detail.id} api={api.memoryDetails} t={msg}/></Suspense>
              {report.canRecover && button("recover", detail)}
            </>
          ) : (
            <>
              <ItemGroup>
                {line(msg("memCurrent"), detail.previous)}
                {line(
                  detail.proposedAction ? verb(detail) : msg("factText"),
                  detail.name,
                )}
                {line(
                  msg("memScope"),
                  location(detail) + " · " + label(detail.layer),
                )}
                {line(msg("memSource"), label(detail.sourceType))}
                {line(
                  msg("memConfidence"),
                  detail.confidence == null
                    ? undefined
                    : percent(detail.confidence),
                )}
                {line(msg("memUsage"), detail.accessCount)}
                {line(msg("memTagTitle"), detail.tags?.join(", "))}
                {line(msg("memUpdated"), date(detail.updatedAt))}
                {line(msg("memWhen"), date(detail.expiresAt))}
                {line(
                  msg("memRelated"),
                  detail.relatedTo?.map((x) => x.name || x.targetId).join("\n"),
                )}
                {line(msg("memReason"), detail.reasons?.map(label).join(", "))}
              </ItemGroup>
              <Field orientation="horizontal">
                {review ? (
                  <>
                    {button("reject", detail)}
                    {(detail.scope !== "project" || detail.projectId) &&
                      button("apply", detail)}
                  </>
                ) : detail.proposedAction ? (
                  status(detail)
                ) : (
                  <>
                    {detail.status === "active" &&
                      !(detail.scope === "project" && !detail.projectId) &&
                      button("edit", detail)}
                    <DropdownMenu><DropdownMenuTrigger render={<Button type="button" size="sm" variant="outline" disabled={busy}/>}>{msg("memAction")}<ChevronDown/></DropdownMenuTrigger>{menu(detail)}</DropdownMenu>
                  </>
                )}
              </Field>
            </>
          )}
        </>
      ) : (
        <>
          {target ? (
            <Field orientation="horizontal">
              <FieldTitle>{msg("memLink")}</FieldTitle>
              <Button variant="outline" disabled={busy} onClick={reset}>
                {msg("cancel")}
              </Button>
            </Field>
          ) : (
            <SettingsHeading
              heading={
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        id="memory-view"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                      />
                    }
                  >
                    {msg(pages[page])}
                    <ChevronDown />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuRadioGroup
                      value={page}
                      onValueChange={(v) => {
                        if (v !== page) {
                          reset();
                          filter("all");
                          go(v as keyof typeof pages);
                        }
                      }}
                    >
                      {Object.entries(pages).map(([k, v]) => (
                        <DropdownMenuRadioItem value={k} key={k} closeOnClick>
                          {msg(v)}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              }
              label={msg("createFact")}
              onAdd={active ? () => begin("create") : undefined}
              disabled={busy}
            />
          )}
          {tools ? (
            <>
              <ItemGroup>{layers(data)}</ItemGroup>
              {["rebuild", "export", "projectFiles"].map((k) => button(k))}
              {exportFiles.length > 0 && <Suspense fallback={null}><ExportFiles files={exportFiles} api={api.memoryDetails} t={msg}/></Suspense>}
            </>
          ) : (
            <>
              {target && line(msg("memCurrent"), target.name)}
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (recall && query.trim() && !busy)
                    void run(async (n) => {
                      const r = await call("recall", { query, scope });
                      if (n === seq.current) set(r);
                    });
                }}
              >
                {(active ||
                  recall ||
                  page === "archived" ||
                  page === "superseded") &&
                  !target && (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button type="button" size="sm" variant="outline" />
                        }
                      >
                        {scope === "all"
                          ? msg(recall ? "memGlobal" : "memAll")
                          : scope === "unassigned"
                            ? msg("memUnassigned")
                            : scopes[scope]}
                        <ChevronDown />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        <DropdownMenuRadioGroup
                          value={scope}
                          onValueChange={(v) => {
                            filter(String(v));
                            skip(0);
                          }}
                        >
                          {Object.entries(
                            recall
                              ? scopes
                              : {
                                  all: msg("memAll"),
                                  ...scopes,
                                  unassigned: msg("memUnassigned"),
                                },
                          ).map(([k, v]) => (
                            <DropdownMenuRadioItem value={k} key={k}>
                              {v}
                            </DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                <Input
                  type="search"
                  maxLength={256}
                  aria-label={msg("prefSearch")}
                  placeholder={msg("prefSearch")}
                  value={query}
                  onChange={(e) => {
                    search(e.target.value);
                    skip(0);
                    if (recall) {
                      seq.current++;
                      wait(false);
                      set({});
                    }
                  }}
                />
                {recall && (
                  <Button disabled={busy || !query.trim()}>
                    {msg("search")}
                  </Button>
                )}
              </form>
              {recall ? (
                <>
                  <FieldDescription>{msg("memRecallHint")}</FieldDescription>
                  {data.matches && (
                    <ItemGroup>
                      {line(
                        msg("memRecall"),
                        data.matches.map((x) => x.fact).join("\n") ||
                          msg("memEmpty"),
                      )}
                      {line(
                        msg("memSessionMatches"),
                        data.sessions?.map((x) => x.content).join("\n"),
                      )}
                    </ItemGroup>
                  )}
                </>
              ) : (
                <>
                  {!busy && !error && data.rows && !data.rows.length && empty}
                  <ItemGroup>
                    {data.rows
                      ?.filter((r) => r.id !== target?.id)
                      .map((r) => (
                        <Context.Root key={r.id} disabled={busy}><Context.Trigger render={<Item size="sm" variant="outline" key={r.id}>
                          <ItemContent
                            data-copyable=""
                            className="min-w-0 wrap-anywhere"
                          >
                            <div className="whitespace-pre-wrap">{r.name}</div>
                            <ItemDescription>
                              {[
                                r.proposedAction && verb(r),
                                status(r),
                                r.scope && location(r),
                                r.layer && !active && label(r.layer),
                                date(r.updatedAt),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </ItemDescription>
                          </ItemContent>
                          <ItemActions>
                            {target ? (
                              button("link", r)
                            ) : (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => open(r)}
                                >
                                  {msg("skillView")}
                                </Button>
                                
                              </>
                            )}
                          </ItemActions>
                        </Item>}/>{(active ||
                                  page === "archived" ||
                                  page === "superseded" ||
                                  page === "forgotten") &&
                                  menu(r)}</Context.Root>
                      ))}
                  </ItemGroup>
                  {data.limited && (
                    <FieldDescription>{msg("memLimit")}</FieldDescription>
                  )}
                  {pager}
                </>
              )}
            </>
          )}
        </>
      )}
      {!draft && notice}
      {!draft && error && !recall && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            view(undefined);
            inspect(undefined);
            void load();
          }}
        >
          {msg("refresh")}
        </Button>
      )}
      <Dialog
        open={!!draft}
        onOpenChange={(v) => {
          if (!v && !busy) {
            dialog(undefined);
            fail("");
          }
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogHeading
            title={label(a)}
            description={warning[a] ? msg(warning[a]) : undefined}
          />
          {draft && (
            <form
              noValidate
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              {editing ? (
                <>
                  <Textarea
                    autoFocus
                    id="fact"
                    rows={6}
                    className="field-sizing-fixed"
                    aria-label={msg("factText")}
                    maxLength={Math.max(2000, draft.r?.name.length || 0)}
                    value={value}
                    onChange={(e) => write(e.target.value)}
                  />
                  {a === "create" && (
                    <Choices
                      id="new-scope"
                      label={msg("memScope")}
                      items={scopes}
                      value={area}
                      change={choose}
                    />
                  )}
                  <Collapsible>
                    <CollapsibleTrigger
                      render={
                        <Button type="button" size="sm" variant="ghost" />
                      }
                    >
                      {msg("mcpAdvanced")}
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <FieldGroup className="pt-4">
                        <Field>
                          <FieldLabel htmlFor="memory-tags">
                            {msg("memTags")}
                          </FieldLabel>
                          <Input
                            id="memory-tags"
                            maxLength={512}
                            value={tags}
                            onChange={(e) => tag(e.target.value)}
                          />
                        </Field>
                      </FieldGroup>
                    </CollapsibleContent>
                  </Collapsible>
                </>
              ) : (
                draft.r && (
                  <div className="wrap-anywhere whitespace-pre-wrap">
                    {draft.r.name.slice(0, 300)}
                  </div>
                )
              )}
              {a === "assign" && (
                <>
                  <FieldDescription>{msg("memProjectHint")}</FieldDescription>
                  <Choices
                    id="assign-project"
                    label={msg("memProject")}
                    items={{ "": msg("memPick"), ...projects }}
                    value={area}
                    change={choose}
                  />
                </>
              )}
              {notice}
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
                  variant={
                    a === "hard_delete" || a === "tombstone"
                      ? "destructive"
                      : "default"
                  }
                  disabled={
                    busy ||
                    (a === "assign" && !area) ||
                    (editing && !value.trim())
                  }
                >
                  {msg(editing ? "save" : "confirm")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </FieldGroup>
  );
}
