import { useEffect, useMemo } from "react";
import type { I18nKey } from "@workbench/i18n";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { useGlobalDialogModel } from "../global-dialog";

export const useBrowserModalOcclusion = (
  desktopApi: LyraDesktopApi | null,
  dialogOpen: boolean
): void => {
  const browserShell = desktopApi?.browserShell;
  useEffect(() => {
    void browserShell?.setModalOcclusion?.({ active: dialogOpen });
    if (!dialogOpen) return;
    return () => { void browserShell?.setModalOcclusion?.({ active: false }); };
  }, [browserShell, dialogOpen]);
};

export const useWorkbenchGlobalDialog = (desktopApi: LyraDesktopApi | null, t: (key: I18nKey) => string) => {
  const defaults = useMemo(() => ({
    copyActionLabel: t("dialog.copyAction"),
    copiedActionLabel: t("dialog.copiedAction")
  }), [t]);
  const dialog = useGlobalDialogModel(defaults);
  useBrowserModalOcclusion(desktopApi, dialog.state.isOpen);
  return dialog;
};
