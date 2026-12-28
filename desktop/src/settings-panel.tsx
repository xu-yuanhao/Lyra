import { DownloadFields, type SettingsDownloads } from "./work-tools";
import { SettingsHeading } from "./settings-heading";
import { McpSettings, type McpApi } from "./mcp-settings";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { providerFilter, providerTerms } from "./provider-search";
import { msg, useLocale } from "./locale";
import { SidebarResize } from "./sidebar-resize";
import {
  WorkspacePage,
  WorkspaceHeader,
  WorkspaceContent,
} from "./workspace-page";
import {
  ChevronsUpDown,
  Settings2,
  Bot,
  Settings as SettingsIcon,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  CommandDialog,
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from "@/components/ui/command";
import {
  ItemGroup,
  Item,
  ItemContent,
  ItemTitle,
  ItemActions,
} from "@/components/ui/item";
import { Badge } from "@/components/ui/badge";
import { FieldError, FieldLegend } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { lazy, Suspense, useEffect, useState, useRef } from "react";
import type { DotImportsAPI } from "./dot-imports";
const ImportReview = lazy(() =>
  import("./dot-imports").then((m) => ({ default: m.DotImports })),
);
import { FolderInput } from "lucide-react";
import type { DotUsageApi } from "./dot-usage";
const DotUsage = lazy(() =>
  import("./dot-usage").then((m) => ({ default: m.DotUsage })),
);
import { VerticalArea, Notice, errorText } from "./shared";
import { FieldGroup, Field, FieldLabel, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { Hint } from "./hint";
import { ImageIcon, Wrench, RotateCcw } from "lucide-react";
const features = [
  ["input.image", ImageIcon, "capImage"],
  ["feature.toolCalling", Wrench, "capTools"],
] as const;
type Flags = Record<string, "supported" | "unsupported" | "auto">;
type Overrides = Record<string, Flags>;
type Caps = Record<
  string,
  {
    effective?: Record<string, boolean>;
    automatic?: Record<string, boolean>;
    editable?: Record<string, boolean>;
    overrides?: Flags;
  }
>;
type Profile = {
  capabilities?: Caps;
  routeId: string;
  discovery: boolean;
  protocol: string;
  candidates: string[];
  models: string[];
  endpoint: string;
  id: string;
  label: string;
  url: string;
  model: string;
  key: boolean;
  subscription?: boolean;
  saved: boolean;
};
type Catalog = { templates: Profile[]; list: Profile[]; current?: Profile };
const getThemes = () =>
  ({ light: msg("glassLight"), dark: msg("glassDark"), lagoon: msg("lagoon"), lagoonDark:msg("lagoonDark"),
    neutralLight: msg("neutralLight"), neutralDark: msg("neutralDark"), system: msg("system") }) as const;
type Theme = keyof ReturnType<typeof getThemes>;
import { Preferences, type PreferencesAPI } from "./preferences";
import { Brain, Blocks, Plug, ChartLine } from "lucide-react";
import { SkillSettings, type SkillAPI } from "./skill-settings";
import {
  type Account,
  Accounts,
  About,
  Projects,
  type ExtraAPI,
} from "./extras";
import { Info, FolderCog } from "lucide-react";
export type API = ExtraAPI &
  SettingsDownloads &
  SkillAPI &
  McpApi &
  PreferencesAPI & {
    dotImports: DotImportsAPI;
    dotUsage: DotUsageApi;
    languagePreference(): Promise<string>;
    setLanguage(value: string): Promise<void>;
    theme(): Promise<Theme>;
    protectedValues(request: {
      action: "list" | "save" | "delete";
      id?: string;
      label?: string;
      value?: string;
    }): Promise<{ id: string; label: string }[]>;
    setTheme(value: Theme): Promise<Theme>;
    read(): Promise<Catalog>;
    selectModels(
      id: string,
      updates: { model: string; enabled: boolean; overrides?: Flags }[],
    ): Promise<Catalog>;
    refreshModels(id: string): Promise<Catalog>;
    onModelChanged(listener: () => void): () => void;
    removeProvider(id: string): Promise<Catalog>;
    previewModels(input: {
      id: string;
      url: string;
      secret: string;
      create: boolean;
    }): Promise<{ candidates: string[]; capabilities: Caps }>;
    testProvider(input: Draft & { create: boolean; id: string }): Promise<void>;
    save(input: {
      extraModels?: string[];
      create: boolean;
      label: string;
      id: string;
      url: string;
      model: string;
      secret: string;
    }): Promise<Catalog>;
  };
type Draft = {
  modelOverrides?: Overrides;
  extraModels?: string[];
  label: string;
  url: string;
  model: string;
  secret: string;
};
function Models({ api }: { api: API }) {
  useLocale();
  const [catalog, setCatalog] = useState<Catalog>();
  const [id, select] = useState("");
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [testing, setTesting] = useState(false);
  const [tested, setTested] = useState(false);
  const [busy, setBusy] = useState(false);
  type Key = "label" | "url" | "model" | "secret";
  const [invalid, mark] = useState<Partial<Record<Key, string>>>({});
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"list" | "add" | "edit">("list");
  const [removing, confirmRemove] = useState<Profile>();
  function back() {
    setMode("list");
    select("");
    setDrafts({});
    clear();
    choose(false);
  }
  async function remove() {
    if (!removing || busy) return;
    setBusy(true);
    clear();
    try {
      setCatalog(await api.removeProvider(removing.id));
      confirmRemove(undefined);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const [choosing, choose] = useState(false);
  const [picker, setPicker] = useState<Profile>();
  const [selected, setSelected] = useState(new Set<string>());
  const [selectionError, showSelectionError] = useState("");
  const [query, setQuery] = useState("");
  const [flags, setFlags] = useState<Overrides>({});
  const active = catalog?.current;
  const matches =
    picker?.candidates.filter((m) =>
      m.toLowerCase().includes(query.trim().toLowerCase()),
    ) ?? [];
  const lockedModel =
    mode === "list" && active?.id === picker?.id ? active?.model : undefined;
  const all = matches.every((m) => selected.has(m));
  function manage(profile: Profile) {
    setQuery("");
    setFlags(mode === "list" ? {} : (draft.modelOverrides ?? {}));
    clear();
    showSelectionError("");
    setSelected(new Set(profile.models));
    setPicker(profile);
  }
  async function applySelection() {
    if (!picker || busy) return;
    if (mode !== "list") {
      const ids = [...selected];
      if (!ids.length) {
        showSelectionError(msg("chooseOneModel"));
        return;
      }
      const model = selected.has(draft.model) ? draft.model : ids[0];
      setDrafts((prev) => ({
        ...prev,
        [id]: {
          ...draft,
          model,
          modelOverrides: Object.fromEntries(
            ids
              .filter((m) => Object.hasOwn(flags, m))
              .map((m) => [m, flags[m]]),
          ),
          extraModels: ids.filter((m) => m !== model),
        },
      }));
      mark({});
      setPicker(undefined);
      return;
    }
    const previous = new Set(picker.models);
    const changes = picker.candidates
      .filter(
        (m) => previous.has(m) !== selected.has(m) || Object.hasOwn(flags, m),
      )
      .map((model) => ({
        model,
        enabled: selected.has(model),
        overrides: Object.hasOwn(flags, model) ? flags[model] : undefined,
      }));
    if (!changes.length) {
      setPicker(undefined);
      return;
    }
    setBusy(true);
    try {
      setCatalog(await api.selectModels(picker.id, changes));
      setPicker(undefined);
    } catch (e) {
      showSelectionError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const [refreshing, setRefreshing] = useState(false);
  async function discover() {
    if (busy || refreshing || !picker) return;
    clear();
    setRefreshing(true);
    try {
      const next = await api.refreshModels(picker.id);
      setCatalog(next);
      const updated = next.list.find((p) => p.id === picker.id);
      if (updated) {
        const valid = new Set(updated.candidates);
        setSelected((prev) => new Set([...prev].filter((m) => valid.has(m))));
        setPicker(updated);
        showSelectionError("");
      }
    } catch (e) {
      showSelectionError(errorText(e));
    } finally {
      setRefreshing(false);
    }
  }
  const feedback = useRef<HTMLDivElement>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const services = [
    ...(catalog?.templates ?? []),
    ...accounts.map((a) => ({
      id: "login:" + a.id,
      routeId: a.id,
      label: a.name + " · " + msg("batchAccounts"),
      protocol: a.id,
      models: [],
      candidates: [],
      url: "",
      model: "",
      key: false,
      saved: false,
      endpoint: "",
      discovery: false,
      subscription: true,
    })),
  ].sort((a, b) => a.label.localeCompare(b.label));
  const item = (mode === "add" ? services : catalog?.list)?.find(
    (p) => p.id === id,
  );
  const account = item?.subscription
    ? accounts.find((a) => a.id === item.routeId)
    : undefined;
  const template = account
    ? item
    : catalog?.templates.find((t) => t.id === item?.routeId);
  const label =
    mode === "add" && item?.routeId === "custom_openai_compatible"
      ? "OpenAI"
      : mode === "add" && item?.routeId === "custom_anthropic_compatible"
        ? "Anthropic"
        : (item?.label ?? "");
  const taken = new Set(catalog?.list.map((p) => p.label.toLowerCase()));
  let suggested = label;
  for (let n = 2; mode === "add" && taken.has(suggested.toLowerCase()); n++)
    suggested = label + " " + n;
  const draft = drafts[id] ?? {
    label: suggested,
    url: item?.url ?? "",
    model: item?.model ?? "",
    secret: "",
  };

  function clear() {
    setTested(false);
    setError("");
    mark({});
  }
  function validate(submitting: boolean) {
    const errors: Partial<Record<Key, string>> = {};
    if (submitting && !draft.label.trim()) errors.label = msg("requiredField");
    if (!draft.url.trim()) errors.url = msg("requiredField");
    else if (!URL.canParse(draft.url)) errors.url = msg("enterAFullServiceURL");
    if (submitting && !draft.model.trim()) errors.model = msg("requiredField");
    if (
      item?.key &&
      (!item.saved || item.url !== draft.url) &&
      !draft.secret.trim()
    )
      errors.secret = msg("requiredField");
    mark(errors);
    const first = Object.keys(errors)[0];
    if (first)
      document
        .getElementById(first === "label" ? "group-label" : first)
        ?.focus();
    return !first;
  }
  async function preview() {
    if (!item || busy || refreshing) return;
    clear();
    if (!validate(false)) return;
    setRefreshing(true);
    try {
      const { candidates, capabilities } = await api.previewModels({
        id,
        url: draft.url,
        secret: draft.secret,
        create: mode === "add",
      });
      const chosen = new Set([draft.model, ...(draft.extraModels ?? [])]);
      manage({
        ...item,
        discovery: false,
        candidates,
        capabilities,
        models: candidates.filter((m) => chosen.has(m)),
      });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setRefreshing(false);
    }
  }
  async function load() {
    clear();
    try {
      const data = await api.read();
      if (!data.templates.length) throw Error(msg("noModelProvidersAvailable"));
      setCatalog(data);
      setAccounts(await api.extras({ action: "accounts" }));
    } catch (e) {
      setError(errorText(e));
    }
  }
  useEffect(() => {
    void load();
    return api.onModelChanged(() => void load());
  }, [api]);
  useEffect(() => {
    if (error) feedback.current?.scrollIntoView({ block: "nearest" });
  }, [error]);
  function edit(key: Key, value: string) {
    setTested(false);
    setError("");
    mark((prev) => ({ ...prev, [key]: undefined }));
    setDrafts((prev) => ({
      ...prev,
      [id]: {
        ...draft,
        modelOverrides: key === "label" ? draft.modelOverrides : undefined,
        extraModels: key === "label" ? draft.extraModels : undefined,
        [key]: value,
      },
    }));
  }
  async function testProvider() {
    if (!item || busy || testing || refreshing) return;
    clear();
    if (!validate(true)) return;
    setTesting(true);
    try {
      await api.testProvider({ id, ...draft, create: mode === "add" });
      setTested(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setTesting(false);
    }
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !item ||
      item.subscription ||
      testing ||
      busy ||
      refreshing ||
      picker ||
      choosing
    )
      return;
    clear();
    if (!validate(true)) return;
    setBusy(true);
    try {
      const next = await api.save({ id, ...draft, create: mode === "add" });
      setCatalog(next);
      back();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <form noValidate onSubmit={submit} aria-busy={busy}>
        <FieldSet disabled={busy || refreshing || testing}>
          {catalog && mode === "list" && (
            <FieldGroup>
              <SettingsHeading
                heading={msg("configuredModels")}
                label={msg("addGroup")}
                id="add-provider"
                onAdd={() => {
                  clear();
                  select(catalog.templates[0].id);
                  setMode("add");
                }}
              />
              <ItemGroup>
                {catalog.list.map((p) => (
                  <Item key={p.id} variant="outline" size="sm">
                    <ItemContent>
                      <ItemTitle className="wrap-anywhere">
                        {p.label}
                        {active?.id === p.id && (
                          <Badge variant="secondary">{msg("active")}</Badge>
                        )}
                      </ItemTitle>
                    </ItemContent>
                    <ItemActions className="flex-wrap">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => manage(p)}
                      >
                        {msg("manageModels")}
                      </Button>
                      {p.subscription &&
                        accounts.some((a) => a.id === p.routeId) && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              clear();
                              select(p.id);
                              setMode("edit");
                            }}
                          >
                            {msg("batchAccounts")}
                          </Button>
                        )}
                      {!p.subscription && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              clear();
                              select(p.id);
                              setMode("edit");
                            }}
                          >
                            {msg("editService")}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={msg("deleteGroupTitle", {
                              v0: p.label,
                            })}
                            onClick={() => {
                              clear();
                              confirmRemove(p);
                            }}
                          >
                            {msg("delete")}
                          </Button>
                        </>
                      )}
                    </ItemActions>
                  </Item>
                ))}
              </ItemGroup>
            </FieldGroup>
          )}
          {item && catalog && (
            <FieldGroup>
              <FieldLegend>
                {mode === "add" ? msg("addGroup") : msg("editService")}
              </FieldLegend>
              <Field>
                <FieldLabel htmlFor="provider">
                  {msg("modelProvider")}
                </FieldLabel>
                <Button
                  variant="outline"
                  type="button"
                  id="provider"
                  aria-haspopup="dialog"
                  aria-expanded={choosing}
                  disabled={mode === "edit" || busy || refreshing}
                  className="justify-between"
                  onClick={() => choose(true)}
                >
                  <span className="truncate">{template?.label}</span>
                  <ChevronsUpDown />
                </Button>
                {choosing && (
                  <CommandDialog
                    open
                    onOpenChange={choose}
                    title={msg("modelProvider")}
                    description={msg("findService")}
                  >
                    <Command filter={providerFilter}>
                      <CommandInput placeholder={msg("findService")} />
                      <CommandList className="overflow-hidden">
                        <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-72 wrap-anywhere">
                          <CommandEmpty>
                            {msg("noMatchingProvider")}
                          </CommandEmpty>
                          <CommandGroup>
                            {services.map((p) => (
                              <CommandItem
                                key={p.id}
                                value={p.id}
                                keywords={providerTerms(p)}
                                onSelect={() => {
                                  select(p.id);
                                  clear();
                                  choose(false);
                                }}
                              >
                                {p.label}
                              </CommandItem>
                            ))}
                          </CommandGroup>
                        </VerticalArea>
                      </CommandList>
                    </Command>
                  </CommandDialog>
                )}
              </Field>
              {account ? (
                <Accounts
                  key={account.id}
                  user={account}
                  back={back}
                  api={api}
                  changed={load}
                />
              ) : (
                <>
                  <Field data-invalid={!!invalid.label}>
                    <FieldLabel htmlFor="group-label">
                      {msg("groupLabel")}
                    </FieldLabel>
                    <Input
                      aria-invalid={!!invalid.label}
                      aria-describedby={
                        invalid.label ? "label-error" : undefined
                      }
                      id="group-label"
                      required
                      maxLength={80}
                      value={draft.label}
                      onChange={(e) => edit("label", e.target.value)}
                    />
                    {invalid.label && (
                      <FieldError id="label-error">{invalid.label}</FieldError>
                    )}
                  </Field>
                  <Field data-invalid={!!invalid.url}>
                    <FieldLabel htmlFor="url">{msg("baseURL")}</FieldLabel>
                    <Input
                      aria-invalid={!!invalid.url}
                      aria-describedby={invalid.url ? "url-error" : undefined}
                      id="url"
                      name="url"
                      type="url"
                      autoComplete="off"
                      spellCheck={false}
                      required
                      value={draft.url}
                      onChange={(e) => edit("url", e.target.value)}
                    />
                    {invalid.url && (
                      <FieldError id="url-error">{invalid.url}</FieldError>
                    )}
                  </Field>
                  {item.key && (
                    <Field data-invalid={!!invalid.secret}>
                      <FieldLabel htmlFor="secret">{msg("apiKey")}</FieldLabel>
                      <Input
                        aria-invalid={!!invalid.secret}
                        aria-describedby={
                          invalid.secret ? "secret-error" : undefined
                        }
                        id="secret"
                        name="secret"
                        type="password"
                        autoComplete="off"
                        maxLength={8192}
                        required={!item.saved || item.url !== draft.url}
                        value={draft.secret}
                        onChange={(e) => edit("secret", e.target.value)}
                        placeholder={
                          item.saved && item.url === draft.url
                            ? "••••••••"
                            : undefined
                        }
                      />
                      {invalid.secret && (
                        <FieldError id="secret-error">
                          {invalid.secret}
                        </FieldError>
                      )}
                    </Field>
                  )}
                  <Field data-invalid={!!invalid.model}>
                    <Field orientation="horizontal">
                      <FieldLabel htmlFor="model">{msg("modelID")}</FieldLabel>
                      {item.discovery && (
                        <Button
                          size="sm"
                          className="ml-auto"
                          variant="outline"
                          type="button"
                          onClick={preview}
                        >
                          {refreshing && <Spinner />}
                          {msg("discoverModels")}
                          {draft.extraModels?.length
                            ? " · " + (draft.extraModels.length + 1)
                            : null}
                        </Button>
                      )}
                    </Field>
                    <Input
                      aria-invalid={!!invalid.model}
                      aria-describedby={
                        invalid.model ? "model-error" : undefined
                      }
                      id="model"
                      name="model"
                      autoComplete="off"
                      spellCheck={false}
                      required
                      maxLength={256}
                      value={draft.model}
                      onChange={(e) => edit("model", e.target.value)}
                      placeholder={msg("enterTheIDFromYourProvider")}
                    />
                    {invalid.model && (
                      <FieldError id="model-error">{invalid.model}</FieldError>
                    )}
                  </Field>
                  <Field orientation="horizontal">
                    <Button type="button" variant="outline" onClick={back}>
                      {msg("cancel")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={testProvider}
                    >
                      {testing && <Spinner />}
                      {tested ? msg("testPassed") : msg("testConnection")}
                    </Button>
                    <Button type="submit" disabled={busy}>
                      {busy && <Spinner />}
                      {mode === "add" ? msg("saveActivate") : msg("save")}
                    </Button>
                  </Field>
                </>
              )}
            </FieldGroup>
          )}
          {!catalog && !error && (
            <Spinner aria-label={msg("loadingConfiguration")} />
          )}
          {error && !removing && (
            <div ref={feedback} aria-live="polite">
              <Notice text={error} />
              {!catalog && (
                <Button type="button" variant="outline" onClick={load}>
                  {msg("reload")}
                </Button>
              )}
            </div>
          )}
        </FieldSet>
      </form>
      {picker && (
        <CommandDialog
          open
          onOpenChange={(open) => {
            if (!open && !busy && !refreshing) setPicker(undefined);
          }}
          title={picker.label}
          description={msg("manageModels")}
        >
          <Command shouldFilter={false}>
            <CommandInput
              value={query}
              onValueChange={setQuery}
              placeholder={msg("searchModelID")}
            />
            <CommandList className="overflow-hidden">
              <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-72 wrap-anywhere">
                <CommandEmpty>{msg("noMatchingModels")}</CommandEmpty>
                <CommandGroup heading={picker.label}>
                  {matches.map((model) => {
                    const info = picker.capabilities?.[model];
                    const edits = Object.hasOwn(flags, model)
                      ? flags[model]
                      : {};
                    const set = (next: Flags) =>
                      setFlags((prev) => ({ ...prev, [model]: next }));
                    const locked =
                      mode === "list" &&
                      active?.id === picker.id &&
                      active.model === model;
                    return (
                      <div key={model} className="flex items-center gap-1">
                        <CommandItem
                          className="min-w-0 flex-1"
                          value={model}
                          data-checked={selected.has(model)}
                          disabled={refreshing || busy || locked}
                          onSelect={() =>
                            setSelected((prev) => {
                              const next = new Set(prev);
                              if (next.has(model)) next.delete(model);
                              else next.add(model);
                              return next;
                            })
                          }
                        >
                          {model}
                          {locked && (
                            <Badge variant="secondary">{msg("active")}</Badge>
                          )}
                        </CommandItem>
                        {features.map(([key, Icon, label]) => {
                          if (info?.editable?.[key] === false) return null;
                          const value = edits[key];
                          const on =
                            value && value !== "auto"
                              ? value === "supported"
                              : value === "auto"
                                ? (info?.automatic?.[key] ??
                                  !!info?.effective?.[key])
                                : !!info?.effective?.[key];
                          return (
                            <Hint key={key} label={msg(label)}>
                              <Toggle
                                size="sm"
                                aria-label={msg(label) + " · " + model}
                                pressed={on}
                                disabled={busy || refreshing}
                                onPressedChange={(v) =>
                                  set({
                                    ...edits,
                                    [key]: v ? "supported" : "unsupported",
                                  })
                                }
                              >
                                <Icon
                                  className={
                                    on ? undefined : "text-muted-foreground"
                                  }
                                />
                              </Toggle>
                            </Hint>
                          );
                        })}
                        {features.some(
                          ([key]) =>
                            (edits[key] ?? info?.overrides?.[key] ?? "auto") !==
                            "auto",
                        ) && (
                          <Hint label={msg("capReset")}>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              disabled={busy || refreshing}
                              aria-label={msg("capReset")}
                              onClick={() =>
                                set(
                                  Object.fromEntries(
                                    features.map(([key]) => [key, "auto"]),
                                  ),
                                )
                              }
                            >
                              <RotateCcw />
                            </Button>
                          </Hint>
                        )}
                      </div>
                    );
                  })}
                </CommandGroup>
              </VerticalArea>
            </CommandList>
            {selectionError && <Notice text={selectionError} />}
            <Item size="sm">
              <ItemContent>
                <ItemTitle>
                  {msg("selectedModels")} · {selected.size}
                </ItemTitle>
              </ItemContent>
              <ItemActions className="flex-wrap">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy || refreshing || !matches.length}
                  onClick={() =>
                    setSelected((prev) => {
                      const next = new Set(prev);
                      for (const m of matches)
                        if (!all) next.add(m);
                        else if (m !== lockedModel) next.delete(m);
                      return next;
                    })
                  }
                >
                  {msg(all ? "modelsNone" : "modelsAll")}
                </Button>
                {picker.discovery && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy || refreshing}
                    onClick={discover}
                  >
                    {refreshing && <Spinner />}
                    {msg("discoverModels")}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={refreshing || busy}
                  onClick={() => setPicker(undefined)}
                >
                  {msg("cancel")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={refreshing || busy}
                  onClick={applySelection}
                >
                  {busy && <Spinner />}
                  {msg("applyModels")}
                </Button>
              </ItemActions>
            </Item>
          </Command>
        </CommandDialog>
      )}

      {removing && (
        <AlertDialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) {
              confirmRemove(undefined);
              clear();
            }
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {msg("deleteGroupTitle", { v0: removing.label })}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {msg("deleteGroupBody")}{" "}
                {active?.id === removing.id && msg("deleteCurrentGroup")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {error && <Notice text={error} />}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={busy}>
                {msg("cancel")}
              </AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={busy}
                onClick={remove}
              >
                {msg("delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}

import { Globe } from "lucide-react";
import { engineNames, type SearchSettings } from "./search-engines";
const sections = [
  { name: "general" as const, icon: <Settings2 /> },
  { name: "models" as const, icon: <Bot /> },
  { name: "batchProjects" as const, icon: <FolderCog /> },
  { name: "dotImports.heading" as const, icon: <FolderInput /> },
  { name: "dotUsage.title" as const, icon: <ChartLine /> },
  { name: "memories" as const, icon: <Brain /> },
  { name: "skills" as const, icon: <Blocks /> },
  { name: "mcpServers" as const, icon: <Plug /> },
  { name: "browser" as const, icon: <Globe /> },
  { name: "batchAbout" as const, icon: <Info /> },
];
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
function Credentials({ api }: { api: API }) {
  const [rows, set] = useState<{ id: string; label: string }[]>([]),
    [open, show] = useState(false),
    [remove, select] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function update(req: Parameters<API["protectedValues"]>[0]) {
    wait(true);
    fail("");
    try {
      set(await api.protectedValues(req));
      show(false);
      select("");
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void update({ action: "list" });
  }, [api]);
  return (
    <FieldSet>
      <FieldLegend>{msg("desktopVault")}</FieldLegend>
      <FieldGroup>
        {rows.map((row) => (
          <Field key={row.id} orientation="responsive">
            <FieldLabel>{row.label}</FieldLabel>
            <Button
              variant="outline"
              onClick={() =>
                void navigator.clipboard
                  .writeText(JSON.stringify({ id: row.id }))
                  .catch((e) => fail(errorText(e)))
              }
            >
              {msg("copyReference")}
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => select(row.id)}
            >
              {msg("delete")}
            </Button>
          </Field>
        ))}
        <Field>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              fail("");
              show(true);
            }}
          >
            {msg("addCredential")}
          </Button>
        </Field>
        {!open && <Notice text={error} />}
      </FieldGroup>
      <Dialog open={open} onOpenChange={show}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{msg("addCredential")}</DialogTitle>
          </DialogHeader>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              if (!busy)
                void update({
                  action: "save",
                  label: String(data.get("label")),
                  value: String(data.get("value")),
                });
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="vault-label">{msg("name")}</FieldLabel>
                <Input id="vault-label" name="label" maxLength={100} />
              </Field>
              <Field>
                <FieldLabel htmlFor="vault-secret">
                  {msg("vaultPassword")}
                </FieldLabel>
                <Input
                  id="vault-secret"
                  name="value"
                  type="password"
                  autoComplete="new-password"
                  maxLength={4096}
                />
              </Field>
              <Notice text={error} />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => show(false)}
                >
                  {msg("cancel")}
                </Button>
                <Button type="submit" disabled={busy}>
                  {msg("save")}
                </Button>
              </DialogFooter>
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={!!remove}
        onOpenChange={(v) => {
          if (!v) select("");
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{msg("deleteCredential")}</AlertDialogTitle>
            <AlertDialogDescription>
              {rows.find((r) => r.id === remove)?.label}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{msg("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void update({ action: "delete", id: remove })}
            >
              {msg("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </FieldSet>
  );
}
function General({ api }: { api: API }) {
  useLocale();
  const [language,setLanguage] = useState("system");
  const themes = getThemes();
  const [value, set] = useState<Theme>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  async function apply(next?: Theme) {
    wait(true);
    fail("");
    try {
      set(await (next ? api.setTheme(next) : api.theme()));
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void apply();
    void api.languagePreference().then(setLanguage).catch(e=>fail(errorText(e)));
  }, [api]);
  return (
    <FieldSet>
      <FieldLegend>{msg("appearance")}</FieldLegend>
      <FieldGroup>
        <Field orientation="responsive">
          <FieldLabel htmlFor="language">{msg("language")}</FieldLabel>
          <Select
            items={{ system: msg("system"), zh: msg("languageZh"), en: msg("languageEn") }}
            value={language}
            disabled={busy}
            onValueChange={async (next) => {
              if (!next || next === language) return;
              wait(true);
              fail("");
              try {
                await api.setLanguage(next);
                setLanguage(next);
              } catch (e) {
                fail(errorText(e));
              } finally {
                wait(false);
              }
            }}
          >
            <SelectTrigger id="language" className="min-w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                <SelectItem value="system">{msg("system")}</SelectItem>
                <SelectItem value="zh">{msg("languageZh")}</SelectItem>
                <SelectItem value="en">{msg("languageEn")}</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        <Field orientation="responsive">
          <FieldLabel htmlFor="theme">{msg("theme")}</FieldLabel>
          <Select
            items={themes}
            value={value ?? null}
            disabled={!value || busy}
            onValueChange={(next) => {
              if (next) void apply(next);
            }}
          >
            <SelectTrigger id="theme" className="min-w-48">
              <SelectValue placeholder={msg("loadingTheme")} />
            </SelectTrigger>
            <SelectContent
              alignItemWithTrigger={false}
              className="overflow-hidden"
            >
              <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-(--available-height)">
                <SelectGroup>
                  {Object.entries(themes).map(([key, label]) => (
                    <SelectItem key={key} value={key}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </VerticalArea>
            </SelectContent>
          </Select>
        </Field>
        <Notice text={error} />
        {error && !value && (
          <Button variant="outline" onClick={() => void apply()}>
            {msg("reload")}
          </Button>
        )}
      </FieldGroup>
    </FieldSet>
  );
}
function Settings({
  api,
  engine,
  changeEngine,
}: { api: API } & SearchSettings) {
  useLocale();
  const { setOpenMobile } = useSidebar();
  const [current, change] =
    useState<(typeof sections)[number]["name"]>("models");
  const names = engineNames();
  const [searchError, failSearch] = useState("");

  return (
    <>
      <Sidebar variant="floating" collapsible="offcanvas" className="h-full">
        <SidebarContent className="overflow-hidden">
          <VerticalArea className="min-h-0 flex-1">
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {sections.map((item) => (
                    <SidebarMenuItem key={item.name}>
                      <SidebarMenuButton
                        isActive={item.name === current}
                        onClick={() => {
                          change(item.name);
                          setOpenMobile(false);
                        }}
                      >
                        {item.icon}
                        <span>{msg(item.name)}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </VerticalArea>
        </SidebarContent>
        <SidebarResize />
      </Sidebar>
      <WorkspaceContent>
        <WorkspaceHeader
          label={msg("settingsCategories")}
          icon={<SettingsIcon />}
          current={msg(current)}
        />

        <VerticalArea className="min-h-0 flex-1">
          <div className="mx-auto flex w-full min-w-0 max-w-2xl flex-col gap-4 p-4 pt-0">
            {current === "batchAbout" && <About api={api} />}
            {current === "batchProjects" && <Projects api={api} />}
            {current === "general" && (
              <FieldGroup>
                <General api={api} />
                <Credentials api={api} />
              </FieldGroup>
            )}
            {current === "dotImports.heading" && (
              <Suspense
                fallback={<Spinner aria-label={msg("dotImports.load")} />}
              >
                <ImportReview api={api.dotImports} extras={api.extras} />
              </Suspense>
            )}
            {current === "dotUsage.title" && (
              <Suspense
                fallback={<Spinner aria-label={msg("dotUsage.loading")} />}
              >
                <DotUsage api={api.dotUsage} t={msg} />
              </Suspense>
            )}
            {current === "skills" && <SkillSettings api={api} />}
            {current === "memories" && (
              <Preferences key={current} section={current} api={api} />
            )}
            {current === "mcpServers" && <McpSettings api={api} />}
            {current === "browser" && (
              <FieldGroup>
                <Field orientation="responsive">
                  <FieldLabel htmlFor="engine">
                    {msg("searchEngine")}
                  </FieldLabel>
                  <Select
                    items={names}
                    value={engine}
                    onValueChange={(value) => {
                      if (value) {
                        failSearch("");
                        void changeEngine(value).catch((e) =>
                          failSearch(errorText(e)),
                        );
                      }
                    }}
                  >
                    <SelectTrigger id="engine" className="min-w-48">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {Object.entries(names).map(([id, label]) => (
                          <SelectItem key={id} value={id}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <DownloadFields api={api} />
                <Notice text={searchError} />
              </FieldGroup>
            )}
            <div hidden={current !== "models"}>
              <Models api={api} />
            </div>
          </div>
        </VerticalArea>
      </WorkspaceContent>
    </>
  );
}
export default function SettingsPanel(props: { api: API } & SearchSettings) {
  useLocale();
  return (
    <WorkspacePage>
      <Settings {...props} />
    </WorkspacePage>
  );
}
