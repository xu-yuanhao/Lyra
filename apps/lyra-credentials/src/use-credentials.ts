import { useCallback, useEffect, useMemo, useState } from "react";

import {
  useFirstPartyWorkbenchChrome,
  type createFirstPartyAppModule,
  type FirstPartySurfaceProps
} from "@lyra/first-party-app-kit";

import { resolveMessages } from "./l10n/resolve";
import { parseCredentialsSnapshot } from "./parse";
import type {
  CredentialsMessages,
  CredentialsSection,
  CredentialsSnapshot,
  CredentialSession,
  StoredCredential
} from "./types";

export const COMMANDS = {
  read: "lyra.core.credentials.read",
  deleteCredential: "lyra.core.credentials.delete",
  copyCredential: "lyra.core.credentials.copy",
  fillCredential: "lyra.core.credentials.fill",
  clearSite: "lyra.core.credentials.clear-site",
  navigate: "lyra.core.navigate"
} as const;
const CREDENTIALS_CHANGED_EVENT = "lyra.core.credentials-changed";
const OWNER_ID = "lyra.credentials";
export const SECTION_COMMANDS: Readonly<Record<CredentialsSection, string>> = {
  sessions: "lyra.credentials.show-sessions",
  review: "lyra.credentials.show-review",
  credentials: "lyra.credentials.show-passwords"
};


const normalize = (value: string): string => value.trim().toLocaleLowerCase();

const SECTIONS: readonly CredentialsSection[] = ["sessions", "review", "credentials"];
const SECTION_LABELS: Readonly<
  Record<CredentialsSection, (labels: CredentialsMessages) => string>
> = {
  sessions: (labels) => labels.sessionsTab,
  review: (labels) => labels.reviewTab,
  credentials: (labels) => labels.credentialsTab
};

/**
 * The address band owns the list switch, so its buttons must reach the mounted
 * surface without a second Core round trip. One Logins page is mounted at a
 * time; a broadcast keeps every listener consistent if that changes.
 */
const sectionStore = (() => {
  let section: CredentialsSection = "sessions";
  const listeners = new Set<() => void>();
  return {
    read: (): CredentialsSection => section,
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: (next: CredentialsSection): void => {
      if (next === section) return;
      section = next;
      for (const listener of listeners) listener();
    }
  };
})();

const sectionCommandHandler = (section: CredentialsSection) =>
  (): null => {
    sectionStore.set(section);
    return null;
  };

export const credentialCommandHandlers: NonNullable<Parameters<typeof createFirstPartyAppModule>[0]["commandHandlers"]> = {
  "lyra.credentials.refresh": (host) => host.executeCommand(COMMANDS.read, {}),
  [SECTION_COMMANDS.sessions]: sectionCommandHandler("sessions"),
  [SECTION_COMMANDS.review]: sectionCommandHandler("review"),
  [SECTION_COMMANDS.credentials]: sectionCommandHandler("credentials")
};

const sessionSearchText = (session: CredentialSession): string =>
  normalize([
    session.hostname,
    session.origin,
    session.title,
    session.address,
    session.accountHint,
    session.authMethod.label,
    session.authMethod.providerDomain,
    session.notes
  ].filter(Boolean).join(" "));

const credentialSearchText = (credential: StoredCredential): string =>
  normalize([
    credential.hostname,
    credential.origin,
    credential.username,
    credential.usernameLabel,
    credential.authMethod.label,
    credential.authMethod.providerDomain
  ].filter(Boolean).join(" "));

export const useCredentials = ({
  host,
  presentation
}: FirstPartySurfaceProps) => {
  const labels = useMemo(
    () => resolveMessages(presentation.locale),
    [presentation.locale]
  );
  const [snapshot, setSnapshot] = useState<CredentialsSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [section, setSection] = useState<CredentialsSection>(sectionStore.read);

  useEffect(() => sectionStore.subscribe(() => setSection(sectionStore.read())), []);

  const refresh = useCallback(async () => {
    try {
      setSnapshot(parseCredentialsSnapshot(await host.executeCommand(COMMANDS.read, {})));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [host]);

  useEffect(() => {
    void refresh();
    try {
      const subscription = host.subscribeEvent(CREDENTIALS_CHANGED_EVENT, async () => refresh());
      return () => subscription.dispose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return undefined;
    }
  }, [host, refresh]);

  const sessions = snapshot?.sessions ?? [];
  const credentials = snapshot?.credentials ?? [];
  const filteredSessions = useMemo(() => {
    const text = normalize(query);
    if (text.length === 0) return sessions;
    return sessions.filter((session) => sessionSearchText(session).includes(text));
  }, [query, sessions]);
  const filteredReviewSessions = useMemo(() => {
    const reviewSessions = sessions.filter((session) => session.authMethodSource !== "manual");
    const text = normalize(query);
    if (text.length === 0) return reviewSessions;
    return reviewSessions.filter((session) => sessionSearchText(session).includes(text));
  }, [query, sessions]);
  const filteredCredentials = useMemo(() => {
    const text = normalize(query);
    if (text.length === 0) return credentials;
    return credentials.filter((credential) => credentialSearchText(credential).includes(text));
  }, [credentials, query]);

  const run = useCallback(async (key: string, work: () => Promise<unknown>) => {
    setBusyKey(key);
    try {
      await work();
      await refresh();
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusyKey(null);
    }
  }, [refresh]);

  const buildChrome = useCallback(() => ({
    toolbarContext: {
      ariaLabel: labels.sectionsLabel,
      actions: SECTIONS.map((id, index) => ({
        id: `show-${id}`,
        label: SECTION_LABELS[id](labels),
        commandId: SECTION_COMMANDS[id],
        order: index,
        display: "text" as const,
        active: id === section
      }))
    }
  }), [labels, section]);

  useFirstPartyWorkbenchChrome(OWNER_ID, buildChrome, [buildChrome]);

  const formatTime = (value: string | undefined): string => {
    if (value === undefined || value.trim().length === 0) return "";
    const timestamp = Date.parse(value);
    return Number.isNaN(timestamp) ? value : new Intl.DateTimeFormat(presentation.locale, {
      month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit"
    }).format(timestamp);
  };
  const openSite = (address: string, title: string) => {
    void host.executeCommand(COMMANDS.navigate, { address, title });
  };
  const toSessionRow = (session: CredentialSession) => ({
    id: session.id,
    hostname: session.hostname,
    faviconUrl: session.faviconUrl,
    methodKind: session.authMethod.kind,
    onOpenSite: () => openSite(session.address ?? session.origin, session.title ?? session.hostname),
    onLogout: () => {
      void run(`session:${session.id}`, () => host.executeCommand(COMMANDS.clearSite, { sessionId: session.id }));
    },
    timeLabel: formatTime(session.lastSeenAt),
    logoutDisabled: busyKey === `session:${session.id}`
  });
  return {
    labels, section, sessions: filteredSessions.map(toSessionRow),
    reviewSessions: filteredReviewSessions.map(toSessionRow),
    credentials: filteredCredentials.map((credential) => ({
      id: credential.id,
      hostname: credential.hostname,
      faviconUrl: credential.faviconUrl,
      methodKind: credential.authMethod.kind,
      onOpenSite: () => openSite(credential.origin, credential.hostname),
      timeLabel: formatTime(credential.updatedAt),
      fillDisabled: !credential.passwordAvailable || busyKey === `credential:${credential.id}`,
      copyDisabled: !credential.passwordAvailable,
      deleteDisabled: busyKey === `credential:${credential.id}`,
      onFill: () => {
        void run(`credential:${credential.id}`, () => host.executeCommand(COMMANDS.fillCredential, {
          credentialId: credential.id,
          reason: "user-fill"
        }));
      },
      onCopy: () => {
        void host.executeCommand(COMMANDS.copyCredential, {
          credentialId: credential.id,
          reason: "user-copy"
        }).catch((cause: unknown) => {
          setError(cause instanceof Error ? cause.message : String(cause));
        });
      },
      onDelete: () => {
        void run(`credential:${credential.id}`, () => host.executeCommand(COMMANDS.deleteCredential, {
          credentialId: credential.id
        }));
      }
    })),
    query, error, onQueryChange: setQuery
  };
};
