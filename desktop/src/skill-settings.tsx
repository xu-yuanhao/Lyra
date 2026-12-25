import { useEffect, useState } from "react";

import {
  Field,
  FieldLabel,
  FieldGroup,
  FieldDescription,
  FieldLegend,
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
import { msg, useLocale } from "./locale";
import { Notice } from "./shared";
import { SettingsHeading } from "./settings-heading";
import { Choices } from "./settings-choice";
type Row = {
  id: string;
  name: string;
  description: string;
  version: string;
  active: boolean;
};
type Detail = Row & {
  prompt: string;
  sourceFingerprint: string;
  source: string;
  permissions: string[];
  toolPaths: string[];
  toolCapabilities: string[];
};
export type SkillAPI = {
  skills: {
    (action: "list" | "search", data?: object): Promise<Row[]>;
    (action: "detail", data: object): Promise<Detail>;
    (action: string, data?: object): Promise<boolean>;
  };
};
import { StoreSource, type ExtraAPI } from "./extras";
export function SkillSettings({ api }: { api: SkillAPI & ExtraAPI }) {
  useLocale();
  const [rows, list] = useState<Row[]>([]),
    [busy, setBusy] = useState(true),
    [error, fail] = useState(""),
    [query, search] = useState(""),
    [adding, add] = useState(false),
    [kind, select] = useState("folder"),
    [detail, view] = useState<Detail>(),
    [editing, edit] = useState(false),
    [body, write] = useState(""),
    [remove, ask] = useState<Row>(),
    [results, show] = useState<Row[]>(),
    [term, find] = useState(""),
    [limit, more] = useState(30);
  const store = kind === "store",
    git = kind === "git";
  const sources = {
    folder: msg("skillFolder"),
    file: msg("skillFile"),
    git: msg("skillGit"),
    store: msg("skillStore"),
  };
  function reset() {
    add(false);
    view(undefined);
    edit(false);
    ask(undefined);
    show(undefined);
    find("");
    select("folder");
    fail("");
  }
  async function run(task: () => Promise<void>) {
    setBusy(true);
    fail("");
    try {
      await task();
    } catch {
      fail(msg("skillUnavailable"));
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    list(await api.skills("list"));
  }
  useEffect(() => {
    void run(reload);
  }, []);
  function open(id: string, editing: boolean) {
    void run(async () => {
      const d = await api.skills("detail", { id });
      view(d);
      write(d.prompt);
      edit(editing);
    });
  }
  function change(action: string, data: object) {
    void run(async () => {
      if (await api.skills(action, data)) {
        reset();
        if (adding) search("");
        await reload();
      }
    });
  }
  const filtered = rows.filter((r) =>
    [r.id, r.name, r.description]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const back = (
    <Button type="button" variant="outline" disabled={busy} onClick={reset}>
      {msg(editing || adding ? "cancel" : "skillReturn")}
    </Button>
  );
  const notice = (
    <>
      {busy && <Spinner aria-label={msg("loadingSettings")} />}
      <Notice text={error} />
    </>
  );
  const empty = (text: string) => (
    <Empty>
      <EmptyHeader>
        <EmptyDescription>{text}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
  if (adding)
    return (
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          if (store)
            void run(async () =>
              show(await api.skills("search", { query: term })),
            );
          else change(kind, Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <FieldSet disabled={busy}>
          <FieldLegend>{msg("skillAdd")}</FieldLegend>
          <FieldGroup>
            <Choices
              id="skill-source"
              label={msg("skillSource")}
              items={sources}
              value={kind}
              change={(v) => {
                select(v);
                fail("");
                show(undefined);
              }}
            />
            {store && <StoreSource api={api} clear={() => show(undefined)} />}
            {git &&
              (["skillRepo", "skillRef", "skillDir"] as const).map((key, i) => (
                <Field key={key}>
                  <FieldLabel htmlFor={key}>{msg(key)}</FieldLabel>
                  <Input
                    id={key}
                    name={["url", "ref", "subdir"][i]}
                    placeholder={i === 0 ? "https://…" : undefined}
                  />
                </Field>
              ))}
            {store && (
              <Field>
                <FieldLabel htmlFor="store-term">
                  {msg("skillSearch")}
                </FieldLabel>
                <Input
                  id="store-term"
                  type="search"
                  maxLength={200}
                  value={term}
                  onChange={(e) => {
                    find(e.target.value);
                    show(undefined);
                  }}
                />
              </Field>
            )}
            <FieldDescription>{msg("skillTrust")}</FieldDescription>
            <Field orientation="horizontal" className="justify-end">
              {back}
              <Button type="submit">
                {msg(
                  store
                    ? "search"
                    : git
                      ? "skillConfirm"
                      : kind === "file"
                        ? "skillPick"
                        : "skillInstallConfirm",
                )}
              </Button>
            </Field>
            {notice}
            {results?.length === 0 && empty(msg("noMatches"))}
            {results && (
              <ItemGroup>
                {results.map((r) => (
                  <Item key={r.id} size="sm" variant="outline">
                    <ItemContent className="min-w-0 wrap-anywhere">
                      <ItemTitle>{r.name}</ItemTitle>
                      <ItemDescription>
                        {r.id} · {r.description}
                      </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        onClick={() => change("store", { id: r.id })}
                      >
                        {msg("skillConfirm")}
                      </Button>
                    </ItemActions>
                  </Item>
                ))}
              </ItemGroup>
            )}
          </FieldGroup>
        </FieldSet>
      </form>
    );
  if (detail) {
    const grants = [
      detail.permissions,
      detail.toolPaths,
      detail.toolCapabilities,
    ]
      .flat()
      .filter(Boolean)
      .map((x) => (typeof x === "string" ? x : JSON.stringify(x)));
    return (
      <FieldSet disabled={busy}>
        <FieldLegend>
          {detail.name} · {detail.version}
        </FieldLegend>
        <FieldGroup>
          {detail.description && (
            <FieldDescription>{detail.description}</FieldDescription>
          )}
          {!editing && (
            <ItemGroup>
              {[
                [msg("skillIdentity"), detail.id],
                [msg("skillOrigin"), detail.source],
                [msg("skillGrant"), grants.join(", ")],
              ].map(
                ([label, value]) =>
                  value && (
                    <Item key={label} variant="outline" size="sm">
                      <ItemContent
                        data-copyable=""
                        className="min-w-0 wrap-anywhere"
                      >
                        <ItemTitle>{label}</ItemTitle>
                        <div>{value}</div>
                      </ItemContent>
                    </Item>
                  ),
              )}
            </ItemGroup>
          )}
          <Field>
            <FieldLabel htmlFor="instructions">
              {msg("skillInstructions")}
            </FieldLabel>
            <Textarea
              id="instructions"
              rows={12}
              className="field-sizing-fixed"
              readOnly={!editing}
              value={body}
              onChange={(e) => write(e.target.value)}
            />
            {editing && (
              <FieldDescription>{msg("skillLocal")}</FieldDescription>
            )}
          </Field>
          {notice}
          <Field orientation="horizontal" className="justify-end">
            {back}
            {editing ? (
              <Button
                disabled={!body.trim() || body === detail.prompt}
                onClick={() =>
                  change("edit", {
                    id: detail.id,
                    prompt: body,
                    fingerprint: detail.sourceFingerprint,
                  })
                }
              >
                {msg("save")}
              </Button>
            ) : (
              <Button onClick={() => edit(true)}>{msg("editService")}</Button>
            )}
          </Field>
        </FieldGroup>
      </FieldSet>
    );
  }
  return (
    <FieldGroup>
      <SettingsHeading
        heading={msg("skillInstalled")}
        id="add-skill"
        label={msg("skillAdd")}
        disabled={busy}
        onAdd={() => {
          fail("");
          add(true);
        }}
      />
      {rows.length > 0 && (
        <Input
          type="search"
          aria-label={msg("prefSearch")}
          placeholder={msg("prefSearch")}
          value={query}
          onChange={(e) => {
            search(e.target.value);
            more(30);
          }}
        />
      )}
      {!remove && notice}
      {error && !remove && (
        <Button variant="outline" disabled={busy} onClick={() => run(reload)}>
          {msg("reload")}
        </Button>
      )}
      {!busy &&
        !error &&
        !filtered.length &&
        empty(msg(query ? "noMatches" : "noSkills"))}
      <ItemGroup>
        {filtered.slice(0, limit).map((r) => (
          <Item key={r.id} variant="outline" size="sm">
            <ItemContent className="min-w-0 wrap-anywhere">
              <ItemTitle>
                {r.name} · {r.version}
              </ItemTitle>
              <ItemDescription>{r.description}</ItemDescription>
            </ItemContent>
            <ItemActions className="flex-wrap">
              <Button
                disabled={busy}
                variant="outline"
                size="sm"
                onClick={() => open(r.id, false)}
              >
                {msg("skillView")}
              </Button>
              <Button
                disabled={busy}
                variant="ghost"
                size="sm"
                onClick={() => open(r.id, true)}
              >
                {msg("editService")}
              </Button>
              <Button
                disabled={busy}
                variant="ghost"
                size="sm"
                onClick={() => {
                  fail("");
                  ask(r);
                }}
              >
                {msg("delete")}
              </Button>
              <Switch
                disabled={busy}
                aria-label={r.name}
                checked={r.active}
                onCheckedChange={(active) =>
                  change("toggle", { id: r.id, active })
                }
              />
            </ItemActions>
          </Item>
        ))}
      </ItemGroup>
      {filtered.length > limit && (
        <Button variant="ghost" onClick={() => more(limit + 30)}>
          {msg("morePrefs")}
        </Button>
      )}
      <AlertDialog
        open={!!remove}
        onOpenChange={(v) => {
          if (!busy && !v) reset();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {msg("skillRemove")} · {remove?.name}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {msg("skillRemoveHint")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {remove && notice}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>
              {msg("cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                change("delete", { id: remove?.id });
              }}
            >
              {msg("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </FieldGroup>
  );
}
