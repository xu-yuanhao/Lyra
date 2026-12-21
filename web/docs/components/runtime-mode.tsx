"use client";

import { useRuntimeMode, type DocsLocaleMode } from "./use-runtime-mode";

export const RuntimeModeBridge = ({
  routeLocale
}: {
  readonly routeLocale: DocsLocaleMode;
}) => {
  const mode = useRuntimeMode(routeLocale);
  if (mode === null) return null;
  const { state, labels, updateLocale, updateTheme } = mode;

  return (
    <aside className="lyra-docs-standalone-controls" aria-label="docs-standalone-controls">
      <div className="lyra-docs-control-row">
        <span>{labels.language}</span>
        <button
          type="button"
          className={state.locale === "zh-CN" ? "is-active" : ""}
          onClick={() => updateLocale("zh-CN")}
        >
          {labels.zh}
        </button>
        <button
          type="button"
          className={state.locale === "en-US" ? "is-active" : ""}
          onClick={() => updateLocale("en-US")}
        >
          {labels.en}
        </button>
      </div>
      <div className="lyra-docs-control-row">
        <span>{labels.theme}</span>
        <button
          type="button"
          className={state.theme === "dark" ? "is-active" : ""}
          onClick={() => updateTheme("dark")}
        >
          {labels.dark}
        </button>
        <button
          type="button"
          className={state.theme === "light" ? "is-active" : ""}
          onClick={() => updateTheme("light")}
        >
          {labels.light}
        </button>
      </div>
    </aside>
  );
};
