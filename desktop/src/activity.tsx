import {MoreRows} from "./more-rows";
import { Hint } from "./hint";
import { ButtonGroup } from "@/components/ui/button-group";
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group";
import { ArrowDown, Users } from "lucide-react";
import { workParts } from "./message-buffer";
import { useId, useLayoutEffect } from "react";
import { PlanBody } from "./plan-body";
import { msg, useLocale, type Key } from "./locale";
import { StackTrace, hasFrames } from "./stack-trace";
import { FileTree } from "./file-tree";
import {
  createContext,
  useContext,
  memo,
  useEffect,
  useState,
  useRef,
} from "react";
import {
  Brain,
  Wrench,
  Terminal,
  Globe,
  LoaderCircle,
  CircleAlert,
  CircleCheck,
  Circle,
  ListChecks,
  ListTodo,
  CircleDot,
  ShieldQuestion,
} from "lucide-react";
import {
  Trace,
  TraceLine,
  TraceIcon,
  TraceTitle,
  TraceDescription,
  TraceCollapsible,
  TraceCollapsibleTrigger,
  TraceCollapsibleContent,
} from "@/components/ui/trace";
import { useSourceLines } from "./use-source-lines";
import { CodeBlock, CodeBlockContent, CodeBlockLine } from "@/components/ui/code-block";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Citation } from "./citation";
import { VerticalArea, errorText } from "./shared";

import type { API, Page, Step, MessageData, Gate, Task, Source } from "./api";

const Disclosure = createContext<{
  current: string;
  change: (id: string) => void;
}>({ current: "", change: () => {} });
export function DetailScope({ children }: { children: React.ReactNode }) {
  const [current, change] = useState("");
  return (
    <Disclosure.Provider value={{ current, change }}>
      {children}
    </Disclosure.Provider>
  );
}
function useDetail() {
  const id = useId(),
    { current, change } = useContext(Disclosure);

  return {
    open: current === id,
    onOpenChange: (v: boolean) => change(v ? id : ""),
  };
}

function Detail({
  children,
  live = false,
}: {
  children: React.ReactNode;
  live?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const pinned = useRef<boolean | undefined>(undefined);
  useLayoutEffect(() => {
    const view = root.current?.querySelector<HTMLElement>(
      "[data-slot=scroll-area-viewport]",
    );
    if (!view) return;
    pinned.current ??= live;
    const follow = () => {
      if (pinned.current) view.scrollTop = view.scrollHeight;
    };
    const stop = () => {
      pinned.current = false;
    };
    const events = ["wheel", "touchmove", "pointerdown", "keydown"];
    const node = root.current!;
    events.forEach((k) => node.addEventListener(k, stop, { passive: true }));
    const observer = new ResizeObserver(follow);
    observer.observe(view);
    if (view.firstElementChild) observer.observe(view.firstElementChild);
    follow();
    return () => {
      observer.disconnect();
      events.forEach((k) => node.removeEventListener(k, stop));
    };
  }, [live]);
  return (
    <div ref={root} data-tool-detail="">
      <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-[min(16rem,35dvh)] **:data-[slot=scroll-area-viewport]:overscroll-contain">
        {children}
      </VerticalArea>
    </div>
  );
}
function Reasoning({ text, running }: { text: string; running: boolean }) {
  useLocale();
  const detail = useDetail();
  return (
    <TraceCollapsible {...detail}>
      <TraceCollapsibleTrigger>
        <TraceLine status={running ? "running" : undefined}>
          <TraceIcon>
            <Brain />
          </TraceIcon>
          <TraceTitle>
            {running ? msg("thinking") : msg("reasoning")} ·{" "}
            {text.slice(0, 160).replace(/\s+/g, " ")}
          </TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Detail live={running}>
          <div data-copyable="" className="whitespace-pre-wrap">
            {text}
          </div>
        </Detail>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
function status(t: Task) {
  if (["running", "in_progress"].includes(t.status)) return "running";
  if (t.status === "failed") return "error";
  if (t.status === "pending") return "pending";
}
export const Artifact = createContext<((id: string) => Promise<string>) | null>(
  null,
);
const toolNames = new Map<string, Key>(
  Object.entries({
    "Starting plan": "startPlan",
    "Writing plan": "writePlan",
    "Finalizing plan": "finishPlan",
    "Ran shell command": "runCommand",
    "Ran terminal command": "runTerminalCommand",
    "Read file": "readFile",
    "Wrote file": "writeFile",
    "Edited file": "editFile",
    "Edited files": "editFiles",
    "Listed files": "listFiles",
    "Matched files": "matchFiles",
    "Applied patch": "applyPatch",
    "Searched project": "searchProject",
    "Searched code text": "searchCode",
    "Searched code symbols": "searchSymbols",
    "Searched web": "searchWeb",
    "Context compression": "contextCompression",
    "Searched memory": "searchMemory",
  } as const),
);
function Output({ text, language }: { text: string; language: string }) {
  const lines = useSourceLines(text, language);
  return lines.map((line, i) => <CodeBlockLine key={i}>{line}</CodeBlockLine>);
}

function outputLanguage(text: string, path?: string) {
  if (/\x1b\[[0-9;]*m/.test(text)) return "ansi";
  if (/^(diff --git |@@ -\d|--- .+\r?\n\+\+\+ )/m.test(text)) return "diff";
  if (/^\s*[\[{]/.test(text)) {
    try { JSON.parse(text); return "json"; } catch {}
  }
  if (/^(command|cwd|exitCode|stdout|stderr):/m.test(text)) return "yaml";
  return path?.split(".").pop()?.toLowerCase() ?? "";
}

const Tool = memo(({ step }: { step: Step }) => {
  useLocale();
  const state = status(step);
  const disclosure = useDetail();
  const load = useContext(Artifact);
  const [output, setOutput] = useState<string>();
  function open(value: boolean) {
    disclosure.onOpenChange(value);
    if (value && step.lazy && output === undefined && load) {
      setOutput(msg("reading"));
      load(step.id)
        .then((text) => setOutput(text || msg("noTextOutput")))
        .catch((e) => setOutput(errorText(e)));
    }
  }

  const detail = step.answer
    ? msg("userReply") + " · " + step.answer
    : step.lazy
      ? output
      : step.detail;
  const preview =
    step.preview || step.command || step.paths[0] || step.detail?.slice(0, 160);
  const stack =
    state === "error" && detail && hasFrames(detail) ? detail : undefined;
  const line = (
    <TraceLine status={state}>
      <TraceIcon>{step.command ? <Terminal /> : <Wrench />}</TraceIcon>
      <TraceTitle>
        {step.kind === "clarification" && step.status === "completed"
          ? ""
          : step.status === "diagnostics" ? msg("commandDiagnostics")
          : step.status === "shared" ? msg("commandShared")
          : step.status === "parked"
            ? msg("commandParked")
            : state === "running"
              ? msg("running")
              : state === "error"
                ? msg("failed")
                : step.status === "completed"
                  ? /^(Starting|Writing|Finalizing) plan$/.test(step.title)
                    ? ""
                    : msg("executed")
                  : step.status === "cancelled"
                    ? msg("canceled")
                    : ""}{" "}
        {step.kind === "clarification"
          ? msg("askedQuestion")
          : toolNames.has(step.title)
            ? msg(toolNames.get(step.title)!)
            : step.title}
        {preview && <> · {preview}</>}
      </TraceTitle>
    </TraceLine>
  );
  if (!step.lazy && !step.paths.length && !detail && !step.command && !preview)
    return line;
  return (
    <TraceCollapsible open={disclosure.open} onOpenChange={open}>
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Detail live={state === "running" || step.status === "parked"}>
          {step.paths.length > 1 && <FileTree paths={step.paths} />}
          {stack ? (
            <Trace>
              <StackTrace stack={stack} />
            </Trace>
          ) : (
            <CodeBlock size="sm">
              <CodeBlockContent wrap>
                {step.command && !detail?.startsWith("command: " + step.command) ? (
                  <Output text={step.command} language={step.shell==="powershell"?"powershell":"bash"} />
                ) : !step.command && (step.paths[0] || step.kind === "clarification" || !detail) ? (
                  <CodeBlockLine>{step.paths[0] || preview}</CodeBlockLine>
                ) : null}
                {detail && <Output text={detail} language={outputLanguage(detail, step.paths[0]||step.preview)} />}
              </CodeBlockContent>
            </CodeBlock>
          )}
        </Detail>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
});
export const AgentContext = createContext<{
  api: API;
  parent: string;
  agents?: (Task & { id: string })[];
} | null>(null);
function InlineStep({ step }: { step: Step }) {
  const ctx = useContext(AgentContext);
  if (ctx && step.agentId) {
    const task = ctx.agents?.find((a) => a.id === step.agentId);
    return (
      <AgentTrace
        api={ctx.api}
        parent={ctx.parent}
        t={{
          ...step,
          id: step.agentId,
          title: task?.title || step.title,
          status: task?.status || step.status,
        }}
      />
    );
  }
  return <Tool step={step} />;
}
function StepRun({ steps }: { steps: Step[] }) {
  const first = steps[0];
  const contents = steps.map((t) => <InlineStep key={t.id} step={t} />);
  if (steps.length === 1) return contents;
  const failed = steps.filter((t) => t.status === "failed").length;
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger>
        <TraceLine
          status={
            steps.some((t) => status(t) === "running")
              ? "running"
              : failed
                ? "error"
                : undefined
          }
        >
          <TraceIcon>{first.command ? <Terminal /> : <Wrench />}</TraceIcon>
          <TraceTitle>
            {toolNames.has(first.title)
              ? msg(toolNames.get(first.title)!)
              : first.title}{" "}
            · {steps.length}
            {failed ? " · " + msg("failedCount", { count: failed }) : ""}
          </TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Trace>{contents}</Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
export const Activity = memo(function Activity({
  previous,
  children,
  message,
  streaming,
}: {
  children?: React.ReactNode;
  previous: MessageData[];
  message: MessageData;
  streaming: boolean;
}) {
  useLocale();
  const parts = workParts(previous, message, streaming);
  const count = parts.reduce(
    (n, p) => n + (p.type === "steps" ? p.steps.length : 0),
    0,
  );
  const work = parts.length > 0 && (
    <Trace>
      {parts.map((p) =>
        p.type === "reasoning" ? (
          <Reasoning key={p.id} text={p.text} running={p.running} />
        ) : p.type === "text" ? (
          <PlanBody key={p.id} text={p.message.text} />
        ) : (
          <StepRun key={p.id} steps={p.steps} />
        ),
      )}
    </Trace>
  );
  const trailing =
    streaming && message.text.trim()
      ? workParts(
          [],
          {
            ...message,
            reasoning: "",
            steps: message.steps?.slice(message.leadingSteps ?? 0),
          },
          false,
        )
      : [];
  return (
    <>
      {work && !streaming ? (
        <TraceCollapsible>
          <TraceCollapsibleTrigger>
            <TraceLine>
              <TraceTitle>
                {msg("workHistory")}
                {count ? " · " + msg("actionCount", { count }) : ""}
              </TraceTitle>
            </TraceLine>
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>{work}</TraceCollapsibleContent>
        </TraceCollapsible>
      ) : (
        work
      )}
      {children}
      {!!trailing.length && (
        <Trace>
          {trailing.map(
            (p) => p.type === "steps" && <StepRun key={p.id} steps={p.steps} />,
          )}
        </Trace>
      )}
    </>
  );
});
export const References = memo(({ sources }: { sources?: Source[] }) =>
  !sources?.length ? null : (
    <Trace>
      <TraceCollapsible>
        <TraceCollapsibleTrigger>
          <TraceLine>
            <TraceIcon>
              <Globe />
            </TraceIcon>
            <TraceTitle>
              {msg("used")} {sources.length} {msg("sources")}
            </TraceTitle>
          </TraceLine>
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent>
          <Trace>
            {sources.map((source) => (
              <TraceLine key={source.url}>
                <TraceTitle>{source.title}</TraceTitle>
                <Citation source={source} />
              </TraceLine>
            ))}
          </Trace>
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </Trace>
  ),
);
function Question({
  gate,
  count,
  answer,
}: {
  gate: Gate;
  count: number;
  answer: (choice: string | number | boolean) => Promise<void>;
}) {
  const [draft, write] = useState("");
  const [saving, set] = useState(false);
  const busy = saving || gate.busy;
  function send(choice: string | number | boolean) {
    set(true);
    void answer(choice).finally(() => set(false));
  }
  const plan = gate.kind === "plan_review";
  return (
    <InputGroup aria-label={gate.title || msg("waitingForApproval")}>
      <InputGroupAddon align="block-start">
        {plan ? <ListChecks /> : <ShieldQuestion />}
        <span className="line-clamp-2 min-w-0 wrap-anywhere">
          {gate.title ||
            msg(plan ? "planAwaitingApproval" : "waitingForApproval")}
        </span>
        {count > 1 && <Badge variant="secondary">1 / {count}</Badge>}
      </InputGroupAddon>
      <div className="min-w-0 w-full">
        {gate.body && (
          <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-[min(16rem,30dvh)]">
            {plan ? (
              <PlanBody heading={gate.title} text={gate.body} />
            ) : (
              <div data-copyable="" className="whitespace-pre-wrap text-sm">
                {gate.body}
              </div>
            )}
          </VerticalArea>
        )}
        {gate.kind === "clarification" && gate.custom && (
          <Textarea
            aria-label={msg("customAnswer")}
            value={draft}
            onChange={(e) => write(e.target.value)}
            maxLength={16000}
          />
        )}
      </div>
      <InputGroupAddon align="block-end" className="flex-wrap justify-end">
        {plan ? (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => send("set_aside")}
            >
              {msg("defer")}
            </Button>
            <Button
              size="sm"
              disabled={busy || !gate.body}
              onClick={() => send("approve")}
            >
              {msg("approvePlan")}
            </Button>
          </>
        ) : gate.kind === "permission" ? (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => send(false)}
            >
              {msg("deny")}
            </Button>
            <Button
              size="sm"
              disabled={busy || !(gate.title || gate.body)}
              onClick={() => send(true)}
            >
              {msg("allowOnce")}
            </Button>
          </>
        ) : (
          <>
            {!!gate.options.length && (
              <VerticalArea className="w-full **:data-[slot=scroll-area-viewport]:max-h-[20dvh]">
                <div className="flex flex-wrap gap-1 justify-end">
                  {gate.options.map((o, i) => (
                    <Button
                      className="max-w-full h-auto whitespace-normal wrap-anywhere"
                      key={i}
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => send(i)}
                    >
                      {o.label}
                    </Button>
                  ))}
                </div>
              </VerticalArea>
            )}
            {gate.custom && (
              <Button
                size="sm"
                disabled={busy || !draft.trim()}
                onClick={() => send(draft)}
              >
                {msg("submit")}
              </Button>
            )}
          </>
        )}
      </InputGroupAddon>
    </InputGroup>
  );
}
import { Badge } from "@/components/ui/badge";
import { Button as MoreButton } from "@/components/ui/button";
function AgentTrace({
  api,
  parent,
  t,
}: {
  api: API;
  parent: string;
  t: Task & { id: string };
}) {
  type PageResult = Awaited<ReturnType<API["agentDetail"]>>;
  const { open, onOpenChange: toggle } = useDetail();
  const [pages, set] = useState<PageResult[]>([]),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    if (!open) return;
    let alive = true,
      timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const data = await api.agentDetail(parent, t.id);
        if (!alive) return;
        set((old) => [data, ...old.slice(1)]);
        fail("");
        if (t.status === "running") timer = setTimeout(refresh, 2500);
      } catch (e) {
        if (alive) fail(errorText(e));
      }
    }
    void refresh();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [open, parent, t.id, t.status, api]);
  const earlier = pages.at(-1)?.before;
  return (
    <TraceCollapsible open={open} onOpenChange={toggle}>
      <TraceCollapsibleTrigger>
        <TraceLine status={status(t)}>
          <TraceIcon>
            {t.status === "completed" ? (
              <CircleCheck />
            ) : status(t) === "running" ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <CircleAlert />
            )}
          </TraceIcon>
          <TraceTitle>{t.title || msg("batchAgent")}</TraceTitle>
          {pages[0]?.model && (
            <TraceDescription>
              <Badge variant="secondary">{pages[0].model}</Badge>
            </TraceDescription>
          )}
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        <Detail live={t.status === "running"}>
          <DetailScope>
            {error && <TraceDescription>{error}</TraceDescription>}
            {!pages.length && !error && (
              <LoaderCircle className="animate-spin" />
            )}
            {earlier && (
              <MoreRows cursor={earlier} busy={busy} load={() => {
                  wait(true);
                  void api
                    .agentDetail(parent, t.id, earlier)
                    .then((data) => set((old) => [...old, data]))
                    .catch((e) => fail(errorText(e)))
                    .finally(() => wait(false));
                }} />
            )}
            {pages
              .slice()
              .reverse()
              .map((p, i) => (
                <Trace key={i}>
                  {p.messages.map((m) => (
                    <Trace key={m.id}>
                      {m.reasoning && (
                        <Reasoning text={m.reasoning} running={false} />
                      )}
                      {m.steps?.slice(0, m.leadingSteps ?? 0).map((step) => (
                        <Tool key={step.id} step={step} />
                      ))}
                      {m.text && (
                        <TraceDescription data-copyable="">
                          {m.text}
                        </TraceDescription>
                      )}
                      {m.steps?.slice(m.leadingSteps ?? 0).map((step) => (
                        <Tool key={step.id} step={step} />
                      ))}
                    </Trace>
                  ))}
                </Trace>
              ))}
          </DetailScope>
        </Detail>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
import { createPortal } from "react-dom";
export const Pending = memo(
  ({
    target,
    following,
    resume,
    api,
    page,
    fail,
  }: {
    target: HTMLDivElement | null;
    following: boolean;
    resume: () => void;
    api: API;
    page: Page;
    fail: (message: string) => void;
  }) => {
    useLocale();
    const [terminals, updateTerminals] = useState(page.terminals ?? []);
    useEffect(() => updateTerminals(page.terminals ?? []), [page.terminals]);
    const [progress, set] = useState(page.progress);
    const [gates, show] = useState<Gate[]>([]);
    const refresh = useRef(() => {});
    useEffect(() => set(page.progress), [page.progress]);
    useEffect(() => {
      let active = true,
        version = 0;
      function load() {
        const current = ++version;
        api
          .gates(page.id)
          .then((rows) => {
            if (active && version === current) show(rows);
          })
          .catch((e) => {
            if (active && version === current) fail(errorText(e));
          });
      }
      refresh.current = load;
      const off = api.subscribe((e) => {
        if (e.sessionId !== page.id) return;
        if (e.terminals) updateTerminals(e.terminals);
        if (e.gatesChanged || e.running === false) load();
        const change = e.progress;
        if (change)
          set((old) => ({
            ...old,
            ...change,
          }));
      });
      load();
      return () => {
        active = false;
        off();
        refresh.current = () => {};
      };
    }, [api, page.id, fail]);
    const { plan, todos } = progress ?? {};
    const agents = useContext(AgentContext)?.agents;
    const [panel, select] = useState("");
    useEffect(() => {
      if (gates.length) select("");
    }, [gates.length]);
    useEffect(() => {
      if (!terminals.length && panel === "terminals") select("");
    }, [terminals.length, panel]);
    const controls = [
      {
        key: "terminals",
        label: msg("terminalSessions"),
        icon: Terminal,
        value: terminals.length ? String(terminals.length) : "",
      },
      {
        key: "tasks",
        label: msg("turnTasks"),
        icon: ListTodo,
        value: todos?.length
          ? todos.filter((t) => t.status === "completed").length +
            "/" +
            todos.length
          : "",
      },
      {
        key: "plan",
        label: msg("planLabel"),
        icon: ListChecks,
        value:
          plan && !gates.some((g) => g.kind === "plan_review")
            ? msg("planLabel")
            : "",
      },
      {
        key: "agents",
        label: msg("turnAgents"),
        icon: Users,
        value: agents?.length ? String(agents.length) : "",
      },
    ].filter((c) => c.value);
    const active = controls.find((c) => c.key === panel);
    const region = useId();
    return (
      <>
        {active && (
          <div
            id={region}
            role="region"
            aria-label={active.label}
            className="mx-auto min-h-0 w-full max-w-3xl px-4 pb-10 md:px-8"
          >
            <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-[min(18rem,30dvh)]">
              {panel === "plan" && plan && (
                <PlanBody text={plan.body || plan.title} />
              )}
              {panel === "terminals" && (
                <Trace>
                  {terminals.map(t => <Tool key={t.id} step={t} />)}
                </Trace>
              )}
              {panel === "tasks" && (
                <Trace>
                  {todos?.map((t, i) => (
                    <TraceLine key={i} status={status(t)}>
                      <TraceIcon>
                        {t.status === "completed" ? (
                          <CircleCheck />
                        ) : status(t) === "running" ? (
                          <CircleDot />
                        ) : (
                          <Circle />
                        )}
                      </TraceIcon>
                      <span className="wrap-anywhere">{t.title}</span>
                    </TraceLine>
                  ))}
                </Trace>
              )}
              {panel === "agents" && (
                <Trace>
                  {agents?.map((t) => (
                    <AgentTrace key={t.id} api={api} parent={page.id} t={t} />
                  ))}
                </Trace>
              )}
            </VerticalArea>
          </div>
        )}
        {(!!controls.length || !following) && (
          <ButtonGroup
            aria-label={msg("taskProgress")}
            className="absolute bottom-2 left-1/2 z-10 -translate-x-1/2 rounded-2xl bg-popover shadow-sm"
          >
            {controls.map(({ key, label, value, icon: Icon }) => (
              <Hint key={key} label={label}>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={label}
                  aria-controls={panel === key ? region : undefined}
                  aria-expanded={panel === key}
                  onClick={() => select(panel === key ? "" : key)}
                >
                  <Icon data-icon="inline-start" />
                  {value}
                </Button>
              </Hint>
            ))}
            {!following && <Hint label={msg("followLatest")}>
              <Button
                aria-label={msg("scrollToBottom")}
                aria-pressed={following}
                variant="outline"
                size="icon-sm"
                onClick={resume}
              >
                <ArrowDown />
              </Button>
            </Hint>}
          </ButtonGroup>
        )}
        {target &&
          createPortal(
            gates.slice(0, 1).map((g) => (
              <Question
                key={g.token}
                gate={g}
                count={gates.length}
                answer={async (choice) => {
                  try {
                    await api.respond(page.id, g.token, choice);
                  } catch (e) {
                    fail(errorText(e));
                  } finally {
                    refresh.current();
                  }
                }}
              />
            )),
            target,
          )}
      </>
    );
  },
);
