import { useMemo, type ReactNode } from "react";

import { TerminalPaneSurface, type TerminalPaneSurfaceProps } from "./pane-surface";
import type {
  TerminalDockLabels,
  TerminalDockPane,
  TerminalDockTab
} from "./types";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { useWorkbenchTitlebarContribution } from "../shell/titlebar-context";

export type TerminalWorkspaceSurfaceProps = {
  readonly desktopApi: LyraDesktopApi | null;
  readonly labels: TerminalDockLabels;
  readonly themeSignature: string;
  readonly uiThemeId: string;
  readonly tab: TerminalDockTab;
  readonly panes: readonly TerminalDockPane[];
  readonly onFocusPane: (paneId: string) => void;
  readonly onClosePane: (paneId: string) => void;
  readonly onOpenTab: () => void;
  readonly onSplitHorizontal: () => void;
  readonly onSplitVertical: () => void;
  readonly onMoveToDock: () => void;
};

export const TerminalWorkspaceSurface = ({
  desktopApi,
  ...props
}: TerminalWorkspaceSurfaceProps) => (
  <TerminalWorkspaceView
    {...props}
    renderPane={(paneProps) => (
      <TerminalPaneSurface key={paneProps.pane.id} {...paneProps} desktopApi={desktopApi} />
    )}
  />
);

type TerminalWorkspaceViewProps = Omit<TerminalWorkspaceSurfaceProps, "desktopApi"> & {
  readonly renderPane: (props: Omit<TerminalPaneSurfaceProps, "desktopApi">) => ReactNode;
};

const TerminalWorkspaceView = ({
  renderPane,
  labels,
  themeSignature,
  uiThemeId,
  tab,
  panes,
  onFocusPane,
  onClosePane
}: TerminalWorkspaceViewProps) => {
  const contribution = useMemo(
    () => ({
      ariaLabel: tab.title,
      content: (
        <span className="lyra-titlebar-context-chip">{String(panes.length)}</span>
      )
    }),
    [panes.length, tab.title]
  );
  useWorkbenchTitlebarContribution(contribution);

  return (
    <section className="lyra-terminal-workspace-surface" aria-label="terminal-workspace-surface">
      <section
        className={
          tab.orientation === "vertical"
            ? "lyra-terminal-panes lyra-terminal-panes-vertical"
            : "lyra-terminal-panes lyra-terminal-panes-horizontal"
        }
      >
        {panes.map((pane) => renderPane({
          pane,
          terminalTabId: tab.id,
          active: pane.id === tab.activePaneId,
          labels,
          themeSignature,
          uiThemeId,
          canClose: panes.length > 1,
          onClose: () => onClosePane(pane.id),
          onFocus: () => onFocusPane(pane.id)
        }))}
      </section>
    </section>
  );
};
