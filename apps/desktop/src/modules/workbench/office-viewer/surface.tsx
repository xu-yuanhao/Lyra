import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { useOfficePreview } from "./use-office-preview";
import { OfficePreviewView } from "./view";

export const OfficeViewerSurface = ({ desktopApi, filePath, title }: {
  readonly desktopApi: LyraDesktopApi | null;
  readonly filePath: string;
  readonly title: string;
}) => {
  const preview = useOfficePreview(desktopApi, filePath);
  return <OfficePreviewView title={title} {...preview} />;
};
