export type Project = { directory?: string; id: string; name: string };
export type Capability = {
  id: string;
  name: string;
  description?: string;
  globalEnabled: boolean;
  enabled: boolean;
  override: boolean | null;
};
export type ProjectSetup = { skills: Capability[]; mcp: Capability[] };
export type Collection = "all" | "active" | "saved" | "archived";
export type Row = {
  running?:boolean;
  canBind?:boolean;
  archived: boolean;
  saved: boolean;
  directory?: string;
  id: string;
  title: string;
};
export type FileRef = { id: string; name: string; kind?: "page-cite"|"cite"|"file" };
export type Source = { url: string; title: string; description: string };
export type Task = { title: string; status: string };
export type Step = Task & {
  shell?:string;
  preview?: string;
  kind?: string;
  answer?: string;
  agentId?: string;
  id: string;
  lazy?: boolean;
  paths: string[];
  command: string;
  detail: string;
};
export type Progress = {
  plan?: { title: string; body: string } | null;
  todos?: Task[];
  agents?: (Task & { id: string })[];
};
export type Gate = {
  id: string;
  token: string;
  kind: string;
  title: string;
  body: string;
  options: { label: string }[];
  custom: boolean;
  busy: boolean;
};
export type MessageData = {
  turnId?: string;
  checkpoint?: boolean;
  reasoning?: string;
  leadingSteps?:number;
  steps?: Step[];
  sources?: Source[];
  id: string;
  role: "user" | "assistant";
  text: string;
  files?: FileRef[];
};
export type Page = {
  temporaryParent?: string;
  tokens?: number;
  terminals?: Step[];
  progress?: Progress;
  id: string;
  messages: MessageData[];
  before?: string;
  project: string;
  running: boolean;
  status: string;
  turnId?: string;
};
export type Inbox = {
  revision: number;
  unread: number;
  rows: {
    outcome?:string;
    proactiveId?: string;
    openReady?: boolean;
    id: string;
    sessionId: string;
    title: string;
    label: string;
    time: number;
    read: boolean;
    gate?: string;
  }[];
};
export type Update = {
  reference?: FileRef;
  rowState?: string;
  inbox?: Inbox;
  openSession?: string;
  step?: Step;
  reasoningDelta?: string;
  terminals?: Step[];
  progress?: Progress;
  projectsChanged?:boolean; gatesChanged?: boolean;
  sources?: Source[];
  sessionId?: string;
  message?: MessageData;
  messageId?: string;
  delta?: string;
  model?: string | null;
  running?: boolean;
  turnId?: string;
  status?: string;
};
export type Models = {
  limit?: number;
  effort?: { current: string; options: string[] };
  current: string;
  options: { provider: string; id: string; label: string; model: string }[];
};
export type RecoveryPreview = {
  warnings: string[];
  token: string;
  count: number;
  files: {
    path: string;
    action:
      | "writePreviousContent"
      | "removeCreatedFile"
      | "recreateFile"
      | "unavailable";
  }[];
  allowFiles: boolean;
};
export type API = {
  seenCompletions():string[];
  saveSeenCompletions(ids:string[]):void;
  readDraft(key: string): string;
  saveDraft(key: string, value: string): void;
 adminSession(action:"status"|"enable"|"clear",password?:string,confirmed?:boolean):Promise<{active:boolean;native:boolean}>;
 policy(mode?:"approval"|"full_auto"|"autonomous",confirmed?:boolean):Promise<"approval"|"full_auto"|"autonomous"|"custom">;
  deleteSession: import("./dot-session-delete").DotSessionDeleteApi;
  temporary(parent: string): Promise<string>;
  projectSetup(
    id: string,
    kind?: "skill" | "mcp",
    item?: string,
    value?: boolean | null,
  ): Promise<ProjectSetup>;
  dotProactive: import("./dot-proactive").DotProactiveAPI;
  dotPlans: import("./dot-plans").DotPlanAPI;
  releasePlan(id: string): Promise<void>;
  projectPlans(id: string): Promise<{ planId: string; title: string }[]>;
  projectTasks(id: string, plan: string): Promise<Task[]>;
  projectShells(): Promise<{ id: string; label: string }[]>;
  notifications(): Promise<Inbox>;
  updateNotification(
    action: "read" | "read-all" | "clear-read",
    id?: string,
  ): Promise<void>;
  preview(sessionId: string, messageId: string): Promise<RecoveryPreview>;
  restore(
    sessionId: string,
    token: string,
    scope: "conversation" | "workspace",
  ): Promise<void>;
  artifact(session: string, id: string): Promise<string>;
  agentDetail(parent:string,id:string,before?:string):Promise<{model:string;before:string|null;messages:MessageData[]}>
  gates(id: string): Promise<Gate[]>;
  respond(
    id: string,
    token: string,
    choice: boolean | number | string,
  ): Promise<void>;
  openLink(url: string,target?:string): Promise<void>;
  browsers():Promise<string[]>;
  openFileTarget(path:string,target:string,project:string,session:string,hints?:string[]):Promise<void>;
  terminal(project?: string): Promise<void>;
  manager(): Promise<void>;
  projectTool(
    kind: "terminal" | "files",
    project: string,
    shell?: string,
  ): Promise<void>;
  files(project?: string, session?: string): Promise<void>;
  browser(): Promise<void>;
  settings(): Promise<void>;
  pasteImage(bytes: Uint8Array): Promise<FileRef[]>;
  dropReference(token:string):Promise<void>;
  dropFiles(files:File[]):Promise<FileRef[]|null>;
  quoteMessage(id:string,role:string,text:string,selection:boolean):Promise<void>;
  pickFiles(): Promise<FileRef[]>;
  releaseFiles(ids: string[]): Promise<void>;
  effort(value: string): Promise<Models>;
  model(): Promise<Models>;
  switchModel(id: string): Promise<Models>;
  projects(): Promise<Project[]>;
  choose(): Promise<Project | null>;
  updateChat(
    id: string,
    action: "rename" | "save" | "unsave" | "archive" | "restore" | "bind",
    title?: string,
  ): Promise<void>;
  history(
    query?: string,
    offset?: number,
    collection?: Collection,
  ): Promise<{ rows: Row[]; next: number | null }>;
  open(id: string | null): Promise<Page | null>;
  page(id: string, before?: string): Promise<Page>;
  send(
    id: string | null,
    project: string | undefined,
    text: string,
    ids: string[],
  ): Promise<{ id: string }>;
  previewEdit(
    sessionId: string,
    messageId: string,
  ): Promise<{ token: string; count: number }>;
  edit(
    sessionId: string,
    token: string,
    text: string,
    ids: string[],
    recovery?: { token: string; scope: "conversation" | "workspace" },
  ): Promise<{ id: string }>;
  previewRetry(id: string, lastId: string): Promise<RecoveryPreview>;
  retry(
    id: string,
    recovery: { token: string; scope: "conversation" | "workspace" },
  ): Promise<{ id: string }>;
  cancel(id: string, turn?: string): Promise<Page>;
  subscribe(fn: (e: Update) => void): () => void;
};
