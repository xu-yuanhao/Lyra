import { X } from "@lyra/icons";
import { AppButton } from "@renderer/ui/components";
import { LyraLogo } from "@renderer/ui/app";
import { t } from "@workbench/i18n";
import type { AgentBrowserPreviewSnapshot } from "../../../../../../shared/agent";
import type { LyraDesktopApi } from "../../../../../../shared/desktop-bridge";
import { useAgentBrowserCapsule } from "../../hooks/useAgentBrowserPreview";
import { browserCapsuleSiteName } from "./agent-browser-capsule-model";

const BrowserCapsuleIdentity = ({
  preview
}: {
  readonly preview: AgentBrowserPreviewSnapshot | undefined;
}) => {
  const faviconUrl = preview?.faviconUrl?.trim() ?? "";
  const label = browserCapsuleSiteName(preview);
  if (faviconUrl.length === 0) {
    return (
      <>
        <LyraLogo className="lyra-agents-composer-browser-capsule-logo" alt="" />
        <span>{label}</span>
      </>
    );
  }
  return (
    <>
      <img
        className="lyra-agents-composer-browser-capsule-favicon"
        alt=""
        src={faviconUrl}
        onError={(event) => {
          event.currentTarget.dataset.failed = "true";
        }}
      />
      <LyraLogo
        className="lyra-agents-composer-browser-capsule-logo lyra-agents-composer-browser-capsule-logo-fallback"
        alt=""
      />
      <span>{label}</span>
    </>
  );
};

// Keep polling state here so page identity updates do not render the chat list.
export function AgentBrowserCapsule({
  desktopApi,
  isTurnRunning,
  setActiveBrowserTab,
  openUrlInWorkbench
}: {
  readonly desktopApi: LyraDesktopApi | null;
  readonly isTurnRunning: boolean;
  readonly setActiveBrowserTab: (tabId: string) => boolean;
  readonly openUrlInWorkbench: (url: string, title?: string) => Promise<void> | void;
}) {
  const model = useAgentBrowserCapsule(
    { desktopApi, isTurnRunning }, { setActiveBrowserTab, openUrlInWorkbench }
  );
  return model === null ? null : <BrowserCapsuleView {...model} />;
}

function BrowserCapsuleView({ page, onOpen, onDismiss }: {
  readonly page: AgentBrowserPreviewSnapshot;
  readonly onOpen: () => void;
  readonly onDismiss: (() => void) | null;
}) {
  return (
    <div className="lyra-agents-composer-browser-capsule-wrap">
      <AppButton
        variant="ghost"
        size="sm"
        type="button"
        className="lyra-agents-composer-rail-chip lyra-agents-composer-browser-capsule"
        aria-label={t("lyra-agents-composer.openInWorkspace")}
        title={page.title || page.url || t("lyra-agents-composer.openInWorkspace")}
        onClick={onOpen}
      >
        <BrowserCapsuleIdentity preview={page} />
      </AppButton>
      {onDismiss !== null ? (
        <AppButton
          variant="ghost"
          size="icon"
          className="lyra-agents-composer-browser-capsule-dismiss"
          aria-label={t("window.close")}
          title={t("window.close")}
          onClick={onDismiss}
        >
          <X size={11} strokeWidth={2.1} aria-hidden="true" />
        </AppButton>
      ) : null}
    </div>
  );
}
