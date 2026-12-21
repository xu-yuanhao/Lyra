import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { Virtualizer } from "@tanstack/react-virtual";
import type { ChatMessage } from "../../core/types";

export const useEarlierMessagesLoader = ({
  scrollRef,
  virtualizer,
  messages,
  canLoadEarlier,
  loadEarlierMessages
}: {
  readonly scrollRef: RefObject<HTMLDivElement | null>;
  readonly virtualizer: Virtualizer<HTMLDivElement, HTMLElement>;
  readonly messages: readonly ChatMessage[];
  readonly canLoadEarlier: boolean;
  readonly loadEarlierMessages: () => Promise<unknown>;
}) => {
  const prependAnchorRef = useRef<{
    readonly key: string;
    readonly offsetTop: number;
    readonly firstMessageId: string | null;
    readonly totalSize: number;
  } | null>(null);
  const loadingEarlierRef = useRef(false);

  const requestEarlierMessages = useCallback((scrollTop: number): void => {
    if (!canLoadEarlier || loadingEarlierRef.current) return;
    const el = scrollRef.current;
    if (el === null) return;
    const anchor = virtualizer.getVirtualItemForOffset(scrollTop);
    prependAnchorRef.current = {
      key: anchor === undefined ? "" : String(anchor.key),
      offsetTop: anchor === undefined ? 0 : anchor.start - scrollTop,
      firstMessageId: messages[0]?.id ?? null,
      totalSize: virtualizer.getTotalSize()
    };
    loadingEarlierRef.current = true;
    void loadEarlierMessages()
      .catch(() => undefined)
      .finally(() => {
        loadingEarlierRef.current = false;
      });
  }, [canLoadEarlier, loadEarlierMessages, messages, scrollRef, virtualizer]);

  // Prepend anchoring: restore the remembered row to the same viewport offset.
  useLayoutEffect(() => {
    const pending = prependAnchorRef.current;
    if (pending === null) return;
    if ((messages[0]?.id ?? null) === pending.firstMessageId) return;
    prependAnchorRef.current = null;
    const el = scrollRef.current;
    if (el === null) return;
    const measurement = pending.key.length === 0
      ? undefined
      : virtualizer.measurementsCache.find((item) => String(item.key) === pending.key);
    if (measurement !== undefined) {
      const maxScrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
      el.scrollTop = Math.max(0, Math.min(measurement.start - pending.offsetTop, maxScrollTop));
      return;
    }
    // Anchor row was unmounted by the prepend: shift by the inserted height.
    const inserted = virtualizer.getTotalSize() - pending.totalSize;
    if (inserted > 0) el.scrollTop += inserted;
  }, [messages, scrollRef, virtualizer]);

  // A short history can leave the scrollport unfilled (nothing to scroll, so
  // no scroll event ever asks for the next page). Keep paging until it fills.
  useEffect(() => {
    const el = scrollRef.current;
    if (el === null || !canLoadEarlier) return;
    if (el.scrollHeight <= el.clientHeight + 1) {
      requestEarlierMessages(el.scrollTop);
    }
  }, [canLoadEarlier, messages.length, requestEarlierMessages, scrollRef]);

  return { requestEarlierMessages };
};
