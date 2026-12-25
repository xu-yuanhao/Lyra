import { lazy, Suspense, useEffect, useState, useRef } from "react";
const DotPlans = lazy(() => import("./dot-plans").then(m => ({default:m.DotPlans})));
import {
  Circle,
  CircleCheck,
  CircleDot,
  CircleX,
  RefreshCw,
} from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  Field,
  FieldLabel,
  FieldGroup,
  FieldContent,
  FieldDescription,
  FieldSet,
  FieldLegend,
} from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
  SelectItem,
  SelectGroup,
} from "@/components/ui/select";
import { Trace, TraceLine, TraceIcon, TraceTitle } from "@/components/ui/trace";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { DialogHeading } from "./dialog-heading";
import { VerticalArea, errorText, Notice } from "./shared";
import { useLocale, msg } from "./locale";
import type { API, Project, ProjectSetup, Task } from "./api";

export type Panel = {
  project: Project;
  mode: "projectConfig" | "projectTasks";
};
export default function ProjectDialog({
  api,
  panel,
  close,
}: {
  api: API;
  panel: Panel;
  close: () => void;
}) {
  useLocale();
  const {
    project: { id, name },
    mode,
  } = panel;
  const [setup, setSetup] = useState<ProjectSetup>(),
    [plans, setPlans] = useState<Awaited<ReturnType<API["projectPlans"]>>>([]),
    [plan, setPlan] = useState(""),
    [tasks, setTasks] = useState<Task[]>([]),
    [busy, setBusy] = useState(true),
    [error, fail] = useState("");
  const version = useRef(0);
  async function load(selected?: string) {
    const n = ++version.current;
    setBusy(true);
    fail("");
    try {
      if (mode === "projectConfig") {
        const data = await api.projectSetup(id);
        if (version.current === n) setSetup(data);
      } else {
        const list = selected ? plans : await api.projectPlans(id);
        if (version.current !== n) return;
        const target =
          selected ??
          list.find((p) => p.planId === plan)?.planId ??
          list[0]?.planId ??
          "";
        setPlans(list);
        setPlan(target);
        setTasks([]);
        const items = target ? await api.projectTasks(id, target) : [];
        if (version.current === n) setTasks(items);
      }
    } catch (e) {
      if (version.current === n) fail(errorText(e));
    } finally {
      if (version.current === n) setBusy(false);
    }
  }
  useEffect(() => {
    void load();
    return () => {
      version.current++;
      if (mode === "projectTasks") void api.releasePlan(id).catch(() => {});
    };
  }, [id, mode]);
  const names = Object.fromEntries(
    plans.map((p) => [p.planId, p.title || p.planId]),
  );
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeading title={msg(mode)} description={name} />
        <VerticalArea className="min-w-0 **:data-[slot=scroll-area-viewport]:max-h-[60vh]">
          <FieldGroup>
            <Notice text={error} />
            {busy && <Spinner aria-label={msg("reading")} />}
            {setup &&
              (["skills", "mcp"] as const).map((group) => (
                <FieldSet key={group}>
                  <FieldLegend>
                    {msg(group === "skills" ? "skills" : "mcpServers")}
                  </FieldLegend>
                  {!setup[group].length && (
                    <FieldDescription>{msg("noCapabilities")}</FieldDescription>
                  )}
                  {setup[group].map((item, i) => {
                    const key = group + i;
                    const choices = {
                      inherit: msg(
                        item.globalEnabled ? "inheritOn" : "inheritOff",
                      ),
                      on: msg("enabled"),
                      off: msg("disabled"),
                    };
                    return (
                      <Field key={item.id} orientation="responsive">
                        <FieldContent>
                          <FieldLabel htmlFor={key}>
                            {item.name || item.id}
                          </FieldLabel>
                          {item.description && (
                            <FieldDescription>
                              {item.description}
                            </FieldDescription>
                          )}
                        </FieldContent>
                        <Select
                          items={choices}
                          disabled={busy}
                          value={
                            item.override == null
                              ? "inherit"
                              : item.override
                                ? "on"
                                : "off"
                          }
                          onValueChange={async (v) => {
                            if (!v) return;
                            fail("");
                            setBusy(true);
                            try {
                              setSetup(
                                await api.projectSetup(
                                  id,
                                  group === "skills" ? "skill" : "mcp",
                                  item.id,
                                  v === "inherit" ? null : v === "on",
                                ),
                              );
                            } catch (e) {
                              fail(errorText(e));
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          <SelectTrigger id={key}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {Object.entries(choices).map(([value, text]) => (
                                <SelectItem key={value} value={value}>
                                  {text}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                    );
                  })}
                </FieldSet>
              ))}
            {mode === "projectTasks" && (
              <>
                {!!plans.length && (
                  <Field>
                    <FieldLabel htmlFor="project-plan">
                      {msg("planLabel")}
                    </FieldLabel>
                    <Select
                      items={names}
                      value={plan}
                      disabled={busy}
                      onValueChange={(v) => {
                        if (v) void load(v);
                      }}
                    >
                      <SelectTrigger id="project-plan">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {plans.map((p) => (
                            <SelectItem value={p.planId} key={p.planId}>
                              {names[p.planId]}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
                {plan && !busy && !error && <Suspense fallback={null}><DotPlans api={api.dotPlans} projectId={id} planId={plan} t={msg} onDeleted={() => void load()} onReviewOpened={close}/></Suspense>}
                {!busy && !error && !tasks.length && (
                  <FieldDescription>
                    {msg(plans.length ? "noTodos" : "noPlans")}
                  </FieldDescription>
                )}
                {!!tasks.length && (
                  <Trace>
                    {tasks.map((task, i) => {
                      const done = task.status === "completed",
                        running = ["running", "in_progress"].includes(
                          task.status,
                        ),
                        failed = task.status === "failed",
                        cancelled = ["cancelled", "canceled"].includes(
                          task.status,
                        );
                      return (
                        <TraceLine
                          key={i}
                          status={
                            done
                              ? undefined
                              : running
                                ? "running"
                                : failed
                                  ? "error"
                                  : "pending"
                          }
                        >
                          <TraceIcon>
                            {done ? (
                              <CircleCheck />
                            ) : running ? (
                              <CircleDot />
                            ) : failed || cancelled ? (
                              <CircleX />
                            ) : (
                              <Circle />
                            )}
                          </TraceIcon>
                          <TraceTitle>
                            <span className="sr-only">
                              {msg(
                                done
                                  ? "taskDone"
                                  : running
                                    ? "taskRunning"
                                    : failed
                                      ? "taskFailed"
                                      : cancelled
                                        ? "taskCancelled"
                                        : "taskPending",
                              )}
                            </span>
                            {task.title}
                          </TraceTitle>
                        </TraceLine>
                      );
                    })}
                  </Trace>
                )}
              </>
            )}
          </FieldGroup>
        </VerticalArea>
        <Button variant="outline" disabled={busy} onClick={() => void load()}>
          <RefreshCw />
          {msg("refresh")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
