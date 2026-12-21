import { useEffect, useRef, useState } from "react";
import {
  mountWorkspaceAppInstance,
  unmountWorkspaceAppInstance
} from "../workspace-apps";

export const useDynamicWorkspaceApp = (instanceId: string) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      return undefined;
    }
    let disposed = false;
    void mountWorkspaceAppInstance(instanceId, container)
      .then(() => {
        if (disposed) {
          void unmountWorkspaceAppInstance(instanceId);
        }
      })
      .catch((mountError: unknown) => {
        if (!disposed) {
          setError(mountError instanceof Error ? mountError.message : String(mountError));
        }
      });
    return () => {
      disposed = true;
      void unmountWorkspaceAppInstance(instanceId).catch((unmountError: unknown) => {
        console.error("[lyra-workspace-apps] failed to unmount app surface", unmountError);
      });
    };
  }, [instanceId]);

  return { containerRef, error };
};
