import { useEffect, useRef, useState } from "react";
import type { AuthLocalIdentity, AuthUser } from "../../shared/auth";
import type { WorkbenchThemeId } from "@workbench/theme";
import { AppButton, AppShimmer } from "@renderer/ui/components";
import { AnimatedAsciiLogo, AnimatedStartupCopy, StartupFrame, StartupTagline } from "./startup-chrome";
import { useStartupController, type StartupGateProps } from "./use-startup-controller";

const StartupPreferenceTitle = ({ text }: { readonly text: string }) => {
  const viewportRef = useRef<HTMLHeadingElement>(null);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);

  useEffect(() => {
    const viewport = viewportRef.current;
    const measure = measureRef.current;
    if (viewport === null || measure === null) {
      return;
    }
    const updateOverflow = (): void => {
      setIsOverflowing(measure.getBoundingClientRect().width > viewport.clientWidth + 1);
    };
    updateOverflow();
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(updateOverflow);
    observer?.observe(viewport);
    observer?.observe(measure);
    return () => observer?.disconnect();
  }, [text]);

  return (
    <h1
      ref={viewportRef}
      className={`lyra-startup-preference-title${isOverflowing ? " is-overflowing" : ""}`}
    >
      <span key={text} className="lyra-startup-preference-title-track">
        <AnimatedStartupCopy text={text} measureRef={measureRef} />
        {isOverflowing ? <AnimatedStartupCopy text={text} ariaHidden /> : null}
      </span>
    </h1>
  );
};

const Avatar = ({ user, fallbackInitial }: { readonly user: AuthUser; readonly fallbackInitial: string }) => {
  const [failedUrl, setFailedUrl] = useState<string | undefined>();
  const avatarUrl = user.avatarUrl;
  if (avatarUrl === undefined || failedUrl === avatarUrl) {
    return (
      <span className="lyra-startup-avatar-fallback">
        {fallbackInitial}
      </span>
    );
  }
  return (
    <img
      className="lyra-startup-avatar"
      src={avatarUrl}
      alt=""
      onError={() => setFailedUrl(avatarUrl)}
    />
  );
};

const LocalIdentityAvatar = ({ identity }: { readonly identity: AuthLocalIdentity }) => {
  const [failedUrl, setFailedUrl] = useState<string | undefined>();
  const avatarUrl = identity.registeredAvatarUrl;
  if (avatarUrl === undefined || failedUrl === avatarUrl) {
    return (
      <span className="lyra-startup-login-avatar-fallback" aria-hidden="true">
        {(identity.registeredDisplayName ?? identity.displayName).slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      className="lyra-startup-login-avatar-image"
      src={avatarUrl}
      alt=""
      onError={() => setFailedUrl(avatarUrl)}
    />
  );
};

const ThemePreview = ({
  theme,
  selected,
  label,
  onSelect
}: {
  readonly theme: WorkbenchThemeId;
  readonly selected: boolean;
  readonly label: string;
  readonly onSelect: () => void;
}) => (
  <button
    type="button"
    className={`lyra-startup-theme-card${selected ? " is-selected" : ""}`}
    aria-pressed={selected}
    onClick={onSelect}
  >
    <span className={`lyra-startup-theme-preview lyra-startup-theme-preview-${theme.slice(5)}`}>
      <span className="lyra-startup-preview-bar" />
      <span className="lyra-startup-preview-body">
        <span className="lyra-startup-preview-sidebar" />
        <span className="lyra-startup-preview-content">
          <span />
          <span />
          <span />
        </span>
      </span>
    </span>
    <span className="lyra-startup-theme-card-label">
      {label}
      {selected ? <span aria-hidden="true">✓</span> : null}
    </span>
  </button>
);

export const StartupGate = (props: StartupGateProps) => {
  const model = useStartupController(props);
  return <StartupView model={model} />;
};

const StartupView = ({ model }: { readonly model: ReturnType<typeof useStartupController> }) => {
  const {
    view,
    language,
    audioControlProps,
    openTerms,
    openPrivacy,
    legalChecked,
    setLegalChecked,
    acceptLegalDocuments,
    copyAuthorizationUrl,
    setIsAuthUrlHovered,
    canCopyAuthorizationUrl,
    isCancelHovered,
    isAuthUrlCopied,
    isAuthUrlHovered,
    authError,
    landingError,
    cancelAuth,
    setIsCancelHovered,
    authUser,
    welcomeName,
    welcomeHeading,
    continueFromWelcome,
    goBackFromLanguage,
    continueFromLanguage,
    localeChoiceRows,
    canContinueFromLanguage,
    languagePackError,
    goBackFromTheme,
    themeChoices,
    completeThemeStep,
    setHover,
    handleLogoClick,
    tagline,
    startLoginAction,
    startSignupAction,
    startLocalFlow,
    localIdentity
  } = model;

  if (view === "loading") {
    return null;
  }

  if (view === "legal") {
    return (
      <StartupFrame {...audioControlProps}>
        <div className="lyra-startup-panel lyra-startup-legal-consent">
          <StartupPreferenceTitle text={language.legalTitle} />
          <p className="lyra-startup-legal-description">{language.legalDescription}</p>
          <div className="lyra-startup-legal lyra-startup-legal-links">
            <button type="button" onClick={openTerms}>
              {language.terms} ↗
            </button>
            <button type="button" onClick={openPrivacy}>
              {language.privacy} ↗
            </button>
          </div>
          <label className="lyra-startup-legal-check">
            <input
              type="checkbox"
              checked={legalChecked}
              onChange={(event) => setLegalChecked(event.currentTarget.checked)}
            />
            <span>{language.legalConsent}</span>
          </label>
          <AppButton
            variant="default"
            size="lg"
            disabled={!legalChecked}
            onClick={acceptLegalDocuments}
          >
            {language.continue}
          </AppButton>
        </div>
      </StartupFrame>
    );
  }

  if (view === "authenticating") {
    return (
      <StartupFrame {...audioControlProps}>
        <div className="lyra-startup-status">
          <button
            type="button"
            className="lyra-startup-auth-copy"
            onClick={copyAuthorizationUrl}
            onMouseEnter={() => setIsAuthUrlHovered(true)}
            onMouseLeave={() => setIsAuthUrlHovered(false)}
            disabled={!canCopyAuthorizationUrl}
          >
            <AppShimmer
              key={isCancelHovered ? "cancel" : isAuthUrlCopied ? "copied" : isAuthUrlHovered ? "copy" : "browser"}
              text={isCancelHovered
                ? language.cancelHover
                : isAuthUrlCopied
                  ? language.copiedAuthUrl
                  : isAuthUrlHovered
                    ? language.copyAuthUrl
                    : language.browser}
            />
          </button>
          {authError ? <p className="lyra-startup-error">{authError}</p> : null}
          <button
            type="button"
            className="lyra-startup-local lyra-startup-cancel"
            onClick={cancelAuth}
            onMouseEnter={() => setIsCancelHovered(true)}
            onMouseLeave={() => setIsCancelHovered(false)}
          >
            {language.cancel}
          </button>
        </div>
      </StartupFrame>
    );
  }

  if (view === "welcome-signup" || view === "welcome-login") {
    if (authUser === null) {
      return <StartupFrame {...audioControlProps}><div className="lyra-startup-status"><p>{language.authError}</p></div></StartupFrame>;
    }
    return (
      <StartupFrame {...audioControlProps}>
        <div className="lyra-startup-welcome">
          <Avatar user={authUser} fallbackInitial={welcomeName.slice(0, 1).toUpperCase()} />
          <h1>{welcomeHeading}</h1>
          <p>{authUser.email ?? "Google account"}</p>
          <AppButton variant="default" size="lg" onClick={continueFromWelcome}>{language.continue}</AppButton>
        </div>
      </StartupFrame>
    );
  }

  if (view === "language") {
    return (
      <StartupFrame {...audioControlProps}>
        <div className="lyra-startup-panel">
          <button className="lyra-startup-back" type="button" onClick={goBackFromLanguage}>
            <span aria-hidden="true">←</span> {language.back}
          </button>
          <StartupPreferenceTitle text={language.chooseLanguage} />
          <div className="lyra-startup-choice-list">
            {localeChoiceRows.map((choice) => (
              <button
                key={choice.id}
                type="button"
                className={`lyra-startup-choice${choice.selected ? " is-selected" : ""}`}
                disabled={choice.disabled}
                onClick={choice.onSelect}
              >
                <span>{choice.label}</span>
                {choice.selected ? <span aria-hidden="true">✓</span> : null}
              </button>
            ))}
          </div>
          <AppButton variant="default" size="lg" disabled={!canContinueFromLanguage} onClick={continueFromLanguage}>{language.continue}</AppButton>
          {languagePackError ? <p className="lyra-startup-error">{languagePackError}</p> : null}
        </div>
      </StartupFrame>
    );
  }

  if (view === "theme") {
    return (
      <StartupFrame {...audioControlProps}>
        <div className="lyra-startup-panel">
          <button className="lyra-startup-back" type="button" onClick={goBackFromTheme}>
            <span aria-hidden="true">←</span> {language.back}
          </button>
          <StartupPreferenceTitle text={language.chooseTheme} />
          <div className="lyra-startup-theme-grid">
            {themeChoices.map((choice) => (
              <ThemePreview
                key={choice.id}
                theme={choice.id}
                label={choice.label}
                selected={choice.selected}
                onSelect={choice.onSelect}
              />
            ))}
          </div>
          <AppButton variant="default" size="lg" onClick={completeThemeStep}>{language.continue}</AppButton>
          {authError ? <p className="lyra-startup-error">{authError}</p> : null}
        </div>
      </StartupFrame>
    );
  }

  return (
    <StartupFrame {...audioControlProps}>
      <div className="lyra-startup-hero">
        <div
          className="lyra-startup-logo-wrap"
          onMouseEnter={setHover("logo")}
          onMouseLeave={setHover("default")}
          onClick={handleLogoClick}
        >
          <AnimatedAsciiLogo />
        </div>
        <h1
          className="lyra-startup-brand"
          onMouseEnter={setHover("brand")}
          onMouseLeave={setHover("default")}
        >
          LYRA
        </h1>
        <StartupTagline
          text={tagline}
          onHover={setHover("tagline")}
          onLeave={setHover("default")}
        />
        <div className="lyra-startup-actions">
          <AppButton
            variant="default"
            size="lg"
            className="lyra-startup-login-button"
            onClick={startLoginAction}
            onMouseEnter={setHover("login")}
            onMouseLeave={setHover("default")}
          >
            {localIdentity?.registered ? (
              <span className="lyra-startup-login-avatar" aria-hidden="true">
                <LocalIdentityAvatar identity={localIdentity} />
              </span>
            ) : null}
            {language.login}
          </AppButton>
          <AppButton
            variant="secondary"
            size="lg"
            onClick={startSignupAction}
            onMouseEnter={setHover("signup")}
            onMouseLeave={setHover("default")}
          >
            {language.signup}
          </AppButton>
        </div>
        <button
          className="lyra-startup-local"
          type="button"
          onClick={startLocalFlow}
          onMouseEnter={setHover("local")}
          onMouseLeave={setHover("default")}
        >
          {language.local}
        </button>
        <div className="lyra-startup-legal">
          <button
            type="button"
            onClick={openTerms}
            onMouseEnter={setHover("terms")}
            onMouseLeave={setHover("default")}
          >
            {language.terms} ↗
          </button>
          <button
            type="button"
            onClick={openPrivacy}
            onMouseEnter={setHover("privacy")}
            onMouseLeave={setHover("default")}
          >
            {language.privacy} ↗
          </button>
        </div>
        {landingError ? <p className="lyra-startup-error">{landingError}</p> : null}
      </div>
    </StartupFrame>
  );
};
