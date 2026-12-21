import type { LyraDesktopApi } from "../../../../../../shared/desktop-bridge";

export const createDismissScreenshotPreview = (
  desktopApi: LyraDesktopApi | null
): (() => void) => () => {
  void desktopApi?.screenshotPreview.dismiss().catch(() => undefined);
};
