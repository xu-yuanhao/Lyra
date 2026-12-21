import { X } from "@lyra/icons";
import { AppIconButton } from "@renderer/ui/components";
import { useTerminalPaneRenderer, type TerminalPaneSurfaceProps } from "./use-terminal-pane-renderer";

export type { TerminalPaneSurfaceProps } from "./use-terminal-pane-renderer";
export { clearTerminalRendererStateForTests, disposeTerminalRendererForSession } from "./use-terminal-pane-renderer";

export const TerminalPaneSurface = (props: TerminalPaneSurfaceProps) => {
  const model = useTerminalPaneRenderer(props);
  return <TerminalPaneView {...model} active={props.active} labels={props.labels} onFocus={props.onFocus} onClose={props.onClose} canClose={props.canClose} />;
};

const TerminalPaneView = ({ hostRef, statusMessage, active, labels, canClose, onClose, onFocus }: ReturnType<typeof useTerminalPaneRenderer> & Pick<TerminalPaneSurfaceProps, "active" | "labels" | "onFocus"> & {
  readonly canClose: boolean | undefined;
  readonly onClose: (() => void) | undefined;
}) => {
  return (
    <section
      className={active ? "lyra-terminal-pane lyra-terminal-pane-active" : "lyra-terminal-pane"}
      onMouseDown={onFocus}
    >
      <div className="lyra-terminal-pane-body">
        <div className="lyra-terminal-host" ref={hostRef} />
        {statusMessage === null ? null : <div className="lyra-terminal-status">{statusMessage}</div>}
        {canClose && onClose !== undefined ? (
          <AppIconButton
            className="lyra-terminal-pane-close"
            aria-label={labels.closePane}
            title={labels.closePane}
            onMouseDown={(event) => {
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
          >
            <X size={12} aria-hidden="true" />
          </AppIconButton>
        ) : null}
      </div>
    </section>
  );
};
