import type { JsonValue } from "@lyra/app-runtime";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { readBrowserHistoryEntries } from "../browser-history/service";
import { CORE_HOST_COMMANDS, registerWorkspaceCoreCommand } from "../workspace-apps";
import type { WorkspaceTabsModel } from "../workspace-tabs";
import { looksLikeUrl, toSafeAddress } from "../workspace-tabs/navigation";
import { asRecord, optionalString, requiredString, toJsonValue } from "./workspace-command-input";

const isBrowserTab = (
  tab: WorkspaceTabsModel["tabs"][number] | undefined
): tab is WorkspaceTabsModel["tabs"][number] =>
  tab?.pageKind === "page" || tab?.pageKind === "search" || tab?.pageKind === "results";

const browserTabIdFromInput = (
  tabsModel: WorkspaceTabsModel,
  input: Readonly<Record<string, JsonValue>>
): string => {
  const instanceId = optionalString(input, "instanceId");
  const explicitTabId = optionalString(input, "tabId");
  const candidate = explicitTabId
    ?? (instanceId?.startsWith("lyra.browser:") === true
      ? instanceId.slice("lyra.browser:".length)
      : instanceId);
  const tab = tabsModel.tabs.find((entry) => entry.id === candidate);
  if (!isBrowserTab(tab)) {
    throw new Error(`Core browser tab is unavailable: ${candidate ?? "unknown"}`);
  }
  return tab.id;
};

const toBrowserProfileSummary = (value: {
  readonly profileId: string;
  readonly profileMode: string;
  readonly profilePartition: string;
  readonly persistence: string;
  readonly cookies: {
    readonly availability: string;
    readonly count?: number | undefined;
  };
}): JsonValue => ({
  profileId: value.profileId,
  profileMode: value.profileMode,
  profilePartition: value.profilePartition,
  persistence: value.persistence,
  cookies: {
    availability: value.cookies.availability,
    ...(value.cookies.count === undefined ? {} : { count: value.cookies.count })
  }
});

export const registerWorkspaceBrowserCommands = (
  tabsModel: WorkspaceTabsModel,
  desktopApi: LyraDesktopApi | null
) => [
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.readBrowser, async (value) => {
    const input = asRecord(value);
    const tabId = browserTabIdFromInput(tabsModel, input);
    const [session, liveProfile, isolatedProfile] = desktopApi === null
      ? [null, null, null] as const
      : await Promise.all([
          desktopApi.browser.readSessionSnapshot().catch(() => null),
          desktopApi.browser.readStorageState({ profileMode: "live" }).catch(() => null),
          desktopApi.browser.readStorageState({ profileMode: "isolated" }).catch(() => null)
        ]);
    const page = session?.tabs.find((entry) => entry.tabId === tabId);
    return toJsonValue({
      instanceId: optionalString(input, "instanceId") ?? `lyra.browser:${tabId}`,
      tabId,
      activeTabId: tabsModel.activeTabId,
      runtimeAvailable: desktopApi !== null,
      tabs: tabsModel.tabs.filter(isBrowserTab).map((tab) => ({
        id: tab.id,
        title: tab.title,
        kind: tab.pageKind,
        address: tab.displayAddress,
        ...(tab.faviconUrl === undefined ? {} : { faviconUrl: tab.faviconUrl }),
        active: tab.id === tabsModel.activeTabId
      })),
      page: page === undefined ? null : {
        tabId: page.tabId,
        address: page.address,
        title: page.title,
        ...(page.faviconUrl === undefined ? {} : { faviconUrl: page.faviconUrl }),
        canGoBack: page.canGoBack,
        canGoForward: page.canGoForward,
        lifecycleState: page.lifecycleState ?? "visible"
      },
      profiles: [liveProfile, isolatedProfile]
        .filter((profile): profile is NonNullable<typeof profile> => profile !== null)
        .map(toBrowserProfileSummary),
      history: readBrowserHistoryEntries().slice(0, 100)
    });
  }, "browser:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.navigateBrowser, async (value) => {
    const input = asRecord(value);
    const tabId = browserTabIdFromInput(tabsModel, input);
    const rawInput = requiredString(input, "input");
    const target = optionalString(input, "target") === "new-tab" ? "new-tab" : "active-tab";
    if (target === "active-tab") {
      tabsModel.setActiveTab(tabId);
    }
    if (looksLikeUrl(rawInput)) {
      const address = toSafeAddress(rawInput);
      if (address === null) {
        throw new Error("Core browser address is invalid.");
      }
      return tabsModel.navigateResolvedInput(
        { kind: "page", address },
        { target }
      );
    }
    return tabsModel.navigateResolvedInput(
      { kind: "search", query: rawInput },
      { target }
    );
  }, "browser:navigate"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.activateBrowserTab, async (value) => {
    const tabId = browserTabIdFromInput(tabsModel, asRecord(value));
    tabsModel.setActiveTab(tabId);
    return tabId;
  }, "browser:navigate"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openBrowserTab, async (value) => {
    const input = asRecord(value);
    const rawInput = optionalString(input, "input");
    if (rawInput === undefined) {
      return tabsModel.navigateResolvedInput({ kind: "home" }, { target: "new-tab" });
    }
    if (looksLikeUrl(rawInput)) {
      const address = toSafeAddress(rawInput);
      if (address === null) {
        throw new Error("Core browser address is invalid.");
      }
      return tabsModel.navigateResolvedInput(
        { kind: "page", address },
        { target: "new-tab" }
      );
    }
    return tabsModel.navigateResolvedInput(
      { kind: "search", query: rawInput },
      { target: "new-tab" }
    );
  }, "browser:navigate"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.closeBrowserTab, async (value) => {
    const tabId = browserTabIdFromInput(tabsModel, asRecord(value));
    tabsModel.closeTab(tabId);
    return null;
  }, "browser:navigate"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.goBackBrowser, async (value) => {
    const tabId = browserTabIdFromInput(tabsModel, asRecord(value));
    const browser = desktopApi?.browser;
    if (browser === undefined) {
      throw new Error("Core browser runtime is unavailable.");
    }
    await browser.goBack({ tabId });
    return null;
  }, "browser:navigate"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.goForwardBrowser, async (value) => {
    const tabId = browserTabIdFromInput(tabsModel, asRecord(value));
    const browser = desktopApi?.browser;
    if (browser === undefined) {
      throw new Error("Core browser runtime is unavailable.");
    }
    await browser.goForward({ tabId });
    return null;
  }, "browser:navigate"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.reloadBrowser, async (value) => {
    const input = asRecord(value);
    const tabId = browserTabIdFromInput(tabsModel, input);
    const browser = desktopApi?.browser;
    if (browser === undefined) {
      throw new Error("Core browser runtime is unavailable.");
    }
    await browser.reload({
      tabId,
      ...(input.ignoreCache === true ? { ignoreCache: true } : {})
    });
    return null;
  }, "browser:navigate"),
];
