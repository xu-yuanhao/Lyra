import { useEffect, useState } from "react";

import {
  createWorkspaceAppInstance,
  isWorkspaceAppModuleSurfaceReady,
  readWorkspaceAppVersionState,
  type WorkspaceAppInstanceHandle
} from "../workspace-apps";

const DOWNLOADS_APP_ID = "downloads";
const DOWNLOADS_COMPONENT_ID = "lyra.downloads";

export const downloadsInstanceIdForFileManager = (fileManagerInstanceId: string): string =>
  `downloads:${fileManagerInstanceId}`;

export const useDownloadsSlotInstance = (fileManagerInstanceId: string) => {
  const version = readWorkspaceAppVersionState(DOWNLOADS_COMPONENT_ID).active;
  const ready = isWorkspaceAppModuleSurfaceReady(DOWNLOADS_COMPONENT_ID, version);
  const instanceId = downloadsInstanceIdForFileManager(fileManagerInstanceId);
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
      appId: DOWNLOADS_APP_ID,
      componentId: DOWNLOADS_COMPONENT_ID,
      instanceId,
      route: "/"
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
        console.error("[lyra-downloads] failed to close files surface", closeError);
      });
    };
  }, [instanceId, ready, version]);

  return { instanceId, ready, instanceReady, error };
};
