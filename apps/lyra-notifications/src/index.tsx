import { createFirstPartyAppModule, type FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { NotificationCenterChrome } from "./surface";
import { notificationCommandHandlers, useNotifications } from "./use-notifications";

export { parseNotificationSnapshot } from "./parse";
export type { NotificationSnapshot } from "./parse";

const NotificationsSurface = (props: FirstPartySurfaceProps) => {
  const model = useNotifications(props);
  return <NotificationCenterChrome {...model} />;
};

export const lyraAppModule = createFirstPartyAppModule({
  componentId: "lyra.notifications",
  version: __LYRA_APP_VERSION__,
  contributions: {
    commands: [
      { id: "lyra.notifications.refresh", title: "Refresh notifications" },
      { id: "lyra.notifications.mark-all-read", title: "Mark all notifications read" },
      { id: "lyra.notifications.request-clear", title: "Request clear notifications" }
    ],
    status: [
      { id: "lyra.notifications.status", title: "Notifications" }
    ]
  },
  commandHandlers: notificationCommandHandlers,
  surfaces: {
    "notification-center": {
      title: "Notifications",
      description: "Review Lyra activity and open its source.",
      component: NotificationsSurface
    }
  }
});
export default lyraAppModule;
