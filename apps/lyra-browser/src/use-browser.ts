import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import type { createFirstPartyAppModule, FirstPartySurfaceProps } from "@lyra/first-party-app-kit";

const COMMANDS = {
  read: "lyra.core.browser.read",
  navigate: "lyra.core.browser.navigate",
  activateTab: "lyra.core.browser.activate-tab",
  openTab: "lyra.core.browser.open-tab",
  closeTab: "lyra.core.browser.close-tab",
  goBack: "lyra.core.browser.go-back",
  goForward: "lyra.core.browser.go-forward",
  reload: "lyra.core.browser.reload"
} as const;

export const browserCommandHandlers: NonNullable<Parameters<typeof createFirstPartyAppModule>[0]["commandHandlers"]> = {
  "lyra.browser.new-tab": (host, input) => host.executeCommand(COMMANDS.openTab, input),
  "lyra.browser.reload": (host, input) => host.executeCommand(COMMANDS.reload, input)
};

const BROWSER_CHANGED_EVENT = "lyra.core.browser-changed";

type BrowserTabSummary = {
  readonly id: string;
  readonly title: string;
  readonly kind: "search" | "results" | "page";
  readonly address: string;
  readonly faviconUrl?: string;
  readonly active: boolean;
};

type BrowserPageSummary = {
  readonly tabId: string;
  readonly address: string;
  readonly title: string;
  readonly faviconUrl?: string;
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  readonly lifecycleState: string;
};

type BrowserProfileSummary = {
  readonly profileId: string;
  readonly profileMode: "live" | "isolated";
  readonly profilePartition: string;
  readonly persistence: "chromium-profile";
  readonly cookies: {
    readonly availability: "available" | "unavailable" | "unknown";
    readonly count?: number;
  };
};

type BrowserHistorySummary = {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly faviconUrl?: string;
  readonly visitedAt: string;
  readonly visitCount: number;
};

export type BrowserModuleSnapshot = {
  readonly instanceId: string;
  readonly tabId: string;
  readonly activeTabId: string;
  readonly runtimeAvailable: boolean;
  readonly tabs: readonly BrowserTabSummary[];
  readonly page: BrowserPageSummary | null;
  readonly profiles: readonly BrowserProfileSummary[];
  readonly history: readonly BrowserHistorySummary[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const requiredString = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Core returned an invalid browser field: ${field}`);
  }
  return value;
};

const optionalString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value : undefined;

const finiteNumber = (value: unknown, fallback = 0): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const parseTab = (value: unknown): BrowserTabSummary | null => {
  if (!isRecord(value)) return null;
  const kind = value.kind;
  if (kind !== "search" && kind !== "results" && kind !== "page") return null;
  try {
    const faviconUrl = optionalString(value.faviconUrl);
    return {
      id: requiredString(value.id, "tabs[].id"),
      title: requiredString(value.title, "tabs[].title"),
      kind,
      address: typeof value.address === "string" ? value.address : "",
      ...(faviconUrl === undefined ? {} : { faviconUrl }),
      active: value.active === true
    };
  } catch {
    return null;
  }
};

const parsePage = (value: unknown): BrowserPageSummary | null => {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) throw new Error("Core returned an invalid browser page.");
  const faviconUrl = optionalString(value.faviconUrl);
  return {
    tabId: requiredString(value.tabId, "page.tabId"),
    address: requiredString(value.address, "page.address"),
    title: requiredString(value.title, "page.title"),
    ...(faviconUrl === undefined ? {} : { faviconUrl }),
    canGoBack: value.canGoBack === true,
    canGoForward: value.canGoForward === true,
    lifecycleState: optionalString(value.lifecycleState) ?? "visible"
  };
};

const parseProfile = (value: unknown): BrowserProfileSummary | null => {
  if (!isRecord(value) || !isRecord(value.cookies)) return null;
  const profileMode = value.profileMode;
  const availability = value.cookies.availability;
  if (
    (profileMode !== "live" && profileMode !== "isolated")
    || (availability !== "available"
      && availability !== "unavailable"
      && availability !== "unknown")
  ) {
    return null;
  }
  try {
    const count = typeof value.cookies.count === "number" && Number.isFinite(value.cookies.count)
      ? Math.max(0, Math.floor(value.cookies.count))
      : undefined;
    return {
      profileId: requiredString(value.profileId, "profiles[].profileId"),
      profileMode,
      profilePartition: requiredString(value.profilePartition, "profiles[].profilePartition"),
      persistence: "chromium-profile",
      cookies: {
        availability,
        ...(count === undefined ? {} : { count })
      }
    };
  } catch {
    return null;
  }
};

const parseHistory = (value: unknown): BrowserHistorySummary | null => {
  if (!isRecord(value)) return null;
  try {
    const faviconUrl = optionalString(value.faviconUrl);
    return {
      id: requiredString(value.id, "history[].id"),
      url: requiredString(value.url, "history[].url"),
      title: requiredString(value.title, "history[].title"),
      ...(faviconUrl === undefined ? {} : { faviconUrl }),
      visitedAt: requiredString(value.visitedAt, "history[].visitedAt"),
      visitCount: Math.max(1, Math.floor(finiteNumber(value.visitCount, 1)))
    };
  } catch {
    return null;
  }
};

export const parseBrowserModuleSnapshot = (value: unknown): BrowserModuleSnapshot => {
  if (
    !isRecord(value)
    || !Array.isArray(value.tabs)
    || !Array.isArray(value.profiles)
    || !Array.isArray(value.history)
  ) {
    throw new Error("Core returned an invalid browser snapshot.");
  }
  return {
    instanceId: requiredString(value.instanceId, "instanceId"),
    tabId: requiredString(value.tabId, "tabId"),
    activeTabId: requiredString(value.activeTabId, "activeTabId"),
    runtimeAvailable: value.runtimeAvailable === true,
    tabs: value.tabs.map(parseTab).filter((entry): entry is BrowserTabSummary => entry !== null),
    page: parsePage(value.page),
    profiles: value.profiles
      .map(parseProfile)
      .filter((entry): entry is BrowserProfileSummary => entry !== null),
    history: value.history
      .map(parseHistory)
      .filter((entry): entry is BrowserHistorySummary => entry !== null)
  };
};

const labels = (locale: string) => {
  const chinese = locale.toLowerCase().startsWith("zh");
  return chinese ? {
    title: "浏览器",
    address: "输入网址或搜索内容",
    back: "后退",
    forward: "前进",
    reload: "刷新",
    newTab: "新建标签",
    closeTab: "关闭标签",
    navigate: "前往",
    history: "历史记录",
    noHistory: "暂无浏览历史",
    profiles: "配置文件",
    unavailable: "浏览器运行时不可用",
    loading: "正在读取浏览器状态…",
    retry: "重试",
    corePage: "页面内容由 Lyra Core 的隔离 WebContents 托管。",
    visits: "次访问"
  } : {
    title: "Browser",
    address: "Enter an address or search",
    back: "Back",
    forward: "Forward",
    reload: "Reload",
    newTab: "New tab",
    closeTab: "Close tab",
    navigate: "Go",
    history: "History",
    noHistory: "No browser history",
    profiles: "Profiles",
    unavailable: "Browser runtime unavailable",
    loading: "Reading browser state…",
    retry: "Retry",
    corePage: "Page content is hosted by Lyra Core in its managed WebContents.",
    visits: "visits"
  };
};

export const useBrowser = ({
  host,
  instanceId,
  route,
  opaqueState,
  presentation,
  updateOpaqueState
}: FirstPartySurfaceProps) => {
  const copy = labels(presentation.locale);
  const restoredInput = isRecord(opaqueState) && typeof opaqueState.input === "string"
    ? opaqueState.input
    : route !== "/" ? route : "";
  const [snapshot, setSnapshot] = useState<BrowserModuleSnapshot | null>(null);
  const [input, setInput] = useState(restoredInput);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const editingInput = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const next = parseBrowserModuleSnapshot(
        await host.executeCommand(COMMANDS.read, { instanceId })
      );
      setSnapshot(next);
      if (!editingInput.current) {
        const currentTab = next.tabs.find((tab) => tab.id === next.tabId);
        setInput(next.page?.address ?? currentTab?.address ?? "");
      }
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [host, instanceId]);

  useEffect(() => {
    void refresh();
    try {
      const subscription = host.subscribeEvent(BROWSER_CHANGED_EVENT, async () => refresh());
      return () => subscription.dispose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return undefined;
    }
  }, [host, refresh]);

  useEffect(() => {
    updateOpaqueState({
      input,
      tabId: snapshot?.tabId ?? null,
      activeTabId: snapshot?.activeTabId ?? null
    });
  }, [input, snapshot?.activeTabId, snapshot?.tabId, updateOpaqueState]);

  const run = useCallback(async (
    command: string,
    values: Record<string, string | boolean> = {}
  ) => {
    setBusy(true);
    try {
      await host.executeCommand(command, { instanceId, ...values });
      await refresh();
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }, [host, instanceId, refresh]);

  const submit = useCallback(() => {
    const next = input.trim();
    if (next.length === 0) return;
    editingInput.current = false;
    void run(COMMANDS.navigate, { input: next });
  }, [input, run]);

  const activePage = snapshot?.page ?? null;
  const profiles = useMemo(
    () => snapshot?.profiles.map((profile) => {
      const count = profile.cookies.count;
      return `${profile.profileMode} · ${profile.profileId}`
        + (count === undefined ? "" : ` · ${count} cookies`);
    }) ?? [],
    [snapshot?.profiles]
  );

  const openHistory = (url: string) => {
    setInput(url);
    editingInput.current = false;
    void run(COMMANDS.navigate, { input: url });
  };

  const tabs = (snapshot?.tabs ?? []).map((tab) => ({
    id: tab.id,
    title: tab.title,
    tooltip: tab.address || tab.title,
    active: tab.id === snapshot?.activeTabId,
    activate: () => { void run(COMMANDS.activateTab, { tabId: tab.id }); }
  }));

  const historyRows = (snapshot?.history ?? []).slice(0, 50).map((entry) => ({
    id: entry.id,
    title: entry.title,
    visitsLabel: `${entry.visitCount} ${copy.visits}`,
    open: () => openHistory(entry.url)
  }));

  const bodyState = error !== null
    ? { kind: "error" as const, message: error, retry: () => { void refresh(); } }
    : snapshot === null
      ? { kind: "loading" as const }
      : {
          kind: "ready" as const,
          heading: activePage?.title ?? copy.title,
          address: activePage?.address ?? input,
          runtimeStatus: snapshot.runtimeAvailable ? copy.corePage : copy.unavailable,
          profiles,
          historyRows
        };

  return {
    copy,
    busy,
    backDisabled: busy || activePage?.canGoBack !== true,
    forwardDisabled: busy || activePage?.canGoForward !== true,
    reloadDisabled: busy || snapshot?.runtimeAvailable !== true,
    tabs,
    bodyState,
    submit,
    input,
    setInput,
    goBack: () => { void run(COMMANDS.goBack); },
    goForward: () => { void run(COMMANDS.goForward); },
    reload: () => { void run(COMMANDS.reload); },
    openTab: () => { void run(COMMANDS.openTab); },
    closeTab: () => { void run(COMMANDS.closeTab); },
    onAddressFocus: () => { editingInput.current = true; },
    onAddressBlur: () => { editingInput.current = false; }
  };
};
