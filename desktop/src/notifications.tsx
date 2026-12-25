import { msg, useLocale, localizedLabel } from "./locale";
import { DialogHeading } from "./dialog-heading";
import { useEffect, useState } from "react";
import {DotProactive} from "./dot-proactive";
import { Bell, BellDot, ArrowUpRight } from "lucide-react";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import {
  Item,
  ItemGroup,
  ItemMedia,
  ItemTitle,
  ItemDescription,
  ItemActions,
  ItemContent,
} from "@/components/ui/item";
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { VerticalArea, Notice, errorText } from "./shared";
import type { API, Inbox } from "./api";

export default function Notifications({
  api,
  inbox,
  close,
  open,
}: {
  api: API;
  inbox: Inbox;
  close: () => void;
  open: (id: string) => void;
}) {
  const [error, fail] = useState("");
  useLocale();
  useEffect(() => { let live = true; void api.dotProactive({action:"list"}).catch(e => { if (live) fail(errorText(e)); }); return () => {live=false;}; },[api]);
  async function update(
    action: "read" | "read-all" | "clear-read",
    row?: Inbox["rows"][number],
  ) {
    try {
      await api.updateNotification(action, row?.id);
      if (row) open(row.sessionId);
      fail("");
    } catch (e) {
      fail(errorText(e));
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-h-[85svh] sm:max-w-lg"
      >
        <DialogHeading
          title={msg("notifications")}
          description={
            inbox.unread ? msg("v0Unread", { v0: inbox.unread }) : undefined
          }
        />
        <Notice text={error} />
        {inbox.rows.length ? (
          <VerticalArea className="min-h-0 **:data-[slot=scroll-area-viewport]:max-h-[min(50svh,calc(85svh-14rem))]">
            <ItemGroup>
              {inbox.rows.map((row) => row.proactiveId ? <DotProactive key={row.id} row={{...row,proactiveId:row.proactiveId}} api={api.dotProactive} t={msg} open={open} onError={fail}/> : (
                <Item key={row.id} variant="outline" size="sm">
                  <ItemMedia variant="icon">
                    {row.read ? <Bell /> : <BellDot />}
                  </ItemMedia>
                  <ItemContent
                    data-copyable=""
                    className="min-w-0 wrap-anywhere"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <ItemTitle className="min-w-0 line-clamp-none wrap-anywhere">
                        {localizedLabel(row.title)}
                      </ItemTitle>
                      {!row.read && (
                        <Badge variant="secondary">{msg("unread")}</Badge>
                      )}
                    </div>
                    <ItemDescription>
                      {row.label} ·{" "}
                      {new Date(row.time).toLocaleString(
                        document.documentElement.lang,
                      )}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void update("read", row)}
                    >
                      {msg("view")}
                      <ArrowUpRight data-icon="inline-end" />
                    </Button>
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
          </VerticalArea>
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Bell />
              </EmptyMedia>
              <EmptyTitle>{msg("noNotifications")}</EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}
        {inbox.rows.length > 0 && (
          <DialogFooter>
            <Button
              variant="outline"
              disabled={!inbox.rows.some((row) => row.read && !row.gate)}
              onClick={() => void update("clear-read")}
            >
              {msg("clearRead")}
            </Button>
            <Button
              disabled={!inbox.unread}
              onClick={() => void update("read-all")}
            >
              {msg("markAllAsRead")}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
