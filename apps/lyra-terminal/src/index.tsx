import { createFirstPartyAppModule, LyraAppState, type FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { terminalCommandHandlers, useTerminal } from "./use-terminal";

export { parseTerminalTopology, parseTerminalSessionRead, type TerminalTopology, type TerminalSessionRead } from "./use-terminal";

const TerminalSurface = (props: FirstPartySurfaceProps) => {
  const model = useTerminal(props);
  return <TerminalView {...model} />;
};

const TerminalView = ({
  labels,
  closeDisabled,
  bodyState,
  input,
  setInput,
  onCreateSession,
  onRefreshTopology,
  onCloseSelected,
  onSubmit
}: ReturnType<typeof useTerminal>) => (
  <section
    className="lyra-app-module"
    data-lyra-component="lyra.terminal"
    aria-label="terminal-surface"
    style={{ display: "grid", gridTemplateRows: "auto minmax(0, 1fr)" }}
  >
    <header className="lyra-app-module-toolbar">
      <strong>{labels.title}</strong><span style={{ flex: 1 }} />
      <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={onCreateSession}>{labels.newSession}</button>
      <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={onRefreshTopology}>{labels.refresh}</button>
      <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" disabled={closeDisabled} onClick={onCloseSelected}>{labels.close}</button>
    </header>
    {bodyState.kind === "error" ? (
      <LyraAppState
        kind="error"
        title={bodyState.message}
        actionLabel={labels.retry}
        onAction={bodyState.retry}
      />
    ) : bodyState.kind === "loading" ? (
      <LyraAppState kind="loading" title={labels.loading} />
    ) : bodyState.kind === "empty" ? (
      <LyraAppState kind="empty" title={labels.empty} />
    ) : (
      <div style={{ display: "grid", gridTemplateColumns: "minmax(190px, 28%) minmax(0, 1fr)", minHeight: 0 }}>
        <nav className="lyra-app-module-aside" aria-label={labels.title}>
          {bodyState.paneRows.map((pane) => (
            <button
              key={pane.id}
              className="lyra-ui-button lyra-ui-button-ghost lyra-ui-button-size-sm lyra-app-module-nav"
              data-active={pane.active ? "true" : undefined}
              onClick={pane.select}
            >
              <strong style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis" }}>{pane.title}</strong>
              <small className="lyra-app-module-muted" style={{ display: "block", marginTop: 4, overflow: "hidden", textOverflow: "ellipsis" }}>
                {pane.subtitle}
              </small>
            </button>
          ))}
        </nav>
        <div style={{ display: "grid", gridTemplateRows: "auto minmax(0, 1fr) auto", minWidth: 0, minHeight: 0 }}>
          <div className="lyra-app-module-muted" style={{ padding: "7px 12px", borderBottom: "var(--lyra-stroke-thin) solid var(--lyra-app-border)" }}>
            {bodyState.statusHeader}
          </div>
          <pre aria-label="terminal-output" style={{
            margin: 0, padding: 14, overflow: "auto", whiteSpace: "pre-wrap", wordBreak: "break-word",
            font: "12px/1.55 var(--lyra-font-mono)"
          }}>
            {bodyState.outputText}
          </pre>
          <form
            onSubmit={(event) => { event.preventDefault(); onSubmit(); }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 12px",
              borderTop: "var(--lyra-stroke-thin) solid var(--lyra-app-border)"
            }}
          >
            <input
              className="lyra-ui-input"
              aria-label={labels.input}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={labels.input}
              disabled={bodyState.inputDisabled}
              style={{ flex: 1, minWidth: 0, width: "auto" }}
            />
            <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" disabled={bodyState.sendDisabled}>{labels.send}</button>
          </form>
        </div>
      </div>
    )}
  </section>
);

export const lyraAppModule = createFirstPartyAppModule({
  componentId: "lyra.terminal",
  version: __LYRA_APP_VERSION__,
  contributions: {
    commands: [
      { id: "lyra.terminal.refresh", title: "Refresh terminal sessions", requiredCapability: "terminal:read" },
      { id: "lyra.terminal.new-session", title: "Create terminal session", requiredCapability: "terminal:write" }
    ],
    status: [
      { id: "lyra.terminal.status", title: "Terminal runtime" }
    ]
  },
  commandHandlers: terminalCommandHandlers,
  surfaces: {
    terminal: {
      title: "Terminal",
      description: "Run and resume terminal sessions through Lyra Runtime.",
      component: TerminalSurface
    }
  }
});
export default lyraAppModule;
