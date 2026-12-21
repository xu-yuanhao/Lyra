import { useEffect, useRef } from "react";
import type { WorkbenchNotificationModel } from "../notifications";
import { CORE_HOST_EVENTS, registerWorkspaceCoreEvent } from "../workspace-apps";

export const useWorkspaceNotificationEvents = ({
  notifications,
  selectedNotificationId,
  unreadCount
}: WorkbenchNotificationModel) => {
  const eventRef = useRef<ReturnType<typeof registerWorkspaceCoreEvent> | null>(null);

  useEffect(() => {
    const event = registerWorkspaceCoreEvent(CORE_HOST_EVENTS.notificationsChanged, "notifications:read");
    eventRef.current = event;
    return () => {
      eventRef.current = null;
      event.dispose();
    };
  }, []);

  useEffect(() => {
    void eventRef.current?.emit({ unreadCount, selectedNotificationId }).catch((error: unknown) => {
      console.error("[lyra-workspace-apps] notification event delivery failed", error);
    });
  }, [notifications, selectedNotificationId, unreadCount]);
};
