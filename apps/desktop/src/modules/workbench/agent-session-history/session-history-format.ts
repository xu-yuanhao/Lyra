import type { AgentSessionSummary } from "../../../shared/desktop-bridge";
import { inlineReferenceLabel } from "../ai-panel/lyra-agents/features/chat/message-citation";
import type { BrowserHistoryEntry } from "./types";

export const hostnameFromUrl = (value: string): string => {
  try {
    return new URL(value).hostname.replace(/^www\./u, "");
  } catch (_error) {
    return value;
  }
};

export const fallbackFaviconUrlFromEntry = (entry: BrowserHistoryEntry): string | undefined => {
  try {
    return new URL("/favicon.ico", entry.url).href;
  } catch (_error) {
    return undefined;
  }
};

export const faviconFallbackLabel = (entry: BrowserHistoryEntry): string => {
  const label = hostnameFromUrl(entry.url).trim();
  return (label[0] ?? "?").toLocaleUpperCase();
};

export const displayHomeRelativePath = (value: string): string => {
  const normalized = value.trim();
  const homePrefix = normalized.match(/^(\/Users\/[^/]+|\/home\/[^/]+)/u)?.[1];
  if (homePrefix === undefined) {
    return normalized;
  }
  const rest = normalized.slice(homePrefix.length);
  return rest.length === 0 ? "~" : `~${rest}`;
};

export const formatCompactSessionAge = (value: string, now = Date.now()): string => {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    return "";
  }
  const elapsedMs = Math.max(0, now - timestamp);
  const minutes = Math.round(elapsedMs / 60_000);
  if (minutes < 1) {
    return "now";
  }
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `${hours}h`;
  }
  return `${Math.round(hours / 24)}d`;
};

export const sessionAgeSource = (session: AgentSessionSummary): string =>
  session.lastActiveAt?.trim() || session.updatedAt;

export const sessionRawTitle = (session: AgentSessionSummary): string =>
  session.customTitle?.trim() || session.title;

export const sessionDisplayTitle = (session: AgentSessionSummary): string =>
  inlineReferenceLabel(
    sessionRawTitle(session),
    session.transcriptCitations ?? [],
    session.pageCitations ?? [],
    session.inlineImages ?? [],
    session.fileAttachments ?? []
  );
