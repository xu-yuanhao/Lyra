import { Folder } from "@lyra/icons";
import { AppButton } from "@renderer/ui/components";
import { AnimatedAsciiLogo, StartupFrame, StartupTagline } from "./startup-chrome";
import { elideInstallPath } from "./installer-copy";
import { useUninstaller } from "./use-uninstaller";

const noop = (): void => undefined;

export const UninstallerGate = (props: Parameters<typeof useUninstaller>[0] = {}) => (
  <UninstallerView model={useUninstaller(props)} />
);

const UninstallerView = ({ model }: { readonly model: ReturnType<typeof useUninstaller> }) => {
  const { running, finished, failed, error, removeUserData, setRemoveUserData, statusText, installPath, percentText, busy, startUninstall, revealInstallPath, fraction, progress, close } = model;
  return (
    <StartupFrame mode="uninstaller">
      <div className="lyra-startup-hero lyra-uninstaller-hero">
        <div className="lyra-startup-logo-wrap">
          <AnimatedAsciiLogo />
        </div>
        <h1 className="lyra-startup-brand">LYRA</h1>
        <StartupTagline text={statusText} onHover={noop} onLeave={noop} />
        <div
          className="lyra-installer-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round((finished ? 1 : fraction) * 100)}
          aria-label="Uninstall progress"
        >
          <div className="lyra-installer-progress-track">
            <div
              className={`lyra-installer-progress-fill${running && progress === null ? " is-indeterminate" : ""}`}
              style={running && progress === null
                ? undefined
                : { width: `${Math.round((finished ? 1 : fraction) * 100)}%` }}
            />
          </div>
          <div className="lyra-installer-metrics">
            <span />
            <span>{percentText}</span>
          </div>
        </div>
        {installPath.length > 0 ? (
          <button
            type="button"
            className="lyra-installer-path"
            onClick={revealInstallPath}
            disabled={busy}
            title={installPath}
          >
            <Folder size={16} strokeWidth={1.7} aria-hidden="true" />
            <span>{elideInstallPath(installPath, 42)}</span>
          </button>
        ) : null}
        <label className="lyra-uninstaller-check">
          <input
            type="checkbox"
            checked={removeUserData}
            disabled={busy || finished}
            onChange={(event) => setRemoveUserData(event.currentTarget.checked)}
          />
          <span>Also delete my files and settings</span>
        </label>
        {error !== null ? <p className="lyra-startup-error">{error}</p> : null}
        {finished ? (
          <div className="lyra-installer-actions">
            <AppButton
              variant="default"
              size="lg"
              onClick={close}
            >
              Close
            </AppButton>
          </div>
        ) : (
          <div className={`lyra-installer-actions${busy && !failed ? " is-busy" : ""}`}>
            {failed ? (
              <>
                <AppButton
                  variant="secondary"
                  size="lg"
                  onClick={close}
                >
                  Close
                </AppButton>
                <div className="lyra-installer-install-slot">
                  <AppButton variant="default" size="lg" onClick={() => void startUninstall()}>
                    Retry
                  </AppButton>
                </div>
              </>
            ) : (
              <>
                <AppButton
                  variant="secondary"
                  size="lg"
                  disabled={busy}
                  onClick={close}
                >
                  Cancel
                </AppButton>
                <div className="lyra-installer-install-slot" aria-hidden={busy}>
                  <AppButton
                    variant="default"
                    size="lg"
                    disabled={busy}
                    tabIndex={busy ? -1 : undefined}
                    onClick={() => void startUninstall()}
                  >
                    Uninstall
                  </AppButton>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </StartupFrame>
  );
};
