import { createFirstPartyAppModule, type FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { CredentialsEmbeddedChrome } from "./surface";
import { credentialCommandHandlers, SECTION_COMMANDS, useCredentials } from "./use-credentials";

export { parseCredentialsSnapshot } from "./parse";
export type { CredentialsSnapshot } from "./types";

const CredentialsSurface = (props: FirstPartySurfaceProps) => {
  const model = useCredentials(props);
  return <CredentialsEmbeddedChrome {...model} />;
};

export const lyraAppModule = createFirstPartyAppModule({
  componentId: "lyra.credentials",
  version: __LYRA_APP_VERSION__,
  contributions: {
    commands: [
      { id: "lyra.credentials.refresh", title: "Refresh logins" },
      { id: SECTION_COMMANDS.sessions, title: "Show login sessions" },
      { id: SECTION_COMMANDS.review, title: "Show login sessions to review" },
      { id: SECTION_COMMANDS.credentials, title: "Show saved passwords" }
    ],
    settings: [
      { id: "lyra.credentials.settings", title: "Logins", route: "/credentials" }
    ],
    status: [
      { id: "lyra.credentials.status", title: "Logins" }
    ]
  },
  commandHandlers: credentialCommandHandlers,
  surfaces: {
    "login-manager": {
      title: "Logins",
      description: "Review locally encrypted captured sign-in data.",
      component: CredentialsSurface
    }
  }
});
export default lyraAppModule;
