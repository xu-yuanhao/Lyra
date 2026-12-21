import {
  useEffect,
  useState,
  type ReactNode
} from "react";
import { LyraAppState } from "@lyra/first-party-app-kit";
import {
  Building2,
  Check,
  Copy,
  ExternalLink,
  Fingerprint,
  Globe,
  HelpCircle,
  KeyRound,
  Link2,
  LogOut,
  Mail,
  Search,
  ShieldAlert,
  Trash2
} from "@lyra/icons";

import type {
  AuthMethodKind,
  CredentialsMessages,
  CredentialsSection
} from "./types";

const methodIcon = (kind: AuthMethodKind, size = 14): ReactNode => {
  if (kind === "password") return <KeyRound size={size} />;
  if (kind === "passkey") return <Fingerprint size={size} />;
  if (kind === "oauth") return <Link2 size={size} />;
  if (kind === "sso") return <Building2 size={size} />;
  if (kind === "magic_link") return <Mail size={size} />;
  if (kind === "site_session") return <Globe size={size} />;
  return <HelpCircle size={size} />;
};

const SiteIcon = ({
  faviconUrl,
  fallback,
  size = 14
}: {
  readonly faviconUrl: string | undefined;
  readonly fallback: ReactNode;
  readonly size?: number;
}): ReactNode => {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [faviconUrl]);
  if (faviconUrl !== undefined && faviconUrl.trim().length > 0 && !failed) {
    return (
      <img
        src={faviconUrl}
        alt=""
        aria-hidden="true"
        className="lyra-login-manager-site-favicon"
        style={{ width: size, height: size }}
        onError={() => setFailed(true)}
      />
    );
  }
  return <>{fallback}</>;
};

const IconButton = ({
  label,
  tone,
  disabled,
  onClick,
  children
}: {
  readonly label: string;
  readonly tone?: "danger";
  readonly disabled?: boolean;
  readonly onClick: () => void;
  readonly children: ReactNode;
}): ReactNode => (
  <button
    type="button"
    className="lyra-ui-button lyra-ui-button-ghost lyra-ui-button-size-icon lyra-app-icon-button lyra-app-sidebar-row-action lyra-login-manager-row-action"
    aria-label={label}
    title={label}
    disabled={disabled}
    data-tone={tone ?? "default"}
    onClick={onClick}
  >
    {children}
  </button>
);

const ObjectRow = ({
  icon,
  title,
  meta,
  actions
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly meta: string;
  readonly actions: ReactNode;
}): ReactNode => (
  <div
    className="lyra-app-object-row lyra-app-sidebar-row lyra-login-manager-row lyra-login-manager-embedded-row"
    data-has-icon="true"
    data-has-actions="true"
  >
    <span className="lyra-app-object-row-icon" aria-hidden="true">{icon}</span>
    <span className="lyra-app-object-row-main">
      <span className="lyra-app-object-row-head">
        <span className="lyra-app-object-row-title">{title}</span>
        {meta.length > 0 ? (
          <span className="lyra-app-object-row-meta">{meta}</span>
        ) : null}
      </span>
    </span>
    <span
      className="lyra-app-object-row-actions"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {actions}
    </span>
  </div>
);

type CredentialsViewModel = ReturnType<typeof import("./use-credentials").useCredentials>;
type SessionRow = CredentialsViewModel["sessions"][number];
type CredentialRow = CredentialsViewModel["credentials"][number];

export const CredentialsEmbeddedChrome = ({
  labels,
  section,
  sessions,
  reviewSessions,
  credentials,
  query,
  error,
  onQueryChange
}: {
  readonly labels: CredentialsMessages;
  readonly section: CredentialsSection;
  readonly sessions: readonly SessionRow[];
  readonly reviewSessions: readonly SessionRow[];
  readonly credentials: readonly CredentialRow[];
  readonly query: string;
  readonly error: string | null;
  readonly onQueryChange: (value: string) => void;
}): ReactNode => {
  const sessionActions = (session: SessionRow): ReactNode => (
    <>
      <IconButton
        label={labels.openSite}
        onClick={session.onOpenSite}
      >
        <ExternalLink size={14} aria-hidden="true" />
      </IconButton>
      <IconButton
        label={labels.logoutSite}
        tone="danger"
        disabled={session.logoutDisabled}
        onClick={session.onLogout}
      >
        <LogOut size={14} aria-hidden="true" />
      </IconButton>
    </>
  );
  const credentialActions = (credential: CredentialRow): ReactNode => (
    <>
      <IconButton
        label={labels.openSite}
        onClick={credential.onOpenSite}
      >
        <ExternalLink size={14} aria-hidden="true" />
      </IconButton>
      <IconButton
        label={labels.fill}
        disabled={credential.fillDisabled}
        onClick={credential.onFill}
      >
        <Check size={14} aria-hidden="true" />
      </IconButton>
      <IconButton
        label={labels.copy}
        disabled={credential.copyDisabled}
        onClick={credential.onCopy}
      >
        <Copy size={14} aria-hidden="true" />
      </IconButton>
      <IconButton
        label={labels.deleteCredential}
        tone="danger"
        disabled={credential.deleteDisabled}
        onClick={credential.onDelete}
      >
        <Trash2 size={14} aria-hidden="true" />
      </IconButton>
    </>
  );

  return (
    <section
      className="lyra-login-manager lyra-login-manager-embedded"
      data-lyra-component="lyra.credentials"
      aria-label="credentials-surface"
    >
      {error === null ? null : (
        <p className="lyra-app-status-message lyra-app-status-message-error lyra-login-manager-error">
          <span className="lyra-app-status-message-icon" aria-hidden="true">
            <ShieldAlert size={14} />
          </span>
          <span className="lyra-app-status-message-content">{error}</span>
        </p>
      )}
      <form className="lyra-login-manager-embedded-toolbar" onSubmit={(event) => event.preventDefault()}>
        <div className="lyra-app-search-field lyra-login-manager-search">
          <span className="lyra-app-search-field-leading" aria-hidden="true">
            <Search size={15} />
          </span>
          <input
            className="lyra-ui-input lyra-app-search-field-input"
            aria-label={labels.searchPlaceholder}
            placeholder={labels.searchPlaceholder}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </div>
      </form>
      <div className="lyra-login-manager-embedded-list">
        {section === "sessions" ? (
          <section className="lyra-login-manager-section" aria-label={labels.sessionsTab}>
            {sessions.length === 0 ? (
              <LyraAppState kind="empty" title={labels.emptySessions} />
            ) : sessions.map((session) => (
              <ObjectRow
                key={session.id}
                icon={(
                  <SiteIcon
                    faviconUrl={session.faviconUrl}
                    fallback={methodIcon(session.methodKind)}
                  />
                )}
                title={session.hostname}
                meta={session.timeLabel}
                actions={sessionActions(session)}
              />
            ))}
          </section>
        ) : section === "review" ? (
          <section className="lyra-login-manager-section" aria-label={labels.reviewTab}>
            {reviewSessions.length === 0 ? (
              <LyraAppState kind="empty" title={labels.emptyReview} />
            ) : reviewSessions.map((session) => (
              <ObjectRow
                key={session.id}
                icon={(
                  <SiteIcon
                    faviconUrl={session.faviconUrl}
                    fallback={methodIcon(session.methodKind)}
                  />
                )}
                title={session.hostname}
                meta={session.timeLabel}
                actions={sessionActions(session)}
              />
            ))}
          </section>
        ) : (
          <section className="lyra-login-manager-section" aria-label={labels.credentialsTab}>
            {credentials.length === 0 ? (
              <LyraAppState kind="empty" title={labels.emptyCredentials} />
            ) : credentials.map((credential) => (
              <ObjectRow
                key={credential.id}
                icon={(
                  <SiteIcon
                    faviconUrl={credential.faviconUrl}
                    fallback={methodIcon(credential.methodKind)}
                  />
                )}
                title={credential.hostname}
                meta={credential.timeLabel}
                actions={credentialActions(credential)}
              />
            ))}
          </section>
        )}
      </div>
    </section>
  );
};
