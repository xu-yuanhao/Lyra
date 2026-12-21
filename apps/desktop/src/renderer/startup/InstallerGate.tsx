import { Folder, Volume2, VolumeX } from "@lyra/icons";
import { AppButton } from "@renderer/ui/components";
import { AnimatedAsciiLogo, StartupFrame, StartupTagline } from "./startup-chrome";
import { elideInstallPath } from "./installer-copy";
import { useInstaller } from "./use-installer";

const noop = (): void => undefined;

export const InstallerGate = (props: Parameters<typeof useInstaller>[0]) => <InstallerView model={useInstaller(props)} />;

const InstallerView = ({ model }: { readonly model: ReturnType<typeof useInstaller> }) => {
  const { videoReady, videoUrl, videoRef, videoMuted, playPromoVideo, toggleVideoMute, statusText, indeterminate, finished, fraction, cancelling, rateText, percentText, installPath, revealInstallPath, busy, error, failed, startInstall, cancelInstall, unlockPromoSound, close, onVideoError } = model;
  return (
    <StartupFrame mode="installer">
      <div className="lyra-startup-hero lyra-installer-hero">
        <div className="lyra-installer-stage">
          <div className={`lyra-installer-logo-layer${videoReady ? " is-exit" : ""}`}>
            <div className="lyra-startup-logo-wrap">
              <AnimatedAsciiLogo />
            </div>
            <h1 className="lyra-startup-brand">LYRA</h1>
          </div>
          {videoUrl === null ? null : (
            <div className="lyra-installer-video-frame">
              <video
                ref={videoRef}
                className="lyra-installer-video"
                src={videoUrl}
                loop
                playsInline
                preload="auto"
                muted={videoMuted}
                disablePictureInPicture
                onCanPlay={(event) => playPromoVideo(event.currentTarget)}
                onError={onVideoError}
              />
            </div>
          )}
        </div>
        {videoReady ? (
          <button
            className={`lyra-startup-audio-toggle${videoMuted ? " is-muted" : ""}`}
            type="button"
            aria-label={videoMuted ? "Unmute video" : "Mute video"}
            aria-pressed={!videoMuted}
            title={videoMuted ? "Unmute video" : "Mute video"}
            onClick={toggleVideoMute}
          >
            {videoMuted
              ? <VolumeX size={17} strokeWidth={1.7} aria-hidden="true" />
              : <Volume2 size={17} strokeWidth={1.7} aria-hidden="true" />}
          </button>
        ) : null}
        <StartupTagline text={statusText} onHover={noop} onLeave={noop} />
        <div
          className="lyra-installer-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={indeterminate ? undefined : Math.round((finished ? 1 : fraction) * 100)}
          aria-label={cancelling ? "Cleanup progress" : "Install progress"}
        >
          <div className="lyra-installer-progress-track">
            <div
              className={`lyra-installer-progress-fill${indeterminate ? " is-indeterminate" : ""}`}
              style={indeterminate ? undefined : { width: `${Math.round((finished ? 1 : fraction) * 100)}%` }}
            />
          </div>
          <div className="lyra-installer-metrics">
            <span>{rateText}</span>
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
        {error !== null ? <p className="lyra-startup-error">{error}</p> : null}
        {finished ? null : (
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
                  <AppButton variant="default" size="lg" onClick={() => void startInstall()}>
                    Retry
                  </AppButton>
                </div>
              </>
            ) : (
              <>
                <AppButton
                  variant="secondary"
                  size="lg"
                  disabled={cancelling}
                  onClick={() => void cancelInstall()}
                >
                  Cancel
                </AppButton>
                <div className="lyra-installer-install-slot" aria-hidden={busy}>
                  <AppButton
                    variant="default"
                    size="lg"
                    disabled={busy}
                    tabIndex={busy ? -1 : undefined}
                    onClick={() => void startInstall()}
                  >
                    Install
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
