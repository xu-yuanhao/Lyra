import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode
} from "react";

import { AppToast, AppToastProvider, AppToastViewport, type AppToastTone } from "./app-toast";

type AppStatusNotice = {
  readonly description?: string;
  readonly id: string;
  readonly title: string;
  readonly tone: AppToastTone;
};

type QueuedStatusNotice = Omit<AppStatusNotice, "title"> & {
  readonly title?: string;
};

type AppStatusListener = (notice: QueuedStatusNotice) => void;

export type AppStatusText = string | (() => string);

export type AppStatusWindowErrorEvent = Pick<ErrorEvent, "error" | "message">;

export type AppStatusProviderProps = {
  readonly children: ReactNode;
  readonly captureWindowErrors?: boolean;
  readonly defaultErrorTitle?: AppStatusText;
  readonly unexpectedErrorTitle?: AppStatusText;
  readonly shouldIgnoreWindowError?: (event: AppStatusWindowErrorEvent) => boolean;
};

const DEFAULT_ERROR_TITLE = "Operation failed";
const DEFAULT_UNEXPECTED_ERROR_TITLE = "Interface error";

const listeners = new Set<AppStatusListener>();
const pending: QueuedStatusNotice[] = [];

const nextId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `notice-${Date.now()}-${Math.floor(Math.random() * 100_000)}`;

const errorMessage = (error: unknown): string | undefined => {
  if (error === null || error === undefined) {
    return undefined;
  }
  const message = error instanceof Error ? error.message : String(error);
  return message.trim().length === 0 ? undefined : message;
};

const resolveStatusText = (
  value: AppStatusText | undefined,
  fallback: string
): string => (typeof value === "function" ? value() : (value ?? fallback));

const emitStatusNotice = (notice: Omit<QueuedStatusNotice, "id">): void => {
  const next = { ...notice, id: nextId() };
  if (listeners.size === 0) {
    pending.push(next);
    return;
  }
  queueMicrotask(() => {
    listeners.forEach((listener) => listener(next));
  });
};

export const reportWorkbenchStatus = (
  notice: Omit<AppStatusNotice, "id">
): void => {
  emitStatusNotice(notice);
};

export const reportWorkbenchError = (
  error: unknown,
  title?: string
): void => {
  console.warn(`[lyra] ${title ?? DEFAULT_ERROR_TITLE}`, error);
  const description = errorMessage(error);
  emitStatusNotice({
    tone: "error",
    ...(title === undefined ? {} : { title }),
    ...(description === undefined ? {} : { description })
  });
};

const subscribe = (listener: AppStatusListener): (() => void) => {
  listeners.add(listener);
  while (pending.length > 0) {
    const notice = pending.shift();
    if (notice !== undefined) {
      listener(notice);
    }
  }
  return () => {
    listeners.delete(listener);
  };
};

export function AppStatusProvider({
  children,
  captureWindowErrors = false,
  defaultErrorTitle,
  unexpectedErrorTitle,
  shouldIgnoreWindowError
}: AppStatusProviderProps) {
  const [notices, setNotices] = useState<readonly AppStatusNotice[]>([]);
  const optionsRef = useRef({
    defaultErrorTitle,
    unexpectedErrorTitle,
    shouldIgnoreWindowError
  });
  optionsRef.current = {
    defaultErrorTitle,
    unexpectedErrorTitle,
    shouldIgnoreWindowError
  };

  const dismiss = useCallback((id: string) => {
    setNotices((current) => current.filter((notice) => notice.id !== id));
  }, []);

  useEffect(() => subscribe((notice) => {
    const title = notice.title
      ?? resolveStatusText(optionsRef.current.defaultErrorTitle, DEFAULT_ERROR_TITLE);
    setNotices((current) => [...current.slice(-3), { ...notice, title }]);
  }), []);

  useEffect(() => {
    if (captureWindowErrors === false) {
      return undefined;
    }
    const onError = (event: ErrorEvent) => {
      if (optionsRef.current.shouldIgnoreWindowError?.(event) === true) {
        return;
      }
      const title = resolveStatusText(
        optionsRef.current.unexpectedErrorTitle ?? optionsRef.current.defaultErrorTitle,
        DEFAULT_UNEXPECTED_ERROR_TITLE
      );
      reportWorkbenchError(event.error ?? event.message, title);
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      reportWorkbenchError(event.reason);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, [captureWindowErrors]);

  return (
    <AppToastProvider duration={5_000}>
      {children}
      {notices.map((notice) => (
        <AppToast
          key={notice.id}
          open
          tone={notice.tone}
          title={notice.title}
          description={notice.description}
          onOpenChange={(open) => {
            if (!open) {
              dismiss(notice.id);
            }
          }}
        />
      ))}
      <AppToastViewport />
    </AppToastProvider>
  );
}
