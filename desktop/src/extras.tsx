import { BrandMark } from "./chat-empty";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty";
import { useState, useEffect } from "react";
import {
  FieldSet,
  FieldGroup,
  Field,
  FieldLabel,
  FieldDescription,
  FieldLegend,
} from "@/components/ui/field";
import {
  Item,
  ItemGroup,
  ItemActions,
  ItemTitle,
  ItemContent,
  ItemDescription,
} from "@/components/ui/item";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Badge } from "@/components/ui/badge";
import { Notice, errorText } from "./shared";
import { msg, useLocale } from "./locale";
import { Choices } from "./settings-choice";
import { SettingsHeading } from "./settings-heading";
import type { Project, ProjectSetup, API } from "./api";
export type Account = {
  id: string;
  name: string;
  who: string;
  connected: boolean;
  active: boolean;
};
type Flow = { authUrl?: string; code: string; manual: boolean; auto: boolean };
type Entry = Project & { path: string; available: boolean };
export type ExtraAPI = Pick<API, "projectSetup"> & {
  extras: {
    (r: { action: "accounts" }): Promise<Account[]>;
    (r: { action: "projects" | "add-project" }): Promise<Entry[]>;
    (r: { action: "source" | "source-save"; url?: string }): Promise<string>;
    (r: { action: "about" }): Promise<Record<string, string>>;
    (r: { action: "start"; provider: string; account: string }): Promise<Flow>;
    (r: {
      action: "switch" | "remove" | "finish" | "cancel" | "refresh";
      provider: string;
      callback?: string;
      poll?: boolean;
    }): Promise<boolean>;
  };
};
export function Accounts({
  api,
  user,
  back,
  changed,
}: {
  api: ExtraAPI;
  user: Account;
  back: () => void;
  changed: () => Promise<void>;
}) {
  useLocale();
  const id = user.id;
  const [flow, set] = useState<Flow>(),
    [account, enter] = useState(""),
    [url, paste] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [confirm, ask] = useState("");
  useEffect(() => {
    return () => {
      void api.extras({ action: "cancel", provider: "" }).catch(() => {});
    };
  }, [api]);
  async function act(
    action: "start" | "finish" | "switch" | "remove" | "cancel" | "refresh",
    poll = false,
  ) {
    if (busy) return;
    if (!poll) wait(true);
    fail("");
    try {
      if (action === "start") {
        const next = await api.extras({ action, provider: id, account });
        set(next);
        return;
      }
      const result = await api.extras({
        action,
        provider: id,
        callback: url,
        poll,
      });
      if (result === false) return;
      set(undefined);
      ask("");
      paste("");
      if (action !== "cancel") {
        await changed();
        back();
      }
    } catch (e) {
      if (poll) set(undefined);
      fail(action === "finish" ? msg("batchAuthTry") : errorText(e));
    } finally {
      if (!poll) wait(false);
    }
  }
  useEffect(() => {
    if (!flow?.auto) return;
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function poll() {
      await act("finish", true);
      if (live) timer = setTimeout(poll, 1250);
    }
    timer = setTimeout(poll, 700);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [flow, id]);

  return (
    <FieldSet disabled={busy}>
      <FieldGroup>
        <Notice text={error} />
        {flow?.authUrl && (
          <Field>
            <FieldLabel htmlFor="auth-url">{msg("authAddress")}</FieldLabel>
            <Input
              id="auth-url"
              readOnly
              value={flow.authUrl}
              onFocus={(e) => e.target.select()}
            />
          </Field>
        )}
        {id === "snowflake_cortex" && !flow && !user.connected && (
          <Field>
            <FieldLabel htmlFor="locator">{msg("batchAccount")}</FieldLabel>
            <Input
              id="locator"
              value={account}
              onChange={(e) => enter(e.target.value)}
            />
          </Field>
        )}
        {flow?.manual && (
          <Field>
            <FieldLabel htmlFor="redirect">{msg("authCallback")}</FieldLabel>
            <Input
              id="redirect"
              type="password"
              value={url}
              onChange={(e) => paste(e.target.value)}
            />
          </Field>
        )}
        <Item size="sm" variant="outline">
          <ItemContent>
            <ItemTitle>
              {user.name}
              {user.active && (
                <Badge variant="secondary">{msg("active")}</Badge>
              )}
            </ItemTitle>
            {user.who && <ItemDescription>{user.who}</ItemDescription>}
            {flow?.auto && (
              <ItemDescription>{msg("authWaiting")}</ItemDescription>
            )}
            {flow?.code && (
              <ItemDescription data-copyable="">
                {msg("authDevice")} {flow.code}
              </ItemDescription>
            )}
          </ItemContent>
          <ItemActions className="flex-wrap">
            {!flow && !confirm && (
              <Button type="button" variant="outline" size="sm" onClick={back}>
                {msg("cancel")}
              </Button>
            )}
            {busy && <Spinner />}
            {flow ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void act("cancel")}
                >
                  {msg("cancel")}
                </Button>
                {!flow.auto && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void act("finish")}
                  >
                    {msg("authFinish")}
                  </Button>
                )}
              </>
            ) : user.connected ? (
              <>
                {confirm === id ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => ask("")}
                    >
                      {msg("cancel")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => void act("remove")}
                    >
                      {msg("batchConfirm")}
                    </Button>
                  </>
                ) : (
                  <>
                    {!user.active && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void act("switch")}
                      >
                        {msg("batchSwitch")}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void act("refresh")}
                    >
                      {msg("batchRefresh")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => ask(id)}
                    >
                      {msg("batchLogout")}
                    </Button>
                  </>
                )}
              </>
            ) : (
              <Button type="button" size="sm" onClick={() => void act("start")}>
                {msg("batchLogin")}
              </Button>
            )}
          </ItemActions>
        </Item>
      </FieldGroup>
    </FieldSet>
  );
}
export function StoreSource({
  api,
  clear,
}: {
  api: ExtraAPI;
  clear: () => void;
}) {
  useLocale();
  const [value, set] = useState(""),
    [old, save] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    void api
      .extras({ action: "source" })
      .then((v) => {
        set(v);
        save(v);
      })
      .catch((e) => fail(errorText(e)));
  }, [api]);
  async function update(url: string) {
    wait(true);
    fail("");
    try {
      const v = await api.extras({ action: "source-save", url });
      set(v);
      save(v);
      clear();
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  return (
    <Field>
      <FieldLabel htmlFor="store-address">{msg("batchStore")}</FieldLabel>
      <Input
        id="store-address"
        value={value}
        disabled={busy}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void update(value);
          }
        }}
      />
      <FieldDescription>{msg("batchStoreHelp")}</FieldDescription>
      <Field orientation="horizontal">
        {busy && <Spinner />}
        <Button
          size="sm"
          variant="outline"
          type="button"
          disabled={busy || old === "https://clawhub.ai"}
          onClick={() => void update("")}
        >
          {msg("batchDefault")}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={busy || value === old || !value.trim()}
          onClick={() => void update(value)}
        >
          {msg("save")}
        </Button>
      </Field>
      <Notice text={error} />
    </Field>
  );
}
export function About({ api }: { api: ExtraAPI }) {
  useLocale();
  const [data, set] = useState<Record<string, string>>({}),
    [error, fail] = useState("");
  useEffect(() => {
    void api
      .extras({ action: "about" })
      .then(set)
      .catch((e) => fail(errorText(e)));
  }, [api]);
  return (
    <FieldSet>
      <Empty>
        <EmptyHeader>
          <BrandMark />
          <EmptyTitle>
            Lyra{" "}
            {data.version && (
              <Badge variant="secondary" data-copyable="">
                v{data.version}
              </Badge>
            )}
          </EmptyTitle>
          <EmptyDescription>{msg("slogan")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
      <Notice text={error} />
      <ItemGroup>
        {Object.entries(data)
          .filter(([key]) => key !== "version")
          .map(([key, v]) => (
            <Item key={key} size="sm">
              <ItemContent>
                <ItemTitle>
                  {key === "platform"
                    ? msg("batchSystem")
                    : key === "chrome"
                      ? "Chromium"
                      : "Electron"}
                </ItemTitle>
              </ItemContent>
              <ItemActions data-copyable="">{v}</ItemActions>
            </Item>
          ))}
      </ItemGroup>
    </FieldSet>
  );
}
export function Projects({ api }: { api: ExtraAPI }) {
  useLocale();
  const [rows, set] = useState<Entry[]>([]),
    [id, pick] = useState(""),
    [error, fail] = useState("");
  useEffect(() => {
    void api
      .extras({ action: "projects" })
      .then(set)
      .catch((e) => fail(errorText(e)));
  }, [api]);
  return (
    <FieldGroup>
      <SettingsHeading
        heading={msg("batchProjects")}
        label={msg("batchAddProject")}
        onAdd={() =>
          void api
            .extras({ action: "add-project" })
            .then(set)
            .catch((e) => fail(errorText(e)))
        }
      />
      <Notice text={error} />
      {!rows.length && (
        <FieldDescription>{msg("batchNoProjects")}</FieldDescription>
      )}
      {rows.length > 0 && (
        <Choices
          id="project"
          label={msg("projectConfig")}
          items={Object.fromEntries(rows.map((x) => [x.id, x.path]))}
          value={id || rows[0].id}
          change={pick}
        />
      )}
      {rows.length > 0 &&
        (rows.find((x) => x.id === (id || rows[0].id))?.available ? (
          <Overrides key={id || rows[0].id} api={api} id={id || rows[0].id} />
        ) : (
          <Notice text={msg("projectFolderUnavailable")} />
        ))}
    </FieldGroup>
  );
}
function Overrides({ api, id }: { api: ExtraAPI; id: string }) {
  const [data, set] = useState<ProjectSetup>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  useEffect(() => {
    void api
      .projectSetup(id)
      .then(set)
      .catch((e) => fail(errorText(e)));
  }, [api, id]);
  async function apply(group?: "skills" | "mcp", key?: string, value?: string) {
    wait(true);
    fail("");
    try {
      if (group)
        set(
          await api.projectSetup(
            id,
            group === "skills" ? "skill" : "mcp",
            key,
            value === "inherit" ? null : value === "on",
          ),
        );
      else {
        for (const g of ["skills", "mcp"] as const)
          for (const x of data?.[g] || [])
            if (x.override != null)
              await api.projectSetup(
                id,
                g === "skills" ? "skill" : "mcp",
                x.id,
                null,
              );
        set(await api.projectSetup(id));
      }
    } catch (e) {
      fail(errorText(e));
      void api
        .projectSetup(id)
        .then(set)
        .catch(() => {});
    } finally {
      wait(false);
    }
  }
  return (
    <FieldSet disabled={busy}>
      <Notice text={error} />
      {busy && <Spinner />}
      {data &&
        (["skills", "mcp"] as const).map((g) => (
          <FieldSet key={g}>
            <FieldLegend>
              {msg(g === "skills" ? "skills" : "mcpServers")}
            </FieldLegend>
            {!data[g].length && (
              <FieldDescription>{msg("noCapabilities")}</FieldDescription>
            )}
            {data[g].map((x) => (
              <Choices
                key={x.id}
                id={g + x.id}
                label={x.name || x.id}
                value={
                  x.override == null ? "inherit" : x.override ? "on" : "off"
                }
                items={{
                  inherit: msg(x.globalEnabled ? "inheritOn" : "inheritOff"),
                  on: msg("batchOn"),
                  off: msg("batchOff"),
                }}
                change={(v) => void apply(g, x.id, v)}
              />
            ))}
          </FieldSet>
        ))}
      {data &&
        [...data.skills, ...data.mcp].some((x) => x.override != null) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void apply()}
          >
            {msg("batchReset")}
          </Button>
        )}
    </FieldSet>
  );
}
