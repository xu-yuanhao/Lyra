import { useCallback, useEffect, useRef, type RefObject } from "react";
import { t, formatMessage } from "@workbench/i18n";
import type { WorkbenchBrowserWebThemeSnapshot } from "../../../shared/desktop-bridge";
import { DEFAULT_WEB_THEME_SNAPSHOT } from "../../../shared/workbench-browser";
import type { TitlebarNavigationProps } from "./titlebar-navigation";

const readCssVar = (styles: CSSStyleDeclaration, name: string, fallback: string): string => {
  const value = styles.getPropertyValue(name).trim();
  return value.length > 0 ? value : fallback;
};

const readChromePopoverTheme = (): WorkbenchBrowserWebThemeSnapshot => {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return DEFAULT_WEB_THEME_SNAPSHOT;
  }
  const styles = window.getComputedStyle(document.documentElement);
  const fallback = DEFAULT_WEB_THEME_SNAPSHOT.palette;
  return {
    enabled: true,
    isDark: document.documentElement.dataset.lyraThemeTone === "dark",
    revision: 0,
    palette: {
      bgApp: readCssVar(styles, "--lyra-app-bg", fallback.bgApp),
      bgSurface: readCssVar(styles, "--lyra-app-popover-bg", fallback.bgSurface),
      bgEditor: readCssVar(styles, "--lyra-app-row-hover-bg", fallback.bgEditor),
      textPrimary: readCssVar(styles, "--lyra-text-primary", fallback.textPrimary),
      textSecondary: readCssVar(styles, "--lyra-text-secondary", fallback.textSecondary),
      textMuted: readCssVar(styles, "--lyra-text-muted", fallback.textMuted),
      textAccent: readCssVar(styles, "--lyra-text-accent", fallback.textAccent),
      lineDefault: readCssVar(styles, "--lyra-app-border", fallback.lineDefault),
      lineFocused: readCssVar(styles, "--lyra-app-border-strong", fallback.lineFocused),
      statusSuccess: readCssVar(styles, "--lyra-status-success", fallback.statusSuccess),
      statusWarning: readCssVar(styles, "--lyra-status-warning", fallback.statusWarning),
      statusError: readCssVar(styles, "--lyra-status-error", fallback.statusError)
    }
  };
};

export const useNativeNavigationPopovers = ({
  activeBrowserTabId,
  browserChromePopoverBridge,
  onSuggestionClick,
  suggestions,
  suggestionPanelOpen,
  selectedIndex,
  value,
  pageFindMode,
  pageFindResult,
  navigationRef,
  inputRef
}: Required<Pick<TitlebarNavigationProps, "activeBrowserTabId" | "onSuggestionClick" | "suggestions" | "selectedIndex">>
  & Pick<TitlebarNavigationProps, "browserChromePopoverBridge" | "value" | "pageFindResult"> & {
  readonly suggestionPanelOpen: boolean;
  readonly pageFindMode: boolean;
  readonly navigationRef: RefObject<HTMLElement>;
  readonly inputRef: RefObject<HTMLInputElement>;
}) => {
  const canUseNativeOmniboxPopover =
    activeBrowserTabId !== null && browserChromePopoverBridge?.setChromePopover !== undefined;
  const canUseNativeFindPopover =
    pageFindMode
    && activeBrowserTabId !== null
    && browserChromePopoverBridge?.setChromePopover !== undefined;
  const nativeSuggestionPanelOpen = suggestionPanelOpen && canUseNativeOmniboxPopover;
  const inlineSuggestionPanelOpen = suggestionPanelOpen && !nativeSuggestionPanelOpen;
  const inlinePageFindPanelOpen = pageFindMode && !canUseNativeFindPopover;
  const nativeFindPopoverTabIdRef = useRef<string | null>(null);
  const nativeOmniboxPopoverTabIdRef = useRef<string | null>(null);
  const hideNativeOmniboxPopover = useCallback((): void => {
    const tabId = nativeOmniboxPopoverTabIdRef.current;
    nativeOmniboxPopoverTabIdRef.current = null;
    if (tabId === null || browserChromePopoverBridge?.setChromePopover === undefined) {
      return;
    }
    void browserChromePopoverBridge.setChromePopover({
      tabId,
      kind: "omnibox",
      visible: false
    }).catch(() => undefined);
  }, [browserChromePopoverBridge]);

  const hideNativeFindPopover = useCallback((): void => {
    const tabId = nativeFindPopoverTabIdRef.current;
    nativeFindPopoverTabIdRef.current = null;
    if (tabId === null || browserChromePopoverBridge?.setChromePopover === undefined) {
      return;
    }
    void browserChromePopoverBridge.setChromePopover({
      tabId,
      kind: "find",
      visible: false
    }).catch(() => undefined);
  }, [browserChromePopoverBridge]);

  useEffect(() => () => {
    hideNativeFindPopover();
    hideNativeOmniboxPopover();
  }, [hideNativeFindPopover, hideNativeOmniboxPopover]);

  useEffect(() => {
    if (browserChromePopoverBridge?.onEvent === undefined) {
      return undefined;
    }
    return browserChromePopoverBridge.onEvent((event) => {
      if (
        event.kind === "chrome-popover-state"
        && event.popoverKind === "omnibox"
        && event.tabId === activeBrowserTabId
        && event.visible === false
      ) {
        nativeOmniboxPopoverTabIdRef.current = null;
      }
      if (
        event.kind === "chrome-popover-state"
        && event.popoverKind === "find"
        && event.tabId === activeBrowserTabId
        && event.visible === false
      ) {
        nativeFindPopoverTabIdRef.current = null;
      }
      if (
        event.kind === "request-omnibox-suggestion-select"
        && event.tabId === activeBrowserTabId
      ) {
        const suggestion = suggestions[event.index];
        if (suggestion !== undefined) {
          onSuggestionClick(suggestion);
        }
      }
    });
  }, [
    activeBrowserTabId,
    browserChromePopoverBridge,
    onSuggestionClick,
    suggestions
  ]);

  useEffect(() => {
    if (
      !nativeSuggestionPanelOpen
      || activeBrowserTabId === null
      || browserChromePopoverBridge?.setChromePopover === undefined
      || navigationRef.current === null
    ) {
      hideNativeOmniboxPopover();
      return;
    }
    const rect = navigationRef.current.getBoundingClientRect();
    nativeOmniboxPopoverTabIdRef.current = activeBrowserTabId;
    void browserChromePopoverBridge.setChromePopover({
      tabId: activeBrowserTabId,
      kind: "omnibox",
      visible: true,
      anchorRect: {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height
      },
      theme: readChromePopoverTheme(),
      omnibox: {
        value,
        selectedIndex,
        labels: {
          ariaLabel: t("navigation.addressSuggestionAriaLabel"),
          history: t("navigation.suggestionTypeHistory"),
          searchSuggestion: t("navigation.suggestionTypeSearch"),
          emptyStart: t("navigation.omniboxEmptyStart"),
          emptyNoMatch: t("navigation.omniboxEmptyNoMatch")
        },
        suggestions: suggestions.map((suggestion) => ({
          value: suggestion.value,
          type: suggestion.type,
          ...(suggestion.label === undefined ? {} : { label: suggestion.label })
        }))
      }
    }).then(() => {
      if (nativeOmniboxPopoverTabIdRef.current === activeBrowserTabId) {
        inputRef.current?.focus();
      }
    }).catch(() => {
      nativeOmniboxPopoverTabIdRef.current = null;
    });
  }, [
    activeBrowserTabId,
    browserChromePopoverBridge,
    hideNativeOmniboxPopover,
    nativeSuggestionPanelOpen,
    selectedIndex,
    suggestions,
    value
  ]);

  useEffect(() => {
    if (
      !canUseNativeFindPopover
      || activeBrowserTabId === null
      || browserChromePopoverBridge?.setChromePopover === undefined
      || navigationRef.current === null
    ) {
      hideNativeFindPopover();
      return;
    }
    const rect = navigationRef.current.getBoundingClientRect();
    nativeFindPopoverTabIdRef.current = activeBrowserTabId;
    const result = pageFindResult;
    void browserChromePopoverBridge.setChromePopover({
      tabId: activeBrowserTabId,
      kind: "find",
      visible: true,
      anchorRect: {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height
      },
      theme: readChromePopoverTheme(),
      find: {
        query: result?.query ?? value,
        currentIndex: result?.currentIndex ?? 0,
        totalMatches: result?.totalMatches ?? 0,
        ...(result?.activeMatchId === undefined ? {} : { activeMatchId: result.activeMatchId }),
        matches: result?.matches ?? [],
        truncated: result?.truncated === true,
        labels: {
          ariaLabel: t("navigation.pageFindResultsAriaLabel"),
          current: t("navigation.pageFindResultCurrent"),
          result: t("navigation.pageFindResultLabel"),
          emptyStart: t("navigation.pageFindEmptyStart"),
          emptyNoMatch: t("navigation.pageFindEmptyNoMatch"),
          truncationNotice: formatMessage("navigation.pageFindTruncationNotice", {
            count: result?.matches.length ?? 0
          })
        }
      }
    }).catch(() => {
      nativeFindPopoverTabIdRef.current = null;
    });
  }, [
    activeBrowserTabId,
    browserChromePopoverBridge,
    canUseNativeFindPopover,
    hideNativeFindPopover,
    pageFindResult,
    value
  ]);

  return { inlineSuggestionPanelOpen, inlinePageFindPanelOpen, isNativeOmniboxOpen: () => nativeOmniboxPopoverTabIdRef.current !== null };
};
