import { useEffect, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import {
  Field,
  FieldLabel,
  FieldGroup,
  FieldDescription,
  FieldLegend,
  FieldTitle,
  FieldSet,
} from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  ItemGroup,
  Item,
  ItemContent,
  ItemTitle,
  ItemDescription,
  ItemActions,
} from "@/components/ui/item";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Empty, EmptyHeader, EmptyDescription } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { Choices } from "./settings-choice";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { SettingsHeading } from "./settings-heading";
import { Hint } from "./hint";
import { Notice, errorText } from "./shared";
import { msg, useLocale } from "./locale";
type Kind = "stdio" | "http" | "sse";
type Row = {
  id: string;
  name: string;
  enabled: boolean;
  state: string;
  count: number;
  kind: Kind;
};
type Pair = { key: string; value: string; stored?: boolean };
type Draft = {
  id?: string;
  name: string;
  kind: Kind;
  command: string;
  args: string[];
  cwd: string;
  url: string;
  bearer: string;
  values: Pair[];
  variables: Pair[];
  startup: number;
  timeout: number;
  version?: string;
};
type Tool = {
  name: string;
  description: string;
  inputSchema?: unknown;
  outputSchema?: unknown;
};
export type McpApi = {
  mcp: {
    (action: "list"): Promise<Row[]>;
    (action: "detail", data: { id: string }): Promise<Draft>;
    (action: "tools", data: { id: string }): Promise<Tool[]>;
    (action: "test", data: { id: string }): Promise<boolean>;
    (action: "save", data: Draft): Promise<void>;
    (
      action: "toggle" | "delete" | "disconnect",
      data: { id: string; enabled?: boolean },
    ): Promise<void>;
  };
};
const kinds = () => ({
  http: msg("mcpHttp"),
  stdio: msg("mcpStdio"),
  sse: msg("mcpSse"),
});
const blank = (kind: Kind = "http"): Draft => ({
  kind,
  name: "",
  url: "",
  command: "",
  args: [],
  cwd: "",
  bearer: "",
  values: [],
  variables: [],
  startup: 30000,
  timeout: 30000,
});
function Pairs({
  local,
  secret,
  rows,
  change,
}: {
  local: boolean;
  secret: boolean;
  rows: Pair[];
  change: (rows: Pair[]) => void;
}) {
  const label = msg(
    local
      ? secret
        ? "mcpEnv"
        : "mcpInherited"
      : secret
        ? "mcpHeaders"
        : "mcpMapping",
  );
  const keyLabel = msg(local ? "mcpEnvName" : "mcpHeader");
  return (
    <FieldGroup>
      <Field orientation="horizontal">
        <FieldTitle>{label}</FieldTitle>
        <Button
          type="button"
          className="ml-auto"
          size="sm"
          variant="outline"
          onClick={() => change([...rows, { key: "", value: "" }])}
        >
          {msg("mcpAddRow")}
        </Button>
      </Field>
      {rows.map((row, index) => {
        const update = (p: Partial<Pair>) =>
          change(rows.map((r, i) => (i === index ? { ...r, ...p } : r)));
        return (
          <Field key={index} orientation="horizontal">
            <Input
              aria-label={keyLabel}
              placeholder={keyLabel}
              value={row.key}
              readOnly={row.stored}
              onChange={(e) =>
                update({
                  key: e.target.value,
                  ...(local && !secret ? { value: e.target.value } : {}),
                })
              }
            />
            {(!local || secret) && (
              <Input
                autoComplete="off"
                type={secret ? "password" : "text"}
                aria-label={msg(secret ? "mcpSecret" : "mcpEnvName")}
                placeholder={msg(
                  row.stored ? "mcpKeep" : secret ? "mcpSecret" : "mcpEnvName",
                )}
                value={row.value}
                onChange={(e) => update({ value: e.target.value })}
              />
            )}
            <Hint label={msg("mcpRemoveRow")}>
              <Button
                variant="ghost"
                type="button"
                size="icon-sm"
                aria-label={msg("mcpRemoveRow")}
                onClick={() => change(rows.filter((_, i) => i !== index))}
              >
                <X />
              </Button>
            </Hint>
          </Field>
        );
      })}
    </FieldGroup>
  );
}
function Editor({
  initial,
  save,
  cancel,
  busy,
  error,
}: {
  initial: Draft;
  save: (v: Draft) => void;
  cancel: () => void;
  busy: boolean;
  error: string;
}) {
  const [d, set] = useState(initial);
  const local = d.kind === "stdio";
  const [auth, choose] = useState(
    d.bearer
      ? "env"
      : d.values.some((x) => x.key.toLowerCase() === "authorization")
        ? "custom"
        : "auto",
  );
  const [token, enter] = useState("");
  function patch(p: Partial<Draft>) {
    set((v) => ({ ...v, ...p }));
  }
  function changeAuth(next: string) {
    choose(next);
    enter("");
    patch({
      bearer: "",
      values: d.values.filter((x) => x.key.toLowerCase() !== "authorization"),
      variables: d.variables.filter(
        (x) => x.key.toLowerCase() !== "authorization",
      ),
    });
  }
  const userFields =
    auth === "token"
      ? [
          ...d.values,
          {
            key: "Authorization",
            value: token.trim() ? "Bearer " + token.trim() : "",
          },
        ]
      : d.values;
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) save({ ...d, values: userFields });
      }}
    >
      <FieldSet disabled={busy}>
        <FieldLegend>{msg(d.id ? "mcpEdit" : "addServer")}</FieldLegend>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="service-name">{msg("name")}</FieldLabel>
            <Input
              autoFocus
              id="service-name"
              maxLength={120}
              value={d.name}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </Field>
          <Choices
            id="mcp-kind"
            value={d.kind}
            label={msg("mcpKind")}
            items={kinds()}
            change={(kind) => {
              if (kind === d.kind) return;
              choose("auto");
              enter("");
              set({
                ...blank(kind as Kind),
                name: d.name,
                id: d.id,
                version: d.version,
              });
            }}
          />
          {local ? (
            <>
              <Field>
                <FieldLabel htmlFor="mcp-command">
                  {msg("mcpCommand")}
                </FieldLabel>
                <Input
                  id="mcp-command"
                  value={d.command}
                  onChange={(e) => patch({ command: e.target.value })}
                />
                <FieldDescription>{msg("mcpLaunch")}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="mcp-args">{msg("mcpArgs")}</FieldLabel>
                <Textarea
                  id="mcp-args"
                  value={d.args.join("\n")}
                  onChange={(e) =>
                    patch({
                      args: e.target.value ? e.target.value.split("\n") : [],
                    })
                  }
                />
              </Field>
            </>
          ) : (
            <>
              <Field>
                <FieldLabel htmlFor="service-url">{msg("mcpUrl")}</FieldLabel>
                <Input
                  id="service-url"
                  type="url"
                  value={d.url}
                  onChange={(e) => patch({ url: e.target.value })}
                />
                {d.kind === "sse" && (
                  <FieldDescription>{msg("mcpSseNote")}</FieldDescription>
                )}
              </Field>
              <Choices
                id="mcp-auth"
                label={msg("mcpAuth")}
                items={{
                  auto: msg("mcpAuthAuto"),
                  token: msg("mcpDirect"),
                  env: msg("mcpBearer"),
                  custom: msg("mcpAuthCustom"),
                }}
                value={auth}
                change={changeAuth}
              />

              {auth === "token" && (
                <Input
                  type="password"
                  aria-label={msg("mcpDirect")}
                  autoComplete="off"
                  placeholder={msg("mcpDirect")}
                  value={token}
                  onChange={(e) => enter(e.target.value)}
                />
              )}
              {auth === "env" && (
                <Input
                  aria-label={msg("mcpEnvName")}
                  placeholder={msg("mcpEnvName")}
                  value={d.bearer}
                  onChange={(e) => patch({ bearer: e.target.value })}
                />
              )}
            </>
          )}
          <Collapsible
            className="flex flex-col items-start gap-4"
            defaultOpen={
              local
                ? !!(d.cwd || d.values.length || d.variables.length)
                : auth === "custom" || !!(d.values.length || d.variables.length)
            }
            key={d.kind + "-" + auth}
          >
            <CollapsibleTrigger
              render={<Button type="button" variant="ghost" size="sm" />}
            >
              {msg("mcpAdvanced")}
              <ChevronDown className="in-aria-expanded:rotate-180" />
            </CollapsibleTrigger>
            <CollapsibleContent className="w-full">
              <FieldGroup>
                {local && (
                  <Field>
                    <FieldLabel htmlFor="mcp-cwd">{msg("mcpCwd")}</FieldLabel>
                    <Input
                      id="mcp-cwd"
                      value={d.cwd}
                      onChange={(e) => patch({ cwd: e.target.value })}
                    />
                  </Field>
                )}
                <Pairs
                  local={local}
                  secret
                  rows={d.values}
                  change={(values) => patch({ values })}
                />
                <Pairs
                  local={local}
                  secret={false}
                  rows={d.variables}
                  change={(variables) => patch({ variables })}
                />
                {(["startup", "timeout"] as const).map((k) => (
                  <Field key={k} orientation="responsive">
                    <FieldLabel htmlFor={"mcp-" + k}>
                      {msg(k === "startup" ? "mcpStartup" : "mcpExecution")}
                    </FieldLabel>
                    <Input
                      id={"mcp-" + k}
                      type="number"
                      min={1}
                      max={120}
                      value={d[k] ? d[k] / 1000 : ""}
                      onChange={(e) =>
                        patch({ [k]: Number(e.target.value) * 1000 })
                      }
                    />
                  </Field>
                ))}
              </FieldGroup>
            </CollapsibleContent>
          </Collapsible>
          <Notice text={error} />
          <Field orientation="horizontal">
            <Button
              className="ml-auto"
              variant="outline"
              type="button"
              onClick={cancel}
            >
              {msg("cancel")}
            </Button>
            <Button
              type="submit"
              disabled={
                !d.name.trim() ||
                !(local ? d.command : d.url).trim() ||
                (auth === "custom" &&
                  !d.values.length &&
                  !d.variables.length) ||
                (auth === "token" && !token.trim()) ||
                (auth === "env" && !d.bearer.trim())
              }
            >
              {busy && <Spinner />}
              {msg("save")}
            </Button>
          </Field>
        </FieldGroup>
      </FieldSet>
    </form>
  );
}
export function McpSettings({ api }: { api: McpApi }) {
  useLocale();
  const [rows, list] = useState<Row[]>([]),
    [draft, edit] = useState<Draft>(),
    [remove, confirm] = useState<Row>(),
    [selected, select] = useState<Row>(),
    [tools, show] = useState<Tool[]>([]),
    [query, search] = useState(""),
    [busy, wait] = useState("load"),
    [error, fail] = useState(""),
    [result, report] = useState<{ id: string; ok: boolean }>();
  async function refresh() {
    list(await api.mcp("list"));
  }
  useEffect(() => {
    void refresh()
      .catch((e) => fail(errorText(e)))
      .finally(() => wait(""));
  }, [api]);
  function back() {
    edit(undefined);
    select(undefined);
    search("");
    fail("");
  }
  async function run(id: string, task: () => Promise<unknown>) {
    if (busy) return;
    wait(id);
    fail("");
    report(undefined);
    try {
      await task();
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait("");
    }
  }
  if (draft)
    return (
      <Editor
        initial={draft}
        cancel={back}
        error={error}
        busy={!!busy}
        save={(d) =>
          run("save", async () => {
            await api.mcp("save", d);
            back();
            await refresh();
          })
        }
      />
    );
  const match = (text: string) =>
    text.toLowerCase().includes(query.trim().toLowerCase());
  const items = rows.filter((r) => match(r.name)),
    visible = tools.filter((t) => match(t.name + " " + t.description));
  async function test(row: Row) {
    await run(row.id, async () => {
      const ok = await api.mcp("test", row);
      report({ id: row.id, ok });
      await refresh();
      if (selected) show(await api.mcp("tools", row));
    });
  }
  function testButton(r: Row) {
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={!!busy}
        onClick={() => test(r)}
      >
        {busy === r.id ? (
          <>
            <Spinner />
            {msg("mcpCheck")}
          </>
        ) : (
          msg("testConnection")
        )}
      </Button>
    );
  }
  return (
    <FieldGroup>
      {selected ? (
        <Field orientation="horizontal">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!!busy}
            onClick={back}
          >
            {msg("mcpDone")}
          </Button>
          <FieldTitle>{selected.name}</FieldTitle>
          {testButton(selected)}
        </Field>
      ) : (
        <SettingsHeading
          heading={msg("mcpTitle")}
          label={msg("addServer")}
          id="add-mcp"
          disabled={!!busy}
          onAdd={() => {
            back();
            edit(blank());
          }}
        />
      )}
      {busy === "load" && <Spinner aria-label={msg("loadingSettings")} />}
      {!!(selected ? tools : rows).length && (
        <Input
          type="search"
          value={query}
          aria-label={msg("prefSearch")}
          placeholder={msg("prefSearch")}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {error && !remove && <Notice text={error} />}
      {result && (
        <Notice
          ok={result.ok}
          text={msg(result.ok ? "testPassed" : "mcpFail")}
        />
      )}
      {!busy && !error && !(selected ? visible : items).length && (
        <Empty>
          <EmptyHeader>
            <EmptyDescription>
              {msg(
                query ? "noMatches" : selected ? "mcpNoTools" : "noServices",
              )}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      <ItemGroup>
        {selected
          ? visible.map((t) => (
              <Item key={t.name} variant="outline" size="sm">
                <ItemContent data-copyable="" className="min-w-0 wrap-anywhere">
                  <ItemTitle>{t.name}</ItemTitle>
                  <div>{t.description || msg("mcpNoDescription")}</div>
                  {(["inputSchema", "outputSchema"] as const).map(
                    (k) =>
                      t[k] != null && (
                        <Collapsible key={k}>
                          <CollapsibleTrigger
                            render={<Button variant="ghost" size="sm" />}
                          >
                            {msg(
                              k === "inputSchema" ? "mcpInput" : "mcpOutput",
                            )}
                            <ChevronDown />
                          </CollapsibleTrigger>
                          <CollapsibleContent>
                            <pre className="whitespace-pre-wrap wrap-anywhere">
                              {JSON.stringify(t[k], null, 2)}
                            </pre>
                          </CollapsibleContent>
                        </Collapsible>
                      ),
                  )}
                </ItemContent>
              </Item>
            ))
          : items.map((r) => (
              <Item key={r.id} variant="outline" size="sm">
                <ItemContent>
                  <ItemTitle className="wrap-anywhere">{r.name}</ItemTitle>
                  <ItemDescription>
                    {kinds()[r.kind]}
                    {r.state === "connected" ? " · " + msg("mcpConnected") : ""}
                  </ItemDescription>
                </ItemContent>
                <ItemActions className="flex-wrap">
                  {testButton(r)}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!!busy}
                    onClick={() =>
                      run("tools", async () => {
                        show(await api.mcp("tools", r));
                        select(r);
                        search("");
                      })
                    }
                  >
                    {msg("mcpTools")} · {r.count}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!!busy}
                    onClick={() =>
                      run("edit", async () => edit(await api.mcp("detail", r)))
                    }
                  >
                    {msg("editService")}
                  </Button>
                  {r.state === "connected" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={!!busy}
                      onClick={() =>
                        run("disconnect", async () => {
                          await api.mcp("disconnect", r);
                          await refresh();
                        })
                      }
                    >
                      {msg("mcpDisconnect")}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!!busy}
                    onClick={() => {
                      fail("");
                      confirm(r);
                    }}
                  >
                    {msg("delete")}
                  </Button>
                  <Switch
                    aria-label={msg("mcpEnable", { v0: r.name })}
                    checked={r.enabled}
                    disabled={!!busy}
                    onCheckedChange={(enabled) =>
                      run("toggle", async () => {
                        await api.mcp("toggle", { id: r.id, enabled });
                        await refresh();
                      })
                    }
                  />
                </ItemActions>
              </Item>
            ))}
      </ItemGroup>
      {remove && (
        <AlertDialog
          open
          onOpenChange={(v) => {
            if (!v && !busy) confirm(undefined);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {msg("mcpDelete", { v0: remove.name })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {msg("mcpRemoveBody")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Notice text={error} />
            <AlertDialogFooter>
              <AlertDialogCancel disabled={!!busy}>
                {msg("cancel")}
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={!!busy}
                onClick={(e) => {
                  e.preventDefault();
                  void run("delete", async () => {
                    await api.mcp("delete", remove);
                    confirm(undefined);
                    await refresh();
                  });
                }}
              >
                {msg("delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </FieldGroup>
  );
}
