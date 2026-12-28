import type { SiteLocale } from "./i18n";
export function preferredLanguage(header: string | null): SiteLocale {
  const preferences = (header ?? "")
    .split(",")
    .map((entry) => {
      const [tag, param] = entry
        .trim()
        .toLowerCase()
        .split(/\s*;\s*/);
      return {
        language: tag.split("-")[0],
        q: param ? Number(param.replace(/^q=/, "")) : 1,
      };
    })
    .filter((p) => p.q > 0 && p.q <= 1)
    .sort((a, b) => b.q - a.q);
  return preferences.find((p) => p.language === "zh" || p.language === "en")
    ?.language === "zh"
    ? "zh"
    : "en";
}
