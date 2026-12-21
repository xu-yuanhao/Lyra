import { useCallback, useEffect, useState } from "react";
import { getDictionary, isSiteLocale, type SiteLocale } from "./i18n";
import type { SiteTheme } from "./site-preferences";

export function useSitePreferences(routeLocale: SiteLocale) {
  const [locale, setLocale] = useState(routeLocale);
  const copy = getDictionary(locale);
  const [theme, setTheme] = useState<SiteTheme | null>(null);

  useEffect(() => {
    const current =
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    setTheme(current);
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";
  }, [locale]);

  useEffect(() => {
    const navigate = () => {
      const language = location.pathname.split("/")[1];
      if (isSiteLocale(language)) setLocale(language);
    };
    window.addEventListener("popstate", navigate);
    return () => window.removeEventListener("popstate", navigate);
  }, []);

  const handleThemeChange = useCallback((nextTheme: SiteTheme) => {
    document.documentElement.dataset.theme = nextTheme;
    document.documentElement.style.colorScheme = nextTheme;
    localStorage.setItem("lyra-site-theme", nextTheme);
    setTheme(nextTheme);
  }, []);

  const handleLocaleChange = useCallback(
    (nextLocale: SiteLocale) => {
      setLocale(nextLocale);
      // A language preference is not a new workspace. Keep the iframe, tabs,
      // panel geometry, scroll boundary and film clock mounted.
      window.history.replaceState(window.history.state, "", `/${nextLocale}${window.location.search}${window.location.hash}`);
      document.title = getDictionary(nextLocale).metadata.title;
    },
    []
  );

  return { locale, copy, theme, handleThemeChange, handleLocaleChange };
}
