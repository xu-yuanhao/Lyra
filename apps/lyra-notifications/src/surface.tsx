import { LyraAppState } from "@lyra/first-party-app-kit";
import { ArrowUpRight, ChevronDown, ChevronRight } from "@lyra/icons";
import { useState, type ReactNode } from "react";

import { NotificationMarkdownBody } from "./markdown";
import { renderNotificationSourceIcon } from "./icons";
import type { useNotifications } from "./use-notifications";
import type {
  NotificationCenterLabels,
  NotificationItem
} from "./types";

export type {
  NotificationBodyKind,
  NotificationCenterLabels,
  NotificationItem,
  NotificationTarget
} from "./types";

const NotificationDetailBody = ({
  item,
  onOpenLink
}: {
  readonly item: NotificationItem;
  readonly onOpenLink: (url: string) => void;
}): ReactNode => {
  const bodyKind = item.bodyKind ?? "plain";
  if (bodyKind === "markdown") {
    return (
      <NotificationMarkdownBody
        content={item.body ?? item.preview}
        onOpenLink={onOpenLink}
      />
    );
  }
  if (bodyKind === "image" && item.imageUrl !== undefined) {
    return (
      <figure className="lyra-notification-center-detail-figure">
        <img src={item.imageUrl} alt="" />
        {item.body === undefined ? null : (
          <figcaption>{item.body}</figcaption>
        )}
      </figure>
    );
  }
  return (
    <>
      <p>{item.preview}</p>
      {item.body === undefined ? null : <pre>{item.body}</pre>}
    </>
  );
};

export const NotificationCenterChrome = ({
  labels,
  selectedTimeLabel,
  groups,
  selected,
  error,
  onSelectNotification,
  onOpenNotificationSource,
  onOpenNotificationLink,
  onRetry
}: {
  readonly labels: NotificationCenterLabels;
  readonly selectedTimeLabel: string;
  readonly groups: ReturnType<typeof useNotifications>["groups"];
  readonly selected: NotificationItem | null;
  readonly error: string | null;
  readonly onSelectNotification: (notificationId: string) => void;
  readonly onOpenNotificationSource: (notificationId: string) => void;
  readonly onOpenNotificationLink: (url: string) => void;
  readonly onRetry: () => void;
}): ReactNode => {
  const [collapsedKeys, setCollapsedKeys] = useState<ReadonlySet<string>>(() => new Set());

  return (
    <section
      className="lyra-notification-center"
      data-lyra-component="lyra.notifications"
      aria-label="notification-center-surface"
    >
      <section className="lyra-app-sidebar-split lyra-notification-center-body">
        <aside className="lyra-app-sidebar-nav lyra-notification-center-list" aria-label={labels.listTitle}>
          {groups.length === 0 ? (
            <LyraAppState className="lyra-notification-center-empty" kind="empty" title={labels.emptyTitle} />
          ) : groups.map((group) => {
            const collapsed = collapsedKeys.has(group.key);
            return (
              <div key={group.key} className="lyra-notification-center-source-group">
                <div className="lyra-app-sidebar-group lyra-notification-center-source-header">
                  <button
                    type="button"
                    className="lyra-ui-button lyra-ui-button-ghost lyra-ui-button-size-sm lyra-app-sidebar-group-toggle"
                    aria-expanded={!collapsed}
                    onClick={() => {
                      setCollapsedKeys((current) => {
                        const next = new Set(current);
                        if (next.has(group.key)) {
                          next.delete(group.key);
                        } else {
                          next.add(group.key);
                        }
                        return next;
                      });
                    }}
                    onPointerUp={(event) => {
                      event.currentTarget.blur();
                    }}
                  >
                    <span className="lyra-agent-project-tree-icon-slot has-twist" aria-hidden="true">
                      <span className="lyra-agent-project-tree-entry-icon">
                        {renderNotificationSourceIcon(group.sourceIconKey, 13)}
                      </span>
                      <span className="lyra-agent-project-tree-twist">
                        {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                      </span>
                    </span>
                    <span className="lyra-app-sidebar-group-name">{group.sourceTitle}</span>
                  </button>
                  {group.unreadCount > 0 ? (
                    <span className="lyra-notification-center-unread" aria-hidden="true">
                      {group.unreadCount}
                    </span>
                  ) : null}
                </div>
                {collapsed ? null : group.items.map((item) => {
                  const isActive = item.id === selected?.id;
                  const isUnread = item.readAt === undefined;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={[
                        "lyra-app-object-row",
                        "lyra-app-sidebar-row",
                        "lyra-notification-center-item",
                        isUnread ? "lyra-notification-center-item-unread" : ""
                      ].filter((value) => value.length > 0).join(" ")}
                      data-active={isActive ? "true" : undefined}
                      data-has-icon="true"
                      onClick={() => {
                        onSelectNotification(item.id);
                      }}
                    >
                      <span className="lyra-app-object-row-icon" aria-hidden="true" />
                      <span className="lyra-app-object-row-main">
                        <span className="lyra-app-object-row-head">
                          <span className="lyra-app-object-row-title">{item.sidebarTitle}</span>
                          <span className="lyra-app-object-row-meta lyra-app-sidebar-row-age">
                            {item.ageLabel}
                          </span>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </aside>

        <section className="lyra-notification-center-detail" aria-label="notification-center-detail">
          {error !== null ? (
            <LyraAppState
              className="lyra-notification-center-detail-empty"
              kind="error"
              title={error}
              actionLabel={labels.retry}
              onAction={onRetry}
            />
          ) : selected === null ? (
            <LyraAppState className="lyra-notification-center-detail-empty" kind="empty" title={labels.emptyTitle} />
          ) : (
            <article className="lyra-notification-center-detail-card">
              <header className="lyra-notification-center-detail-head">
                <span className="lyra-notification-center-detail-icon" aria-hidden="true">
                  {renderNotificationSourceIcon(selected.sourceIconKey, 16)}
                </span>
                <div className="lyra-notification-center-detail-title-wrap">
                  <strong>{selected.title}</strong>
                  <small>{selected.sourceTitle}</small>
                </div>
                <time>{selectedTimeLabel}</time>
              </header>
              <section className="lyra-notification-center-detail-content">
                <NotificationDetailBody
                  item={selected}
                  onOpenLink={onOpenNotificationLink}
                />
              </section>
              <footer className="lyra-notification-center-detail-actions">
                <button
                  type="button"
                  className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
                  disabled={selected.target.kind === "none"}
                  onClick={() => {
                    onOpenNotificationSource(selected.id);
                  }}
                >
                  <ArrowUpRight size={14} aria-hidden="true" />
                  <span>
                    {selected.target.kind === "none"
                      ? labels.sourceFallback
                      : selected.bodyKind === "page"
                        ? labels.openPage
                        : labels.openSource}
                  </span>
                </button>
              </footer>
            </article>
          )}
        </section>
      </section>
    </section>
  );
};
