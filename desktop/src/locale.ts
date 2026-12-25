import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import zh from "../zh.json";
import en from "../en.json";
export type Key = keyof typeof zh;
type Language = "zh" | "en";
const resources = {
  zh: { translation: zh },
  en: { translation: en satisfies Record<Key, string> },
};
declare global {
  var languageBridge: {
    initial: Language;
    subscribe: (listener: (value: Language) => void) => void;
  };
}
function update(value: Language) {
  document.documentElement.lang = value === "zh" ? "zh-CN" : "en";
}
const lng = globalThis.languageBridge.initial;
update(lng);
void i18n.use(initReactI18next).init({
  resources,
  lng,
  fallbackLng: "zh",
  initAsync: false,
  interpolation: { escapeValue: false },
});
globalThis.languageBridge.subscribe((value) => {
  update(value);
  void i18n.changeLanguage(value);
});
export const useLocale = () => useTranslation().i18n.language;
export const msg = (key: Key, values?: Record<string, unknown>): string =>
  i18n.t(key, values ?? {});
const labels = new Map(
  Object.keys(zh).flatMap((k) =>
    [zh, en].map((dict) => [dict[k as Key], k as Key] as const),
  ),
);
export function localizedLabel(value: string) {
  const key = labels.get(value);
  return key ? msg(key) : value;
}
