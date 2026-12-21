import { createFirstPartyAppModule, type FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { DownloadsEmbeddedChrome } from "./surface";
import { downloadCommandHandlers, useDownloads } from "./use-downloads";

export { parseDownloadsSnapshot } from "./parse";
export type { DownloadsSnapshot } from "./types";

const DownloadsSurface = (props: FirstPartySurfaceProps) => {
  const model = useDownloads(props);
  return <DownloadsEmbeddedChrome {...model} />;
};

export const lyraAppModule = createFirstPartyAppModule({
  componentId: "lyra.downloads",
  version: __LYRA_APP_VERSION__,
  contributions: {
    commands: [
      { id: "lyra.downloads.refresh", title: "Refresh downloads" },
      { id: "lyra.downloads.pause-all", title: "Pause all downloads" },
      { id: "lyra.downloads.resume-all", title: "Resume all downloads" }
    ],
    status: [
      { id: "lyra.downloads.status", title: "Downloads" }
    ]
  },
  commandHandlers: downloadCommandHandlers,
  surfaces: {
    downloads: {
      title: "Downloads",
      description: "Manage queued, active, paused, and completed downloads.",
      component: DownloadsSurface
    }
  }
});
export default lyraAppModule;
