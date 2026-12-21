import type { AuthLocalePreference } from "../../shared/auth";
import { useCallback, type Dispatch, type SetStateAction } from "react";
import { setWorkbenchLocale } from "@workbench/i18n";
import type { LyraDesktopApi } from "../../shared/desktop-bridge";
import type { InstalledLanguagePack, OfficialLanguagePackCatalogEntry } from "../../shared/language-packs";
import { resolveStartupRequestedLocale } from "./startup-preferences";
import { resolveStartupLocale } from "./startup-locale";

export const useStartupLanguage = ({ desktopApi, setView, setResolvedLocale, setStartupCatalog, setInstalledLocales, setStartupLocale }: {
  desktopApi: LyraDesktopApi | null;
  setView: (view: "loading") => void;
  setResolvedLocale: (locale: string) => void;
  setStartupCatalog: (packs: readonly OfficialLanguagePackCatalogEntry[]) => void;
  setInstalledLocales: Dispatch<SetStateAction<readonly string[]>>;
  setStartupLocale: (locale: string) => void;
}) => {
  return useCallback(async (): Promise<void> => {
    const api = desktopApi;
    if (api === null) {
      setResolvedLocale("en-US");
      setWorkbenchLocale("en-US");
      return;
    }
    setView("loading");
    let catalog: Awaited<ReturnType<typeof api.languagePacks.listCatalog>> = {
      packs: [],
      status: "unavailable"
    };
    try {
      catalog = await api.languagePacks.listCatalog();
    } catch {
      // English remains the startup fallback when the catalog is offline.
    }
    void api.languagePacks.checkForUpdates()
      .then((updated) => {
        setStartupCatalog(updated.packs);
      })
      .catch(() => undefined);
    setStartupCatalog(catalog.packs);
    let installed: readonly InstalledLanguagePack[] = [];
    try {
      installed = await api.languagePacks.listInstalled();
    } catch {
      installed = [];
    }
    setInstalledLocales(installed.map((pack) => pack.locale));
    const systemLocale = api.appMeta.locale ?? navigator.language;
    const result = await resolveStartupLocale({
      requestedLocale: resolveStartupRequestedLocale(systemLocale),
      installed,
      catalog,
      install: (locale) => api.languagePacks.install(locale)
    });
    setResolvedLocale(result.locale);
    if (result.downloadedLocale !== undefined) {
      const downloadedLocale = result.downloadedLocale;
      setInstalledLocales((current) => Array.from(new Set([...current, downloadedLocale])));
    }
    setStartupLocale(result.locale);
    setWorkbenchLocale(result.locale);
  }, [desktopApi, setView, setResolvedLocale, setStartupCatalog, setInstalledLocales, setStartupLocale]);
};

export const useStartupLocaleSelection = ({ desktopApi, installedLocales, resolvedLocale, setLanguagePackError, setInstallingLocale, setInstalledLocales, setLocaleChoice, setStartupLocale }: {
  desktopApi: LyraDesktopApi | null;
  installedLocales: readonly string[];
  resolvedLocale: string;
  setLanguagePackError: (error: string | null) => void;
  setInstallingLocale: (locale: string | null) => void;
  setInstalledLocales: Dispatch<SetStateAction<readonly string[]>>;
  setLocaleChoice: (preference: AuthLocalePreference) => void;
  setStartupLocale: (locale: string) => void;
}) => {
  return useCallback(async (choice: { readonly preference: AuthLocalePreference }): Promise<void> => {
    const nextLocale = choice.preference.mode === "explicit"
      ? choice.preference.locale
      : resolvedLocale;
    const requiresDownload = nextLocale !== "en-US" && installedLocales.includes(nextLocale) === false;
    setLanguagePackError(null);
    if (requiresDownload) {
      const languagePacks = desktopApi?.languagePacks;
      if (languagePacks === undefined) {
        setLanguagePackError("Language packs are unavailable.");
        return;
      }
      setInstallingLocale(nextLocale);
      try {
        await languagePacks.install(nextLocale);
        setInstalledLocales((current) => Array.from(new Set([...current, nextLocale])));
      } catch (error) {
        setLanguagePackError(error instanceof Error ? error.message : String(error));
        return;
      } finally {
        setInstallingLocale(null);
      }
    }
    setLocaleChoice(choice.preference);
    setStartupLocale(nextLocale);
    setWorkbenchLocale(nextLocale);
  }, [desktopApi, installedLocales, resolvedLocale, setLanguagePackError, setInstallingLocale, setInstalledLocales, setLocaleChoice, setStartupLocale]);
};
