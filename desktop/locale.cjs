const zh = require("./zh.json"),
  en = require("./en.json");
const locale = require("i18next").createInstance();
locale.init({
  resources: { zh: { translation: zh }, en: { translation: en } },
  lng: "zh",
  fallbackLng: "zh",
  initAsync: false,
  interpolation: { escapeValue: false },
});
const msg = (key) => locale.t(key);
const publicMessages = new Set([...Object.values(zh), ...Object.values(en)]);
const keys = new Map(Object.entries(zh).map(([k, v]) => [v, k]));
module.exports = {
  zh,
  locale,
  msg,
  publicMessages,
  localTitle: (value) => (keys.has(value) ? msg(keys.get(value)) : value),
};
