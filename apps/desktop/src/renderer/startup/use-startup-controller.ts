import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import type {
  AuthLocalePreference,
  AuthLocalIdentity,
  AuthSnapshot
} from "../../shared/auth";
import type {
  OfficialLanguagePackCatalogEntry
} from "../../shared/language-packs";
import type { WorkbenchThemeId } from "@workbench/theme";
import {
  createTranslator,
  useWorkbenchLocaleSnapshot
} from "@workbench/i18n";
import type { LyraDesktopApi } from "../../shared/desktop-bridge";
import { writeClipboardText } from "../../shared/clipboard";
import {
  hasCompletedLocalStartup,
  markLocalStartupComplete,
  persistStartupPreferences,
  readStoredStartupTheme
} from "./startup-preferences";
import { useStartupLanguage, useStartupLocaleSelection } from "./use-startup-language";
import {
  hasAcceptedCurrentLegalDocuments,
  recordLegalAcceptance
} from "./startup-legal";
import { dismissLyraBootstrapScreen } from "./bootstrap-screen";
import {
  useStartupTheme,
  type StartupAudioState
} from "./use-startup-theme";

const TERMS_URL = "https://lyra.ltd/legal/terms";
const PRIVACY_URL = "https://lyra.ltd/legal/privacy";

const sameLocalePreference = (
  left: AuthLocalePreference,
  right: AuthLocalePreference
): boolean => left.mode === right.mode
  && (left.mode !== "explicit" || right.mode !== "explicit" || left.locale === right.locale);

export type StartupGateProps = {
  readonly desktopApi?: LyraDesktopApi | null;
  readonly onReady: () => void;
};

type StartupView =
  | "loading"
  | "legal"
  | "landing"
  | "authenticating"
  | "welcome-signup"
  | "welcome-login"
  | "language"
  | "theme";

type LocaleChoice = {
  readonly id: string;
  readonly label: string;
  readonly preference: AuthLocalePreference;
};

type StartupHoverIntent =
  | "default"
  | "terms"
  | "privacy"
  | "local"
  | "login"
  | "signup"
  | "tagline"
  | "audio"
  | "logo"
  | "brand";

const isChinese = (locale: string): boolean => locale.toLowerCase().startsWith("zh");

const EASTER_EGG_COPY = {
  zh: "我好累，压力好大，很焦虑",
  en: "I'm so tired, under so much pressure, and really anxious."
} as const;

export const useStartupController = ({ desktopApi = null, onReady }: StartupGateProps) => {
  const { locale: activeLocale, revision: localeRevision } = useWorkbenchLocaleSnapshot();
  const [startupLocale, setStartupLocale] = useState(activeLocale);
  const viewRef = useRef<StartupView>("loading");
  const [view, setViewState] = useState<StartupView>("loading");
  const setView = useCallback((nextView: StartupView): void => {
    viewRef.current = nextView;
    setViewState(nextView);
  }, []);
  const [localeChoice, setLocaleChoice] = useState<AuthLocalePreference>({ mode: "system" });
  const [resolvedLocale, setResolvedLocale] = useState("en-US");
  const displayLocale =
    view === "language" || view === "theme"
      ? localeChoice.mode === "explicit"
        ? localeChoice.locale
        : resolvedLocale
      : startupLocale;
  const translate = useMemo(
    () => createTranslator(displayLocale),
    [displayLocale, localeRevision]
  );
  const language = {
    login: translate("startup.action.login"),
    signup: translate("startup.action.signup"),
    local: translate("startup.action.local"),
    terms: translate("startup.action.terms"),
    privacy: translate("startup.action.privacy"),
    downloading: translate("startup.state.downloading"),
    browser: translate("startup.state.browser"),
    cancel: translate("startup.action.cancel"),
    back: translate("startup.action.back"),
    cancelHover: translate("startup.hover.cancel"),
    copyAuthUrl: translate("startup.action.copyAuthUrl"),
    copiedAuthUrl: translate("startup.state.copiedAuthUrl"),
    welcome: translate("startup.welcome.newUser"),
    welcomeBack: (name: string) => translate("startup.welcome.back", { name }),
    chooseLanguage: translate("startup.preference.chooseLanguage"),
    chooseTheme: translate("startup.preference.chooseTheme"),
    followSystem: translate("startup.preference.followSystem"),
    english: translate("startup.preference.english"),
    systemTheme: translate("startup.preference.systemTheme"),
    dark: translate("startup.preference.dark"),
    light: translate("startup.preference.light"),
    continue: translate("startup.action.continue"),
    configured: translate("startup.error.notConfigured"),
    authError: translate("startup.error.authFailed"),
    legalTitle: translate("startup.legal.title"),
    legalDescription: translate("startup.legal.description"),
    legalConsent: translate("startup.legal.consent")
  };
  const configuredErrorRef = useRef(language.configured);
  configuredErrorRef.current = language.configured;
  const startupCopy = {
    slogans: [
      translate("startup.slogan.primary"),
      translate("startup.slogan.possible"),
      translate("startup.slogan.agents"),
      translate("startup.slogan.anywhere")
    ],
    terms: translate("startup.hover.terms"),
    privacy: translate("startup.hover.privacy"),
    local: translate("startup.hover.local"),
    login: translate("startup.hover.login"),
    signup: translate("startup.hover.signup"),
    taglineHover: translate("startup.hover.tagline"),
    audioPlaying: translate("startup.hover.audioPlaying"),
    audioMuted: translate("startup.hover.audioMuted"),
    audioUnavailable: translate("startup.hover.audioUnavailable"),
    logo: translate("startup.hover.logo"),
    brand: translate("startup.hover.brand")
  };
  const [auth, setAuth] = useState<AuthSnapshot | null>(null);
  const [localIdentity, setLocalIdentity] = useState<AuthLocalIdentity | null>(null);
  const [authIntent, setAuthIntent] = useState<"login" | "signup" | "local">("login");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authorizationUrl, setAuthorizationUrl] = useState<string | null>(null);
  const [isAuthUrlHovered, setIsAuthUrlHovered] = useState(false);
  const [isAuthUrlCopied, setIsAuthUrlCopied] = useState(false);
  const [isCancelHovered, setIsCancelHovered] = useState(false);
  const [startupCatalog, setStartupCatalog] = useState<readonly OfficialLanguagePackCatalogEntry[]>([]);
  const [installedLocales, setInstalledLocales] = useState<readonly string[]>([]);
  const [installingLocale, setInstallingLocale] = useState<string | null>(null);
  const [languagePackError, setLanguagePackError] = useState<string | null>(null);
  const [theme, setTheme] = useState<WorkbenchThemeId>(readStoredStartupTheme);
  const [legalChecked, setLegalChecked] = useState(false);
  const [legalResumeView, setLegalResumeView] = useState<
    "landing" | "welcome-signup" | "ready"
  >("landing");
  const [hoverIntent, setHoverIntent] = useState<StartupHoverIntent>("default");
  const [sloganIndex, setSloganIndex] = useState(0);
  const [isEasterEggActive, setIsEasterEggActive] = useState(false);
  const logoClickCountRef = useRef(0);
  const isFinishingRef = useRef(false);
  const [audioState, setAudioState] = useState<StartupAudioState>({
    isEnabled: true,
    manuallyToggled: false,
    autoplayFailed: false
  });

  useStartupTheme(theme, desktopApi);

  useLayoutEffect(() => {
    if (view !== "loading") {
      dismissLyraBootstrapScreen();
    }
  }, [view]);

  useEffect(() => {
    if (hoverIntent !== "default" || startupCopy.slogans.length < 2) {
      return;
    }
    const timer = window.setInterval(() => {
      setSloganIndex((current) => (current + 1) % startupCopy.slogans.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [hoverIntent, startupCopy.slogans.length]);

  useLayoutEffect(() => {
    const windowMaterialMode = desktopApi?.appMeta.windowMaterialMode ?? "opaque";
    document.documentElement.dataset.lyraWindowMaterial = windowMaterialMode;
    document.documentElement.dataset.lyraMaterialEnabled =
      windowMaterialMode === "native" ? "true" : "false";
  }, [desktopApi]);

  const finish = useCallback(async (isLocal = false): Promise<void> => {
    if (isFinishingRef.current) {
      return;
    }
    isFinishingRef.current = true;
    setAuthError(null);
    try {
      const selectedLocale = localeChoice.mode === "explicit"
        ? localeChoice.locale
        : resolvedLocale;
      persistStartupPreferences({
        locale: selectedLocale,
        localePreference: localeChoice,
        theme
      });
      if (auth?.user !== null && auth?.user !== undefined) {
        const updateProfile = desktopApi?.auth?.updateProfile;
        if (updateProfile === undefined) {
          throw new Error("The Lyra authentication bridge is unavailable.");
        }
        const profile = await updateProfile({
          ...(localIdentity === null ? {} : { displayName: localIdentity.displayName }),
          localePreference: localeChoice,
          themePreference: theme,
          onboardingCompleted: true,
          onboardingVersion: 1
        });
        if (profile.onboardingCompleted !== true) {
          throw new Error("Lyra could not finish saving your onboarding preferences.");
        }
        setAuth((current) => current === null ? current : { ...current, profile });
      }
      if (isLocal) {
        markLocalStartupComplete();
      }
      onReady();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : String(error));
      setView("theme");
    } finally {
      isFinishingRef.current = false;
    }
  }, [auth?.user, desktopApi?.auth, localeChoice, localIdentity?.displayName, onReady, resolvedLocale, setView, theme]);

  const resolveLanguage = useStartupLanguage({ desktopApi, setView, setResolvedLocale, setStartupCatalog, setInstalledLocales, setStartupLocale });

  useEffect(() => {
    let active = true;
    void (async () => {
      await resolveLanguage();
      const [snapshot, identity] = await Promise.all([
        desktopApi?.auth?.getSession() ?? Promise.resolve({
          configured: false,
          user: null,
          profile: null
        }),
        desktopApi?.auth?.getLocalIdentity?.() ?? Promise.resolve({
          displayName: "Lyra",
          registered: false
        })
      ]);
      if (!active) return;
      setLocalIdentity(identity);
      setAuth(snapshot);
      if (snapshot.configured === false) {
        setAuthError(configuredErrorRef.current);
      }
      if (snapshot.user !== null && snapshot.profile?.onboardingCompleted !== true) {
        setAuthIntent("signup");
        if (snapshot.profile?.localePreference !== undefined) {
          setLocaleChoice(snapshot.profile.localePreference);
        }
        setTheme((snapshot.profile?.themePreference as WorkbenchThemeId | undefined) ?? "lyra-system");
        if (!hasAcceptedCurrentLegalDocuments()) {
          setLegalResumeView("welcome-signup");
          setView("legal");
          return;
        }
        setView("welcome-signup");
        return;
      }
      if (snapshot.user !== null || hasCompletedLocalStartup()) {
        if (!hasAcceptedCurrentLegalDocuments()) {
          setLegalResumeView("ready");
          setView("legal");
          return;
        }
        onReady();
        return;
      }
      if (!hasAcceptedCurrentLegalDocuments()) {
        setLegalResumeView("landing");
        setView("legal");
        return;
      }
      setView("landing");
    })().catch((error: unknown) => {
      if (!active) return;
      setAuthError(error instanceof Error ? error.message : String(error));
      setView("landing");
    });
    return () => {
      active = false;
    };
  }, [desktopApi, onReady, resolveLanguage, setView]);

  useEffect(() => {
    const unsubscribe = desktopApi?.auth?.onChanged((snapshot) => {
      setAuth(snapshot);
      if (isFinishingRef.current) {
        return;
      }
      if (snapshot.user === null) {
        if (snapshot.error !== undefined) {
          setAuthError(snapshot.error);
        }
        return;
      }
      if (viewRef.current === "language" || viewRef.current === "theme") {
        return;
      }
      setAuthError(null);
      setView(snapshot.profile?.onboardingCompleted === true ? "welcome-login" : "welcome-signup");
      setTheme((snapshot.profile?.themePreference as WorkbenchThemeId | undefined) ?? "lyra-system");
    });
    return unsubscribe;
  }, [desktopApi]);

  const startLogin = async (intent: "login" | "signup"): Promise<void> => {
    setAuthIntent(intent);
    setAuthError(null);
    setAuthorizationUrl(null);
    setIsAuthUrlCopied(false);
    setView("authenticating");
    try {
      if (desktopApi?.auth === undefined) {
        throw new Error("The Lyra authentication bridge is unavailable.");
      }
      const result = await desktopApi.auth.startGoogleLogin();
      setAuthorizationUrl(result.authorizationUrl);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : String(error));
      setView("landing");
    }
  };

  const cancelAuth = (): void => {
    setAuthorizationUrl(null);
    setIsAuthUrlHovered(false);
    setIsAuthUrlCopied(false);
    setIsCancelHovered(false);
    setAuthError(null);
    setView("landing");
  };

  const copyAuthorizationUrl = async (): Promise<void> => {
    if (authorizationUrl === null) {
      return;
    }
    if (await writeClipboardText(authorizationUrl)) {
      setIsAuthUrlCopied(true);
      window.setTimeout(() => setIsAuthUrlCopied(false), 1800);
    }
  };

  const localeChoices = useMemo<readonly LocaleChoice[]>(() => {
    const choices: LocaleChoice[] = [
      { id: "system", label: language.followSystem, preference: { mode: "system" } },
      { id: "en-US", label: language.english, preference: { mode: "explicit", locale: "en-US" } }
    ];
    const seen = new Set(choices.map((choice) => choice.id));
    for (const pack of startupCatalog) {
      if (seen.has(pack.locale)) {
        continue;
      }
      choices.push({
        id: pack.locale,
        label: pack.nativeName,
        preference: { mode: "explicit", locale: pack.locale }
      });
      seen.add(pack.locale);
    }
    for (const locale of installedLocales) {
      if (seen.has(locale)) {
        continue;
      }
      choices.push({
        id: locale,
        label: locale,
        preference: { mode: "explicit", locale }
      });
    }
    return choices;
  }, [installedLocales, language.english, language.followSystem, startupCatalog]);

  const selectLocaleChoice = useStartupLocaleSelection({ desktopApi, installedLocales, resolvedLocale, setLanguagePackError, setInstallingLocale, setInstalledLocales, setLocaleChoice, setStartupLocale });

  const openLegal = (url: string): void => {
    void desktopApi?.openExternal(url);
  };
  const openTerms = (): void => openLegal(TERMS_URL);
  const openPrivacy = (): void => openLegal(PRIVACY_URL);
  const startLocalFlow = (): void => {
    setAuthIntent("local");
    setView("language");
  };
  const continueFromWelcome = (): void => {
    setView(view === "welcome-signup" ? "language" : "theme");
  };
  const goBackFromLanguage = (): void => {
    setView(authIntent === "local" ? "landing" : "welcome-signup");
  };
  const continueFromLanguage = (): void => {
    setView("theme");
  };
  const goBackFromTheme = (): void => {
    setView(authIntent === "login" ? "welcome-login" : "language");
  };
  const completeThemeStep = (): void => {
    void finish(authIntent === "local");
  };

  const acceptLegalDocuments = (): void => {
    if (!legalChecked) {
      return;
    }
    recordLegalAcceptance();
    setLegalChecked(false);
    if (legalResumeView === "ready") {
      onReady();
      return;
    }
    setView(legalResumeView);
  };

  const tagline = (() => {
    if (isEasterEggActive) {
      return isChinese(activeLocale) ? EASTER_EGG_COPY.zh : EASTER_EGG_COPY.en;
    }
    switch (hoverIntent) {
      case "terms":
        return startupCopy.terms;
      case "privacy":
        return startupCopy.privacy;
      case "local":
        return startupCopy.local;
      case "login":
        return localIdentity?.registered
          ? translate("startup.hover.loginKnown", {
              name: localIdentity.registeredDisplayName ?? localIdentity.displayName
            })
          : startupCopy.login;
      case "signup":
        return localIdentity?.registered
          ? translate("startup.hover.signupKnown", {
              name: localIdentity.registeredDisplayName ?? localIdentity.displayName
            })
          : startupCopy.signup;
      case "tagline":
        return startupCopy.taglineHover;
      case "audio":
        return audioState.isEnabled
          ? startupCopy.audioPlaying
          : audioState.manuallyToggled
            ? startupCopy.audioMuted
            : startupCopy.audioUnavailable;
      case "logo":
        return startupCopy.logo;
      case "brand":
        return startupCopy.brand;
      default:
        return startupCopy.slogans[sloganIndex] ?? startupCopy.slogans[0] ?? "";
    }
  })();

  const setHover = (intent: StartupHoverIntent): (() => void) => () => {
    if (isEasterEggActive) {
      return;
    }
    setHoverIntent(intent);
  };

  const handleLogoClick = (): void => {
    logoClickCountRef.current += 1;
    if (logoClickCountRef.current < 8) {
      return;
    }
    logoClickCountRef.current = 0;
    setIsEasterEggActive((active) => !active);
    setHoverIntent("default");
    setSloganIndex(0);
  };

  /*
   * The startup page is intentionally self-contained: the same audio control
   * survives the small auth screens while its state remains local to this gate.
   */
  const audioControlProps = {
    onHover: setHover("audio"),
    onLeave: setHover("default"),
    onStateChange: setAudioState
  };

  const localeChoiceRows = localeChoices.map((choice) => ({
    id: choice.id,
    label: installingLocale === choice.id ? language.downloading : choice.label,
    selected: sameLocalePreference(localeChoice, choice.preference),
    disabled: installingLocale !== null,
    onSelect: () => { void selectLocaleChoice(choice); }
  }));

  const themeChoices = ([
    { id: "lyra-system", label: language.systemTheme },
    { id: "lyra-dark", label: language.dark },
    { id: "lyra-light", label: language.light }
  ] as const).map((item) => ({
    ...item,
    selected: theme === item.id,
    onSelect: () => setTheme(item.id)
  }));

  const authUser = auth?.user ?? null;
  const welcomeName = authUser?.displayName?.trim() || authUser?.email?.split("@")[0] || "there";
  const welcomeHeading = view === "welcome-signup" ? language.welcome : language.welcomeBack(welcomeName);
  const landingError = authError
    ? (authError || (auth?.configured === false ? language.configured : language.authError))
    : null;

  return {
    view,
    language,
    audioControlProps,
    openTerms,
    openPrivacy,
    legalChecked,
    setLegalChecked,
    acceptLegalDocuments,
    copyAuthorizationUrl: () => { void copyAuthorizationUrl(); },
    setIsAuthUrlHovered,
    canCopyAuthorizationUrl: authorizationUrl !== null,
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
    canContinueFromLanguage: installingLocale === null,
    languagePackError,
    goBackFromTheme,
    themeChoices,
    completeThemeStep,
    setHover,
    handleLogoClick,
    tagline,
    startLoginAction: () => { void startLogin("login"); },
    startSignupAction: () => { void startLogin("signup"); },
    startLocalFlow,
    localIdentity
  };
};
