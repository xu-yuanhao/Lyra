import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import {
  Item,
  ItemGroup,
  ItemTitle,
  ItemDescription,
  ItemActions,
  ItemContent,
} from "@/components/ui/item";
import { Field, FieldLabel } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Download, FolderOpen } from "lucide-react";
import { msg, useLocale, type Key } from "./locale";
import { Hint } from "./hint";
import { VerticalArea, Notice, errorText } from "./shared";
import { DialogHeading } from "./dialog-heading";
const Ring = lazy(() => import("./download-ring"));
const states = {
  queued: "wkQueued",
  paused: "wkPaused",
  downloading: "wkRunning",
  failed: "wkFailed",
  completed: "wkDone",
  canceled: "wkCanceled",
} as const;
type Row = {
  id: string;
  name: string;
  state: keyof typeof states;
  received: number;
  total: number;
  native?: boolean;
  canResume: boolean;
};
type Action = { op: string; id?: string; url?: string; count?: number };
export type Tools = {
  command(
    action: "download-tools",
    id: string,
    value: Action,
  ): Promise<{ rows: Row[] } | undefined>;
  onTransfer(fn: () => void): () => void;
};
export type SettingsDownloads = {
  command(
    action: "download-settings",
    id: string,
    value: Action,
  ): Promise<{ limit: number; folder?: string }>;
};
export function DownloadFields({ api }: { api: SettingsDownloads }) {
  useLocale();
  const [prefs, set] = useState<{ limit: number; folder?: string }>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function change(req: Action) {
    wait(true);
    fail("");
    try {
      set(await api.command("download-settings", "", req));
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void change({ op: "settings" });
  }, [api]);
  return (
    <>
      <Field orientation="responsive">
        <FieldLabel htmlFor="dir">{msg("wkDefault")}</FieldLabel>
        <Button
          variant="outline"
          id="dir"
          disabled={busy}
          className="min-w-0 max-w-full"
          onClick={() => change({ op: "directory" })}
        >
          <FolderOpen />
          <span className="truncate">{prefs?.folder || msg("wkFolder")}</span>
        </Button>
      </Field>
      <Field orientation="responsive">
        <FieldLabel htmlFor="parallel">{msg("wkQueue")}</FieldLabel>
        {prefs && (
          <Input
            id="parallel"
            className="w-20"
            type="number"
            min={1}
            max={16}
            key={prefs.limit}
            defaultValue={prefs.limit}
            disabled={busy}
            onBlur={(e) => {
              if (!e.target.value || !e.target.validity.valid)
                e.target.value = String(prefs.limit);
              else if (e.target.valueAsNumber !== prefs.limit)
                void change({ op: "limit", count: e.target.valueAsNumber });
            }}
          />
        )}
      </Field>
      <Notice text={error} />
    </>
  );
}
export function WorkTools({
  api,
  id,
  overlay,
}: {
  api: Tools;
  id: string;
  overlay: (v: boolean) => void;
}) {
  useLocale();
  const [open, show] = useState(false),
    [rows, set] = useState<Row[]>(),
    [error, fail] = useState(""),
    [url, link] = useState(""),
    [busy, wait] = useState(false);
  const ticket = useRef(0);
  async function read() {
    const seq = ++ticket.current;
    try {
      const result = await api.command("download-tools", id, { op: "list" });
      if (seq === ticket.current && result) set(result.rows);
    } catch (e) {
      if (seq === ticket.current) fail(errorText(e));
    }
  }
  useEffect(() => {
    void read();
    const off = api.onTransfer(read);
    return () => {
      off();
      ticket.current++;
    };
  }, [api, id]);
  const active =
    rows?.filter((t) => t.state === "downloading" || t.state === "queued") ??
    [];
  useEffect(() => {
    if (!active.length) return;
    const timer = setTimeout(read, 1000);
    return () => clearTimeout(timer);
  }, [rows]);
  const total = active.reduce((n, t) => n + t.total, 0),
    received = active.reduce((n, t) => n + t.received, 0);
  async function run(req: Action) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      await api.command("download-tools", id, req);
      if (req.op === "enqueue") link("");
      await read();
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  function action(label: Key, op: string, id: string) {
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => void run({ op, id })}
      >
        {msg(label)}
      </Button>
    );
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        show(v);
        overlay(v);
        fail("");
        if (v) void read();
      }}
    >
      <Hint label={msg("wkDownloads")}>
        <DialogTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={msg("wkDownloads")}
            />
          }
        >
          {active.length ? (
            total ? (
              <Suspense fallback={<Spinner />}>
                <Ring percent={Math.min(100, (100 * received) / total)} />
              </Suspense>
            ) : (
              <Spinner />
            )
          ) : (
            <Download />
          )}
        </DialogTrigger>
      </Hint>
      <DialogContent showCloseButton={false}>
        <DialogHeading title={msg("wkDownloads")} />
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run({ op: "enqueue", url });
          }}
        >
          <Input
            aria-label={msg("wkUrl")}
            placeholder={msg("wkUrl")}
            value={url}
            onChange={(e) => link(e.target.value)}
          />
          <Button disabled={!url.trim() || busy}>{msg("wkStart")}</Button>
        </form>
        <Notice text={error} />
        <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-[55vh]">
          {rows?.length ? (
            <ItemGroup>
              {rows.map((t) => (
                <Item key={t.id} size="sm">
                  <ItemContent
                    className="min-w-0 wrap-anywhere"
                    data-copyable=""
                  >
                    <ItemTitle>{t.name}</ItemTitle>
                    <ItemDescription>
                      {msg(states[t.state])} ·{" "}
                      {Math.round(t.received / 1024).toLocaleString()} /{" "}
                      {t.total
                        ? Math.ceil(t.total / 1024).toLocaleString()
                        : "—"}{" "}
                      KiB
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions className="flex-wrap">
                    {t.state === "downloading" &&
                      action("wkPause", "pause", t.id)}
                    {t.state === "paused" && action("wkResume", "resume", t.id)}
                    {t.state === "completed" &&
                      action("wkReveal", "reveal", t.id)}
                    {t.state === "failed" &&
                      !t.native &&
                      action("wkRetry", "retry", t.id)}
                    {["queued", "paused", "downloading"].includes(t.state)
                      ? action("cancel", "cancel", t.id)
                      : action("wkRemove", "remove", t.id)}
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
          ) : rows ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>{msg("wkEmpty")}</EmptyTitle>
              </EmptyHeader>
            </Empty>
          ) : (
            !error && <Spinner />
          )}
        </VerticalArea>
      </DialogContent>
    </Dialog>
  );
}
