import { useEffect, useState } from "react";
import { useWorkbenchTabScopeId } from "../shell/titlebar-context";
import {
  createWorkspaceAppInstance,
  isWorkspaceAppModuleSurfaceReady,
  readWorkspaceAppVersionState,
  type WorkspaceAppInstanceHandle
} from "../workspace-apps";
import {
  LOGIN_MANAGER_APP_ID,
  LOGIN_MANAGER_INSTANCE_ID
} from "./service";

const CREDENTIALS_COMPONENT_ID = "lyra.credentials";

export const useLoginManagerInstance = () => {
  const version = readWorkspaceAppVersionState(CREDENTIALS_COMPONENT_ID).active;
  const ready = isWorkspaceAppModuleSurfaceReady(CREDENTIALS_COMPONENT_ID, version);
  const hostTabId = useWorkbenchTabScopeId();
  const [instanceReady, setInstanceReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ready) {
      setInstanceReady(false);
      setError(null);
      return undefined;
    }
    let cancelled = false;
    let handle: WorkspaceAppInstanceHandle | undefined;
    void createWorkspaceAppInstance({
      appId: LOGIN_MANAGER_APP_ID,
      componentId: CREDENTIALS_COMPONENT_ID,
      instanceId: LOGIN_MANAGER_INSTANCE_ID,
      route: "/",
      ...(hostTabId === null ? {} : { hostTabId })
    }).then((created) => {
      if (cancelled) {
        void created.close();
        return;
      }
      handle = created;
      setError(null);
      setInstanceReady(true);
    }).catch((cause: unknown) => {
      if (!cancelled) {
        setError(cause instanceof Error ? cause.message : String(cause));
        setInstanceReady(false);
      }
    });
    return () => {
      cancelled = true;
      setInstanceReady(false);
      setError(null);
      void handle?.close().catch((closeError: unknown) => {
        console.error("[lyra-credentials] failed to close settings surface", closeError);
      });
    };
  }, [ready, version, hostTabId]);

  return { instanceId: LOGIN_MANAGER_INSTANCE_ID, ready, instanceReady, error };
};
