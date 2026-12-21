import { useEffect, useState } from "react";
import { t } from "@workbench/i18n";
import { reportWorkbenchError } from "@renderer/ui/components";
import type { DetectedEditor, LyraDesktopApi } from "../../../../../../shared/desktop-bridge";
import { useProjects } from "../../../../settings-projects";
import { useSessionIdentityIcon } from "../../../../identity";

export const useProjectDirActions = (
  desktopApi: LyraDesktopApi | null, workingDir: string | null, canOpenProjectTree: boolean
) => {
  const icon = useSessionIdentityIcon(desktopApi, workingDir);
  const [editors, setEditors] = useState<DetectedEditor[]>([]);
  const { projects: knownProjects } = useProjects(desktopApi);

  useEffect(() => {
    if (!canOpenProjectTree || !desktopApi?.detectEditors) return;
    void desktopApi.detectEditors().then(setEditors).catch(() => undefined);
  }, [canOpenProjectTree, desktopApi]);

  const reveal = () => {
    if (workingDir) {
      void desktopApi?.revealInFolder(workingDir).catch((error: unknown) => {
        reportWorkbenchError(error, t("appStatus.revealPathFailed"));
      });
    }
  };
  const openEditor = (editorId: string) => {
    if (workingDir) {
      void desktopApi?.openInEditor({ editorId, path: workingDir }).catch((error: unknown) => {
        reportWorkbenchError(error, t("appStatus.openEditorFailed"));
      });
    }
  };

  return { icon, editors, knownProjects, reveal, openEditor };
};
