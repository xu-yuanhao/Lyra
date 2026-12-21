import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { sqliteTitleFromPath } from "../../../shared/sqlite-documents";
import { SqliteViewerView } from "./view";
import { useSqlitePreview } from "./use-sqlite-preview";

export const SqliteViewerSurface = ({
  desktopApi, filePath, title
}: {
  readonly desktopApi: LyraDesktopApi | null;
  readonly filePath: string;
  readonly title?: string;
}) => {
  const preview = useSqlitePreview(desktopApi, filePath);
  return <SqliteViewerView heading={title ?? sqliteTitleFromPath(filePath)} {...preview} />;
};
