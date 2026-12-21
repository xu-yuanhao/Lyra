import { SquareTerminal, Trash2 } from "@lyra/icons";
import { t } from "@workbench/i18n";
import { AppButton, AppMenu, AppMenuContent, AppMenuTrigger } from "@renderer/ui/components";
import type {
  LyraDesktopApi
} from "../../../../../../shared/desktop-bridge";
import type { SessionMeta } from "../../core/types";

import { useBackgroundTerminals } from "./use-background-terminals";

export function BackgroundTerminalButton({
  session,
  desktopApi
}: {
  session: SessionMeta;
  desktopApi: LyraDesktopApi | null;
}) {
  const model = useBackgroundTerminals(session, desktopApi);
  return <BackgroundTerminalMenu {...model} />;
}

export function BackgroundTerminalMenu({ privateTerminals, closePrivate }: ReturnType<typeof useBackgroundTerminals>) {
  const count = privateTerminals.length;
  if (count === 0) {
    return null;
  }

  const label = t("lyra-agents-composer.backgroundTerminals");

  return (
    <AppMenu>
      <AppMenuTrigger asChild>
        <AppButton
          type="button"
          size="sm"
          variant="ghost"
          className="lyra-agents-composer-rail-chip"
          aria-label={label}
          title={label}
        >
          <SquareTerminal size={13} strokeWidth={2.1} aria-hidden="true" />
          <span>{label}</span>
          <span className="lyra-agents-composer-changes-counts">{count}</span>
        </AppButton>
      </AppMenuTrigger>
      <AppMenuContent
        align="start"
        className="lyra-agents-bg-terminal-menu"
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        {privateTerminals.map((item) => (
          <div key={item.sessionId} className="lyra-agents-bg-terminal-item">
            <div className="lyra-agents-bg-terminal-item-body">
              <p className="lyra-agents-bg-terminal-item-title">{item.title.trim() || item.sessionId}</p>
              {item.cwd ? <p className="lyra-agents-bg-terminal-item-path">{item.cwd}</p> : null}
            </div>
            <AppButton
              type="button"
              size="icon"
              variant="ghost"
              className="lyra-agents-bg-terminal-kill"
              aria-label={t("lyra-agents-composer.endTerminal")}
              onClick={() => {
                void closePrivate(item.sessionId);
              }}
            >
              <Trash2 />
            </AppButton>
          </div>
        ))}
      </AppMenuContent>
    </AppMenu>
  );
}
