import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  FieldGroup,
  FieldDescription,
  FieldSet,
  FieldLegend,
} from "@/components/ui/field";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemTitle,
  ItemActions,
  ItemGroup,
} from "@/components/ui/item";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { msg, useLocale } from "./locale";
import { Notice, errorText } from "./shared";
import { Choices } from "./settings-choice";
type Preview = {
  ticket: string;
  items: {
    index: number;
    name: string;
    kind: "bookmark" | "history" | "skill" | "mcp";
    ready: boolean;
    project?: string;
  }[];
};
export type DotImportsAPI = {
  (req: { action: "sources" }): Promise<{ id: string; label: string }[]>;
  (req: {
    action: "preview";
    source: string;
    projectId?: string;
  }): Promise<Preview | undefined>;
  (req: {
    action: "commit";
    ticket: string;
    selected: number[];
  }): Promise<{ count: number; failed: number }>;
  (req: { action: "cancel" }): Promise<void>;
};
export function DotImports({
  api,
  extras,
}: {
  api: DotImportsAPI;
  extras: import("./extras").ExtraAPI["extras"];
}) {
  const [projects, fill] = useState<Record<string, string>>({}),
    [scope, selectScope] = useState("global");
  useEffect(() => {
    void extras({ action: "projects" })
      .then((rows) =>
        fill(
          Object.fromEntries(
            rows.filter((x) => x.available).map((x) => [x.id, x.path]),
          ),
        ),
      )
      .catch((e) => fail(errorText(e)));
  }, [extras]);
  useLocale();
  const [apps, set] = useState<Record<string, string>>({}),
    [agent, select] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [done, finish] = useState(""),
    [source, choose] = useState(""),
    [result, show] = useState<Preview>(),
    [checked, check] = useState<number[]>([]);
  useEffect(() => {
    let live = true;
    void api({ action: "sources" })
      .then((list) => {
        if (live) {
          set(Object.fromEntries(list.map((x) => [x.id, x.label])));
          select(list[0]?.id || "");
        }
      })
      .catch((e) => fail(errorText(e)));
    return () => {
      live = false;
      void api({ action: "cancel" }).catch(() => {});
    };
  }, [api]);
  async function preview(value: string) {
    wait(true);
    choose(value);
    fail("");
    finish("");
    check([]);
    show(undefined);
    try {
      show(
        await api({
          action: "preview",
          source: value,
          projectId: scope === "global" ? undefined : scope,
        }),
      );
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  async function save() {
    if (!result) return;
    wait(true);
    fail("");
    try {
      const r = await api({
        action: "commit",
        ticket: result.ticket,
        selected: checked,
      });
      finish(msg("importDone", r));
      show(undefined);
    } catch (e) {
      fail(errorText(e));
      show(undefined);
    } finally {
      wait(false);
    }
  }
  function rows(key: string) {
    if (source !== key) return null;
    const ids = result?.items.filter((i) => i.ready).map((i) => i.index) || [];
    return (
      <>
        {busy && <Spinner />}
        <Notice text={error} />
        <Notice text={done} ok />
        {result &&
          (!result.items.length ? (
            <FieldDescription>{msg("dotImports.empty")}</FieldDescription>
          ) : (
            <>
              <ItemGroup>
                {result.items.map((item) => (
                  <Item key={item.index} size="sm">
                    <ItemContent className="min-w-0 wrap-anywhere">
                      <ItemTitle>
                        {item.kind === "history"
                          ? msg("libraryHistory")
                          : item.kind === "bookmark"
                            ? msg("libraryMarks")
                            : item.kind === "mcp"
                              ? msg("mcpServers")
                              : msg("skills")}{" "}
                        · {item.name}
                      </ItemTitle>
                      {item.project && (
                        <ItemDescription>{item.project}</ItemDescription>
                      )}
                    </ItemContent>
                    <ItemActions>
                      {item.ready ? (
                        <Checkbox
                          aria-label={item.name}
                          disabled={busy}
                          checked={checked.includes(item.index)}
                          onCheckedChange={(v) =>
                            check((old) =>
                              v
                                ? [...old, item.index]
                                : old.filter((i) => i !== item.index),
                            )
                          }
                        />
                      ) : (
                        <ItemDescription>
                          {msg("importSkipped")}
                        </ItemDescription>
                      )}
                    </ItemActions>
                  </Item>
                ))}
              </ItemGroup>
              <div className="flex flex-wrap justify-end gap-2">
                {ids.length > 1 && (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      check(checked.length === ids.length ? [] : ids)
                    }
                  >
                    {msg(
                      checked.length === ids.length
                        ? "clearChecked"
                        : "checkAll",
                    )}
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    show(undefined);
                    void api({ action: "cancel" });
                  }}
                >
                  {msg("cancel")}
                </Button>
                <Button disabled={busy || !checked.length} onClick={save}>
                  {msg("importSelected")}
                </Button>
              </div>
            </>
          ))}
      </>
    );
  }
  return (
    <FieldGroup>
      <FieldSet>
        <FieldLegend>{msg("agentImport")}</FieldLegend>
        {agent ? (
          <>
            <Choices
              id="agent-source"
              label={msg("dotImports.source")}
              items={apps}
              value={agent}
              change={(v) => {
                if (!busy) {
                  select(v);
                  show(undefined);
                  fail("");
                  finish("");
                }
              }}
            />
            <Choices
              id="import-scope"
              label={msg("batchScope")}
              items={{ global: msg("batchGlobal"), ...projects }}
              value={scope}
              change={(v) => {
                if (!busy) {
                  selectScope(v);
                  show(undefined);
                  finish("");
                  fail("");
                }
              }}
            />
            <FieldDescription>
              {msg(scope === "global" ? "agentScope" : "batchScopeHelp")}
            </FieldDescription>
            <div>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => preview(agent)}
              >
                {msg("dotImports.preview")}
              </Button>
            </div>
            {rows(agent)}
          </>
        ) : (
          <FieldDescription>{error || msg("noSources")}</FieldDescription>
        )}
      </FieldSet>
      <FieldSet>
        <FieldLegend>{msg("browserImport")}</FieldLegend>
        <FieldDescription>{msg("browserFormats")}</FieldDescription>
        <div>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => preview("browser")}
          >
            {msg("pickBookmarks")}
          </Button>
        </div>
        {rows("browser")}
      </FieldSet>
    </FieldGroup>
  );
}
