import type { JsonValue } from "@lyra/app-runtime";
import { isPublicHttpsUrl } from "../../../shared/product-announcements";
import type { WorkbenchNotificationModel, WorkbenchNotificationLevel } from "../notifications";
import { CORE_HOST_COMMANDS, registerWorkspaceCoreCommand } from "../workspace-apps";
import type { WorkspaceTabsModel } from "../workspace-tabs";
import { asRecord, optionalString, requiredString, toJsonValue } from "./workspace-command-input";

const notificationLevel = (value: JsonValue | undefined): WorkbenchNotificationLevel =>
  value === "success" || value === "warning" || value === "error" ? value : "info";

export const registerWorkspaceNotificationCommands = (
  notificationModel: WorkbenchNotificationModel,
  tabsModel: WorkspaceTabsModel,
  onOpenNotificationSource: (notificationId: string) => void,
  onRequestClearNotifications: () => void
) => [
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.notify, async (value) => {
    const input = asRecord(value);
    const title = requiredString(input, "title");
    const body = optionalString(input, "body");
    const item = notificationModel.publishNotification({
      title,
      preview: optionalString(input, "preview") ?? title,
      ...(body === undefined ? {} : { body }),
      level: notificationLevel(input.level),
      source: { id: "workspace-app", title: "Lyra App", iconKey: "system" },
      target: { kind: "none" }
    });
    return item.id;
  }, "notifications:publish"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.readNotifications, async () =>
    toJsonValue({
      notifications: notificationModel.notifications,
      selectedNotificationId: notificationModel.selectedNotificationId,
      unreadCount: notificationModel.unreadCount
    }), "notifications:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.selectNotification, async (value) => {
    notificationModel.selectNotification(requiredString(asRecord(value), "notificationId"));
    return null;
  }, "notifications:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.markAllNotificationsRead, async () => {
    notificationModel.markAllNotificationsRead();
    return null;
  }, "notifications:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openNotificationSource, async (value) => {
    onOpenNotificationSource(requiredString(asRecord(value), "notificationId"));
    return null;
  }, "notifications:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openNotificationLink, async (value) => {
    const url = requiredString(asRecord(value), "url");
    if (isPublicHttpsUrl(url) === false) {
      throw new Error("Notification links must be https.");
    }
    return tabsModel.openPageInNewTab(url);
  }, "notifications:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.requestClearNotifications, async () => {
    onRequestClearNotifications();
    return null;
  }, "notifications:read"),
];
