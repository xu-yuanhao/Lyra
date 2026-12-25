import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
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
import { CodeBlock, CodeBlockContent } from "@/components/ui/code-block";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Citation } from "./citation";
import { VerticalArea, errorText } from "./shared";

import type { API, Page, Step, MessageData, Gate, Task, Source } from "./api";

function Reasoning({ text, running }: { text: string; running: boolean }) {
  useLocale();
  const [open, setOpen] = useState<boolean>();
  return (
    <TraceCollapsible open={open ?? running} onOpenChange={setOpen}>
      <TraceCollapsibleTrigger>
        <TraceLine status={running ? "running" : undefined}>
          <TraceIcon>
            <Brain />
          </TraceIcon>
          <TraceTitle>
            {running ? msg("thinking") : msg("reasoning")}
          </TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="whitespace-pre-wrap">
        {text}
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
    "Searched memory": "searchMemory",
  } as const),
);
const Tool = memo(({ step }: { step: Step }) => {
  useLocale();
  const state = status(step);
  const load = useContext(Artifact);
  const [output, setOutput] = useState<string>();
  function open(value: boolean) {
    if (value && step.lazy && output === undefined && load) {
      setOutput(msg("reading"));
      load(step.id)
        .then((text) => setOutput(text || msg("noTextOutput")))
        .catch((e) => setOutput(errorText(e)));
    }
  }

  const detail = step.lazy ? output : step.detail;
  const stack =
    state === "error" && detail && hasFrames(detail) ? detail : undefined;
  if (stack && !step.lazy && !step.paths.length)
    return <StackTrace stack={stack} />;
  const line = (
    <TraceLine status={state}>
      <TraceIcon>{step.command ? <Terminal /> : <Wrench />}</TraceIcon>
      <TraceTitle>
        {state === "running"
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
        {toolNames.has(step.title)
          ? msg(toolNames.get(step.title)!)
          : step.title}
      </TraceTitle>
    </TraceLine>
  );
  if (!step.lazy && !step.paths.length && !step.detail && !step.command)
    return line;
  return (
    <TraceCollapsible onOpenChange={open}>
      <TraceCollapsibleTrigger>{line}</TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        {step.paths.length > 1 && <FileTree paths={step.paths} />}
        {stack ? (
          <Trace>
            <StackTrace stack={stack} />
          </Trace>
        ) : (
          (step.lazy ||
            step.command ||
            step.detail ||
            step.paths.length === 1) && (
            <CodeBlock size="sm">
              <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-64">
                <CodeBlockContent wrap>
                  {[
                    step.command,
                    step.paths.length === 1 ? step.paths[0] : "",
                    step.lazy ? output : step.detail,
                  ]
                    .filter(Boolean)
                    .join("\n")}
                </CodeBlockContent>
              </VerticalArea>
            </CodeBlock>
          )
        )}
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
});
export const AgentContext=createContext<{api:API;parent:string;agents?:(Task & {id:string})[]}|null>(null)
function InlineStep({step}:{step:Step}){
 const ctx=useContext(AgentContext)
 if(ctx && step.agentId){
   const task=ctx.agents?.find(a=>a.id===step.agentId)
   return <AgentTrace api={ctx.api} parent={ctx.parent} t={{...step,id:step.agentId,title:task?.title||step.title,status:task?.status||step.status}}/>
 }
 return <Tool step={step}/>
}
const ActivityParts = memo(
  ({ message, streaming }: { message: MessageData; streaming: boolean }) => {
    useLocale();
    const { steps, reasoning } = message;
    if (!steps?.length && !reasoning) return null;
    return (
      <>
        {reasoning && (
          <Reasoning
            text={reasoning}
            running={streaming && !message.text && !steps?.length}
          />
        )}
        {steps?.map((t) => (
          <InlineStep key={t.id} step={t} />
        ))}
      </>
    );
  },
  (a, b) =>
    a.streaming === b.streaming &&
    a.message.reasoning === b.message.reasoning &&
    a.message.steps === b.message.steps &&
    !!a.message.text === !!b.message.text,
);
export const Activity = memo(
  function Activity({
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
    return <>
      {(previous.length>0||message.reasoning||!!message.leadingSteps)&&<Trace>
      {previous.map(m=><ActivityParts key={m.id} message={m} streaming={false}/>)}
      {message.reasoning&&<Reasoning text={message.reasoning} running={streaming&&!message.text&&!message.steps?.length}/>}
      {message.steps?.slice(0,message.leadingSteps??0).map(t=><InlineStep key={t.id} step={t}/>)}
      </Trace>}
      {children}
      {message.steps&&message.steps.length>(message.leadingSteps??0)&&<Trace>{message.steps.slice(message.leadingSteps??0).map(t=><InlineStep key={t.id} step={t}/>)}</Trace>}
    </>
  }
);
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
  gate,count,
  answer,
}: {
  gate: Gate;count:number;
  answer: (choice: string | number | boolean) => Promise<void>;
}) {
  const [draft, write] = useState("");
  const [saving, set] = useState(false);
  const busy = saving || gate.busy;
  function send(choice: string | number | boolean) {
    set(true);
    void answer(choice).finally(() => set(false));
  }
  if (gate.kind === "plan_review")
    return (
      <Card size="sm">
        <CardHeader>
          <CardTitle>{gate.title || msg("taskProgress")}</CardTitle>
        </CardHeader>
        <CardContent>
          <PlanBody heading={gate.title} text={gate.body || ""} />
        </CardContent>
        <CardFooter className="justify-end gap-2">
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
        </CardFooter>
      </Card>
    );
  return (
    <Item variant="outline" size="sm">
      <ItemMedia variant="icon">
        <ShieldQuestion />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{gate.title || msg("waitingForApproval")}{count>1&&<Badge variant="secondary">1 / {count}</Badge>}</ItemTitle>
        {gate.body && (
          <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-20">
            <ItemDescription className="line-clamp-none whitespace-pre-wrap">
              {gate.body}
            </ItemDescription>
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
      </ItemContent>
      <ItemActions className="flex-wrap">
        {gate.kind === "permission" ? (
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
            {gate.options.map((o, i) => (
              <Button
                key={i}
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => send(i)}
              >
                {o.label}
              </Button>
            ))}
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
      </ItemActions>
    </Item>
  );
}
import {Badge} from "@/components/ui/badge"
import {Button as MoreButton} from "@/components/ui/button"
function AgentTrace({api,parent,t}:{api:API;parent:string;t:Task&{id:string}}){
type PageResult=Awaited<ReturnType<API["agentDetail"]>>
const [open,toggle]=useState(false),[pages,set]=useState<PageResult[]>([]),[error,fail]=useState(""),[busy,wait]=useState(false)
useEffect(()=>{
 if(!open)return
 let alive=true,timer:ReturnType<typeof setTimeout>
 async function refresh(){
 try{const data=await api.agentDetail(parent,t.id);if(!alive)return
 set(old=>[data,...old.slice(1)]);fail("")
 if(t.status==="running")timer=setTimeout(refresh,2500)
 }catch(e){if(alive)fail(errorText(e))}
 }
 void refresh()
 return()=>{alive=false;clearTimeout(timer)}
},[open,parent,t.id,t.status,api])
const earlier=pages.at(-1)?.before
return <TraceCollapsible open={open} onOpenChange={toggle}><TraceCollapsibleTrigger><TraceLine status={status(t)}>
                <TraceIcon>
                  {t.status === "completed" ? (
                    <CircleCheck />
                  ) : status(t) === "running" ? (
                    <LoaderCircle className="animate-spin" />
                  ) : (
                    <CircleAlert />
                  )}
                </TraceIcon>
                <TraceTitle>{t.title||msg("batchAgent")}</TraceTitle>
              {pages[0]?.model&&<TraceDescription><Badge variant="secondary">{pages[0].model}</Badge></TraceDescription>}</TraceLine></TraceCollapsibleTrigger>
<TraceCollapsibleContent>
{error&&<TraceDescription>{error}</TraceDescription>}
{!pages.length&&!error&&<LoaderCircle className="animate-spin"/>}
{earlier&&<MoreButton size="sm" variant="ghost" disabled={busy} onClick={()=>{wait(true);void api.agentDetail(parent,t.id,earlier).then(data=>set(old=>[...old,data])).catch(e=>fail(errorText(e))).finally(()=>wait(false))}}>{msg("batchMore")}</MoreButton>}
{pages.slice().reverse().map((p,i)=><Trace key={i}>
{p.messages.map(m=><Trace key={m.id}>{m.text&&<TraceDescription data-copyable="">{m.text}</TraceDescription>}{m.steps?.map(step=><Tool key={step.id} step={step}/>)}</Trace>)}
</Trace>)}
</TraceCollapsibleContent></TraceCollapsible>
}
import {createPortal} from "react-dom";
export const Pending = memo(
  ({target,
    api,
    page,
    fail,
  }: {
    target:HTMLDivElement|null;
    api: API;
    page: Page;
    fail: (message: string) => void;
  }) => {
    useLocale();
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
    const reviewing = gates.some((g) => g.kind === "plan_review");
    return (
      <>
        {((!reviewing && (plan || !!todos?.length))) && (
          <Trace>
            {!reviewing &&
              !plan &&
              [false, true].map((done) => {
                const items = todos?.filter(
                  (t) => (t.status === "completed") === done,
                );
                if (!items?.length) return null;
                return (
                  <TraceCollapsible key={String(done)} defaultOpen>
                    <TraceCollapsibleTrigger>
                      <TraceLine>
                        <TraceIcon>
                          {done ? <ListChecks /> : <ListTodo />}
                        </TraceIcon>
                        <TraceTitle>
                          {done ? msg("completed") : msg("incomplete")}{" "}
                          {items.length}
                        </TraceTitle>
                      </TraceLine>
                    </TraceCollapsibleTrigger>
                    <TraceCollapsibleContent>
                      <Trace>
                        {items.map((t, i) => (
                          <TraceLine key={i} status={status(t)}>
                            <TraceIcon>
                              {done ? (
                                <CircleCheck />
                              ) : status(t) === "running" ? (
                                <CircleDot />
                              ) : (
                                <Circle />
                              )}
                            </TraceIcon>
                            <TraceTitle>{t.title}</TraceTitle>
                          </TraceLine>
                        ))}
                      </Trace>
                    </TraceCollapsibleContent>
                  </TraceCollapsible>
                );
              })}
            {!reviewing && plan && (
              <TraceCollapsible defaultOpen>
                <TraceCollapsibleTrigger>
                  <TraceLine>
                    <TraceIcon>
                      <ListChecks />
                    </TraceIcon>
                    <TraceTitle>
                      {plan?.title || msg("taskProgress")}
                    </TraceTitle>
                    {!!todos?.length && (
                      <TraceDescription>
                        {todos.filter((t) => t.status === "completed").length} /{" "}
                        {todos.length}
                      </TraceDescription>
                    )}
                  </TraceLine>
                </TraceCollapsibleTrigger>
                <TraceCollapsibleContent>
                  {plan?.body && (
                    <PlanBody heading={plan.title} text={plan.body} />
                  )}{" "}
                  {!!todos?.length && (
                    <Trace>
                      {todos.map((t, i) => (
                        <TraceLine key={i} status={status(t)}>
                          <TraceIcon>
                            {t.status === "completed" ? (
                              <CircleCheck />
                            ) : (
                              <Circle />
                            )}
                          </TraceIcon>
                          <TraceTitle>{t.title}</TraceTitle>
                        </TraceLine>
                      ))}
                    </Trace>
                  )}
                </TraceCollapsibleContent>
              </TraceCollapsible>
            )}
          </Trace>
        )}
        {target&&createPortal(gates.slice(0,1).map((g) => (
          <Question
            key={g.token}
            gate={g} count={gates.length}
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
        )),target)}
      </>
    );
  },
);
