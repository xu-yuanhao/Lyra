import { createFirstPartyAppModule } from "@lyra/first-party-app-kit";

import { FilesSurface } from "./surface";
import { filesCommandHandlers } from "./use-files";

export { parseFilesModuleState } from "./parse";
export type { FilesModuleState } from "./types";

export const lyraAppModule = createFirstPartyAppModule({
  componentId: "lyra.files",
  version: __LYRA_APP_VERSION__,
  contributions: {
    commands: [
      { id: "lyra.files.refresh", title: "Refresh Files" },
      { id: "lyra.files.open-home", title: "Open Files home" }
    ],
    status: [
      { id: "lyra.files.status", title: "Files" }
    ]
  },
  commandHandlers: filesCommandHandlers,
  surfaces: {
    "file-manager": {
      title: "Files",
      description: "Browse, search, organize, and open workspace files.",
      component: FilesSurface
    }
  }
});

export default lyraAppModule;
