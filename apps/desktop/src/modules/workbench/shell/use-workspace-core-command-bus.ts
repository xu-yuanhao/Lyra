import { useEffect } from "react";

import type { WorkbenchNotificationModel } from "../notifications";
import type { ImageViewerModel } from "../image-viewer";
import type { FileEditorModel } from "../file-editor";
import type { FileManagerModel } from "../file-manager";
import type { FileManagerFavorite } from "../../../shared/file-manager";
import type { TerminalDockModel } from "../terminal-dock/types";
import type { WorkbenchAppId, WorkspaceAppIconKey } from "../workspace-apps";
import {
  CORE_HOST_COMMANDS,
  readWorkspaceAppHostTab,
  registerWorkspaceCoreCommand
} from "../workspace-apps";
import { asRecord, optionalString, requiredString, toJsonValue } from "./workspace-command-input";
import { registerWorkspaceCredentialCommands } from "./workspace-credential-commands";
import { registerWorkspaceTerminalCommands } from "./workspace-terminal-commands";
import { registerWorkspaceDownloadCommands } from "./workspace-download-commands";
import { registerWorkspaceFileCommands } from "./workspace-file-commands";
import { registerWorkspaceEditorCommands } from "./workspace-editor-commands";
import { registerWorkspaceImageCommands } from "./workspace-image-commands";
import { registerWorkspaceNotificationCommands } from "./workspace-notification-commands";
import type { WorkspaceTabsModel } from "../workspace-tabs";
import { registerWorkspaceBrowserCommands } from "./workspace-browser-commands";
import type { WorkbenchOpenFileFromManager } from "./use-workbench-file-actions";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { useWorkspaceAccountEvents } from "./use-workspace-account-events";
import { useWorkspaceTerminalEvents } from "./use-workspace-terminal-events";
import { useWorkspaceBrowserEvents } from "./use-workspace-browser-events";
import { useWorkspaceNotificationEvents } from "./use-workspace-notification-events";
import { useWorkspaceFileEvents } from "./use-workspace-file-events";
import { useWorkspaceChromeBridge, useWorkspacePresentationBridge } from "./use-workspace-presentation-bridge";
import {
  handleWorkbenchChromeClearCommand,
  handleWorkbenchChromeReadCommand,
  handleWorkbenchChromeSetCommand
} from "./workbench-chrome-bus";

export const useWorkspaceCoreCommandBus = ({
  desktopApi,
  tabsModel,
  notificationModel,
  imageViewerModel,
  fileManagerModel,
  fileEditorModel,
  terminalModel,
  locale,
  resolvedThemeId,
  onOpenFile,
  onOpenFilesFavorite,
  onOpenNotificationSource,
  onRequestClearNotifications
}: {
  readonly desktopApi: LyraDesktopApi | null;
  readonly tabsModel: WorkspaceTabsModel;
  readonly notificationModel: WorkbenchNotificationModel;
  readonly imageViewerModel: ImageViewerModel;
  readonly fileManagerModel: FileManagerModel;
  readonly fileEditorModel: FileEditorModel;
  readonly terminalModel: TerminalDockModel;
  readonly locale: string;
  readonly resolvedThemeId: string;
  readonly onOpenFile: WorkbenchOpenFileFromManager;
  readonly onOpenFilesFavorite: (favorite: FileManagerFavorite) => void;
  readonly onOpenNotificationSource: (notificationId: string) => void;
  readonly onRequestClearNotifications: () => void;
}): void => {
  useWorkspacePresentationBridge(locale, resolvedThemeId);
  useWorkspaceChromeBridge(tabsModel.tabs);

  useWorkspaceNotificationEvents(notificationModel);

  useWorkspaceFileEvents(fileManagerModel);

  useWorkspaceBrowserEvents(tabsModel, desktopApi);

  useWorkspaceTerminalEvents(terminalModel, desktopApi);

  useWorkspaceAccountEvents(desktopApi);

  useEffect(() => {
    const registrations = [
      registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openResource, async (value) => {
        const input = asRecord(value);
        return onOpenFile(requiredString(input, "path")) ?? null;
      }, "files:read"),
      registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.navigate, async (value) => {
        const input = asRecord(value);
        return tabsModel.openPageInNewTab(
          requiredString(input, "address"),
          optionalString(input, "title")
        );
      }, "browser:navigate"),
      registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openNestedApp, async (value) => {
        const input = asRecord(value);
        const appId = requiredString(input, "appId");
        const instanceId = requiredString(input, "instanceId");
        const route = optionalString(input, "route");
        tabsModel.openAppTab({
          appId: appId as WorkbenchAppId,
          appInstanceId: instanceId,
          title: optionalString(input, "title") ?? appId,
          iconKey: (optionalString(input, "iconKey") ?? "notification-center-default") as WorkspaceAppIconKey,
          ...(route === undefined ? {} : { route }),
          ...(input.state === undefined ? {} : { opaqueState: input.state })
        });
        return instanceId;
      }, "apps:open"),
      registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openSettings, async () => {
        tabsModel.openSettingsTab();
        return null;
      }, "settings:open"),
      ...registerWorkspaceNotificationCommands(notificationModel, tabsModel, onOpenNotificationSource, onRequestClearNotifications),
      ...registerWorkspaceImageCommands(imageViewerModel),
      registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.previewOffice, async (value) => {
        const instanceId = requiredString(asRecord(value), "instanceId");
        const tab = tabsModel.tabs.find((entry) => entry.appInstanceId === instanceId);
        const filePath = tab?.filePath;
        if (filePath === undefined || filePath.length === 0) {
          throw new Error("Office preview has no file.");
        }
        const preview = desktopApi?.office?.preview;
        if (preview === undefined) {
          throw new Error("Office preview bridge is unavailable.");
        }
        return toJsonValue(await preview({ path: filePath }));
      }, "files:read"),
      ...registerWorkspaceFileCommands(fileManagerModel, onOpenFilesFavorite),
      ...registerWorkspaceEditorCommands(fileEditorModel),
      ...registerWorkspaceBrowserCommands(tabsModel, desktopApi),
      ...registerWorkspaceTerminalCommands(terminalModel, tabsModel, desktopApi),
      ...registerWorkspaceDownloadCommands(desktopApi),
      ...registerWorkspaceCredentialCommands(desktopApi),
      registerWorkspaceCoreCommand(
        CORE_HOST_COMMANDS.chromeSet,
        async (value) => handleWorkbenchChromeSetCommand(value),
        null
      ),
      registerWorkspaceCoreCommand(
        CORE_HOST_COMMANDS.chromeClear,
        async (value) => handleWorkbenchChromeClearCommand(value),
        null
      ),
      registerWorkspaceCoreCommand(
        CORE_HOST_COMMANDS.chromeRead,
        async (value) => handleWorkbenchChromeReadCommand(value),
        null
      ),
      registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.workspaceResolveTab, async (value) => {
        const input = asRecord(value);
        const instanceId = requiredString(input, "instanceId");
        const hostTabId = readWorkspaceAppHostTab(instanceId);
        if (hostTabId !== undefined && tabsModel.tabs.some((tab) => tab.id === hostTabId)) {
          return { tabId: hostTabId };
        }
        const matches = tabsModel.tabs.filter((tab) => tab.appInstanceId === instanceId);
        if (matches.length === 0) {
          return null;
        }
        const preferred =
          matches.find((tab) => tab.id === tabsModel.activeTabId) ?? matches[0]!;
        return { tabId: preferred.id };
      }, null)
    ];
    return () => {
      for (const registration of registrations) {
        registration.dispose();
      }
    };
  }, [
    desktopApi,
    fileEditorModel,
    fileManagerModel,
    imageViewerModel,
    notificationModel,
    onOpenFile,
    onOpenNotificationSource,
    onRequestClearNotifications,
    tabsModel,
    terminalModel
  ]);
};
