import { useEffect, useState } from "react";
import type { HostRegistrationV1, JsonValue, LyraHostApiV1 } from "@lyra/app-runtime";

export type FirstPartyPresentationV1 = {
  readonly locale: string;
  readonly themeId: string;
  readonly themeTone: "light" | "dark";
};

const PRESENTATION_COMMAND = "lyra.core.presentation.read";
const LOCALE_CHANGED_EVENT = "lyra.core.locale-changed";
const THEME_CHANGED_EVENT = "lyra.core.theme-changed";

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const defaultPresentation = (): FirstPartyPresentationV1 => ({
  locale: typeof document !== "undefined" && document.documentElement.lang.trim().length > 0
    ? document.documentElement.lang
    : typeof navigator !== "undefined" && navigator.language.trim().length > 0
      ? navigator.language
      : "en-US",
  themeId: "system",
  themeTone: typeof document !== "undefined"
    && document.documentElement.dataset.lyraThemeTone === "dark"
    ? "dark"
    : "light"
});

const mergePresentation = (
  current: FirstPartyPresentationV1,
  value: JsonValue
): FirstPartyPresentationV1 => {
  if (!isRecord(value)) {
    return current;
  }
  const locale = typeof value.locale === "string" && value.locale.trim().length > 0
    ? value.locale
    : current.locale;
  const themeId = typeof value.themeId === "string" && value.themeId.trim().length > 0
    ? value.themeId
    : current.themeId;
  const themeTone = value.themeTone === "dark" || value.themeTone === "light"
    ? value.themeTone
    : current.themeTone;
  return { locale, themeId, themeTone };
};

export const useFirstPartyPresentation = (host: LyraHostApiV1): FirstPartyPresentationV1 => {
  const [presentation, setPresentation] = useState<FirstPartyPresentationV1>(defaultPresentation);
  useEffect(() => {
    let disposed = false;
    const update = (value: JsonValue): void => {
      if (!disposed) {
        setPresentation((current) => mergePresentation(current, value));
      }
    };
    const registrations: HostRegistrationV1[] = [];
    const subscribedEvents = new Set<string>();
    const subscribe = (): void => {
      for (const eventId of [LOCALE_CHANGED_EVENT, THEME_CHANGED_EVENT]) {
        if (subscribedEvents.has(eventId)) {
          continue;
        }
        try {
          registrations.push(host.subscribeEvent(eventId, async (value) => update(value)));
          subscribedEvents.add(eventId);
        } catch {
          // Core may register its events later in the same React effect flush.
          // A single microtask retry below closes that ordering window; older
          // compatibility hosts keep the deterministic DOM-derived fallback.
        }
      }
    };
    const read = (): Promise<void> => host.executeCommand(PRESENTATION_COMMAND, {})
      .then(update)
      .catch(() => undefined);
    subscribe();
    void read();
    queueMicrotask(() => {
      if (!disposed) {
        subscribe();
        void read();
      }
    });
    return () => {
      disposed = true;
      for (const registration of registrations) {
        registration.dispose();
      }
    };
  }, [host]);
  return presentation;
};
