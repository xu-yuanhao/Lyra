import { useEffect, useMemo, useRef, useState } from "react";
import type { LyraNestedAppCreateRequestV1, LyraNestedAppSlotsV1, LyraNestedAppSlotErrorV1, WorkspaceTabV2 } from "@lyra/app-runtime";
import type { FirstPartyNestedAppSlotProps } from "./index";

const isWorkspaceTabDescriptor = (
  value: WorkspaceTabV2 | LyraNestedAppCreateRequestV1
): value is WorkspaceTabV2 => "schemaVersion" in value;

const nestedSlotIdentity = (
  value: WorkspaceTabV2 | LyraNestedAppCreateRequestV1
): string => JSON.stringify([
  isWorkspaceTabDescriptor(value) ? "restore" : "create",
  value.appId,
  value.appVersion ?? "",
  value.instanceId,
  value.route
]);

/**
 * Mounts one child Lyra application into a parent-owned DOM location. Core owns
 * the child lifecycle and lease; the parent owns persistence via
 * onDescriptorChange.
 */
export const useNestedAppSlot = (
  slots: LyraNestedAppSlotsV1,
  { slotId, child, onDescriptorChange }: Pick<FirstPartyNestedAppSlotProps, "slotId" | "child" | "onDescriptorChange">
) => {
  const childContainerRef = useRef<HTMLDivElement | null>(null);
  const descriptorCallbackRef = useRef(onDescriptorChange);
  descriptorCallbackRef.current = onDescriptorChange;
  const childRef = useRef(child);
  childRef.current = child;
  const [error, setError] = useState<LyraNestedAppSlotErrorV1 | null>(null);
  const [retrySerial, setRetrySerial] = useState(0);
  const identity = useMemo(() => nestedSlotIdentity(child), [child]);

  useEffect(() => {
    let disposed = false;
    setError(null);
    const open = async (): Promise<void> => {
      const request = childRef.current;
      const opened = isWorkspaceTabDescriptor(request)
        ? await slots.restore(slotId, request)
        : await slots.create(slotId, request);
      if (!opened.ok) {
        if (!disposed) {
          setError(opened.error);
        }
        return;
      }
      descriptorCallbackRef.current?.(opened.value);
      const container = childContainerRef.current;
      if (container === null) {
        return;
      }
      const mounted = await slots.mount(slotId, container);
      if (!mounted.ok && !disposed) {
        setError(mounted.error);
      }
    };
    void open().catch((cause: unknown) => {
      if (!disposed) {
        setError({
          code: "lifecycle-failed",
          message: cause instanceof Error ? cause.message : String(cause),
          repairable: true,
          appId: childRef.current.appId,
          ...(childRef.current.appVersion === undefined
            ? {}
            : { appVersion: childRef.current.appVersion }),
          instanceId: childRef.current.instanceId
        });
      }
    });

    return () => {
      disposed = true;
      void slots.close(slotId).then((closed) => {
        if (closed.ok && closed.value !== null) {
          descriptorCallbackRef.current?.(closed.value);
        }
      }).catch(() => {
        // Parent close is the authoritative cleanup path. A slot
        // implementation must return structured failures, but defensive
        // containment here avoids an unhandled rejection during React teardown.
      });
    };
  }, [identity, retrySerial, slotId, slots]);

  const retry = (): void => {
    setRetrySerial((value) => value + 1);
  };

  return { childContainerRef, error, retry };
};
