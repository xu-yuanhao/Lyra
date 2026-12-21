import { useCallback, useEffect, useMemo, useState } from "react";

import {
  useFirstPartyWorkbenchChrome,
  type createFirstPartyAppModule,
  type FirstPartySurfaceProps
} from "@lyra/first-party-app-kit";

import { resolveMessages } from "./l10n/resolve";
import { isRecord, parseNotificationSnapshot, type NotificationSnapshot } from "./parse";
import type { NotificationItem } from "./types";

const groupNotifications = (notifications: readonly NotificationItem[]) => {
  const groups = new Map<string, {
    key: string;
    sourceTitle: NotificationItem["sourceTitle"];
    sourceIconKey: NotificationItem["sourceIconKey"];
    items: NotificationItem[];
    unreadCount: number;
  }>();
  for (const item of notifications) {
    const { sourceTitle, sourceIconKey } = item;
    const key = `${sourceTitle}\0${sourceIconKey}`;
    let group = groups.get(key);
    if (group === undefined) {
      group = { key, sourceTitle, sourceIconKey, items: [], unreadCount: 0 };
      groups.set(key, group);
    }
    group.items.push(item);
    if (item.readAt === undefined) group.unreadCount += 1;
  }
  return [...groups.values()];
};

const COMMANDS = {
  read: "lyra.core.notifications.read",
  select: "lyra.core.notifications.select",
  markAllRead: "lyra.core.notifications.mark-all-read",
  openSource: "lyra.core.notifications.open-source",
  openLink: "lyra.core.notifications.open-link",
  requestClear: "lyra.core.notifications.request-clear"
} as const;

export const notificationCommandHandlers: NonNullable<Parameters<typeof createFirstPartyAppModule>[0]["commandHandlers"]> = {
  "lyra.notifications.refresh": (host) => host.executeCommand(COMMANDS.read, {}),
  "lyra.notifications.mark-all-read": async (host) => {
    await host.executeCommand(COMMANDS.markAllRead, {});
    return host.executeCommand(COMMANDS.read, {});
  },
  "lyra.notifications.request-clear": async (host) => {
    await host.executeCommand(COMMANDS.requestClear, {});
    return null;
  }
};
const NOTIFICATIONS_CHANGED_EVENT = "lyra.core.notifications-changed";

export const useNotifications = ({
  host,
  opaqueState,
  presentation,
  updateOpaqueState
}: FirstPartySurfaceProps) => {
  const labels = useMemo(
    () => resolveMessages(presentation.locale),
    [presentation.locale]
  );
  const restoredSelection = isRecord(opaqueState) && typeof opaqueState.selectedNotificationId === "string"
    ? opaqueState.selectedNotificationId : null;
  const [snapshot, setSnapshot] = useState<NotificationSnapshot | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(restoredSelection);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = parseNotificationSnapshot(await host.executeCommand(COMMANDS.read, {}));
      setSnapshot(next);
      setSelectedId((current) => {
        if (current !== null && next.notifications.some((item) => item.id === current)) {
          return current;
        }
        if (
          next.selectedNotificationId !== null
          && next.notifications.some((item) => item.id === next.selectedNotificationId)
        ) {
          return next.selectedNotificationId;
        }
        return next.notifications[0]?.id ?? null;
      });
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [host]);

  useEffect(() => {
    void refresh();
    try {
      const subscription = host.subscribeEvent(NOTIFICATIONS_CHANGED_EVENT, async () => refresh());
      return () => subscription.dispose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return undefined;
    }
  }, [host, refresh]);

  useEffect(() => {
    updateOpaqueState(selectedId === null ? {} : { selectedNotificationId: selectedId });
  }, [selectedId, updateOpaqueState]);

  const select = useCallback(async (id: string) => {
    setSelectedId(id);
    await host.executeCommand(COMMANDS.select, { notificationId: id });
    await refresh();
  }, [host, refresh]);
  const openSource = useCallback(async (id: string) => {
    await host.executeCommand(COMMANDS.openSource, { notificationId: id });
    await refresh();
  }, [host, refresh]);
  const openLink = useCallback(async (url: string) => {
    await host.executeCommand(COMMANDS.openLink, { url });
  }, [host]);

  const buildChrome = useCallback(() => {
    const notifications = snapshot?.notifications ?? [];
    const unreadCount = snapshot?.unreadCount
      ?? notifications.filter((item) => item.readAt === undefined).length;
    const canMarkAllRead = notifications.some((item) => item.readAt === undefined);
    const canClearAll = notifications.length > 0;
    const actions = [
      ...(canMarkAllRead ? [{
        id: "mark-all-read",
        label: labels.markAllRead,
        commandId: "lyra.notifications.mark-all-read",
        order: 0,
        iconKey: "check-check"
      }] : []),
      ...(canClearAll ? [{
        id: "clear-all",
        label: labels.clearAll,
        commandId: "lyra.notifications.request-clear",
        order: 1,
        iconKey: "trash-2",
        tone: "danger" as const
      }] : [])
    ];
    return {
      navigation: { navigation: { mode: "hidden" as const } },
      toolbarContext: {
        ariaLabel: labels.title,
        ...(actions.length > 0 ? { actions } : {}),
        chips: [{
          id: "notification-count",
          text: `${String(notifications.length)}${unreadCount > 0 ? ` / ${labels.unread} ${unreadCount}` : ""}`,
          order: 2
        }]
      }
    };
  }, [labels, snapshot]);

  useFirstPartyWorkbenchChrome("lyra.notifications", buildChrome, [buildChrome]);

  const notifications = snapshot?.notifications;
  const groups = useMemo(() => groupNotifications(notifications ?? []), [notifications]);
  const selected = notifications?.find(({ id }) => id === selectedId) ?? notifications?.[0] ?? null;
  const locale = presentation.locale;
  const relativeTime = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "narrow" });
  const now = Date.now();

  return {
    labels,
    groups: groups.map((group) => ({
      ...group,
      items: group.items.map((item) => {
        const title = item.title.trim();
        const preview = item.preview.trim();
        const seconds = Math.round((item.createdAt - now) / 1000);
        const minutes = Math.round(seconds / 60);
        const hours = Math.round(seconds / 3600);
        return {
          ...item,
          sidebarTitle: !title ? preview : !preview || title.length <= preview.length ? title : preview,
          ageLabel: Math.abs(seconds) < 60 ? relativeTime.format(seconds, "second")
            : Math.abs(minutes) < 60 ? relativeTime.format(minutes, "minute")
            : Math.abs(hours) < 24 ? relativeTime.format(hours, "hour")
            : relativeTime.format(Math.round(seconds / 86400), "day")
        };
      })
    })),
    selected,
    selectedTimeLabel: selected === null ? "" : new Intl.DateTimeFormat(locale, {
      month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
    }).format(selected.createdAt),
    error,
    onSelectNotification: (id: string) => { void select(id); },
    onOpenNotificationSource: (id: string) => { void openSource(id); },
    onOpenNotificationLink: (url: string) => { void openLink(url); },
    onRetry: () => { void refresh(); }
  };
};
