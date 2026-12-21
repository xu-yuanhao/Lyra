import { createFirstPartyAppModule, LyraAppState, type FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { browserCommandHandlers, useBrowser } from "./use-browser";

export { parseBrowserModuleSnapshot, type BrowserModuleSnapshot } from "./use-browser";

const BrowserSurface = (props: FirstPartySurfaceProps) => {
  const model = useBrowser(props);
  return <BrowserView {...model} />;
};

const BrowserView = ({
  copy,
  busy,
  backDisabled,
  forwardDisabled,
  reloadDisabled,
  tabs,
  bodyState,
  submit,
  input,
  setInput,
  goBack,
  goForward,
  reload,
  openTab,
  closeTab,
  onAddressFocus,
  onAddressBlur
}: ReturnType<typeof useBrowser>) => (
  <section
    className="lyra-app-module"
    data-lyra-component="lyra.browser"
    aria-label="browser-surface"
    style={{ display: "grid", gridTemplateRows: "auto auto minmax(0, 1fr)" }}
  >
    <header className="lyra-app-module-toolbar">
      <strong style={{ marginRight: 4 }}>{copy.title}</strong>
      <button
        className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
        disabled={backDisabled}
        aria-label={copy.back}
        onClick={goBack}
      >←</button>
      <button
        className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
        disabled={forwardDisabled}
        aria-label={copy.forward}
        onClick={goForward}
      >→</button>
      <button
        className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
        disabled={reloadDisabled}
        aria-label={copy.reload}
        onClick={reload}
      >↻</button>
      <form onSubmit={(event) => { event.preventDefault(); submit(); }} className="lyra-app-module-compound">
        <input
          className="lyra-ui-input"
          aria-label={copy.address}
          value={input}
          onFocus={onAddressFocus}
          onBlur={onAddressBlur}
          onChange={(event) => setInput(event.currentTarget.value)}
          placeholder={copy.address}
        />
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" disabled={busy}>
          {copy.navigate}
        </button>
      </form>
      <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" disabled={busy} onClick={openTab}>
        {copy.newTab}
      </button>
      <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" disabled={busy} onClick={closeTab}>
        {copy.closeTab}
      </button>
    </header>

    <nav className="lyra-app-module-toolbar" aria-label="browser-tabs">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
          data-active={tab.active ? "true" : undefined}
          style={{ maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis" }}
          title={tab.tooltip}
          onClick={tab.activate}
        >
          {tab.title}
        </button>
      ))}
    </nav>

    {bodyState.kind === "error" ? (
      <LyraAppState
        kind="error"
        title={bodyState.message}
        actionLabel={copy.retry}
        onAction={bodyState.retry}
      />
    ) : bodyState.kind === "loading" ? (
      <LyraAppState kind="loading" title={copy.loading} />
    ) : (
      <div style={{
        display: "grid",
        gridTemplateColumns: "minmax(0, 1fr) minmax(240px, 32%)",
        minHeight: 0
      }}>
        <main style={{ display: "grid", placeItems: "center", minWidth: 0, padding: 24 }}>
          <div style={{ maxWidth: 620, textAlign: "center" }}>
            <h1 style={{ margin: 0, fontSize: 20 }}>{bodyState.heading}</h1>
            <p className="lyra-app-module-muted" style={{ margin: "8px 0", overflowWrap: "anywhere" }}>
              {bodyState.address}
            </p>
            <p className="lyra-app-module-muted">
              {bodyState.runtimeStatus}
            </p>
            <h2 style={{ marginTop: 24, fontSize: 14 }}>{copy.profiles}</h2>
            {bodyState.profiles.map((profile) => (
              <div key={profile} className="lyra-app-module-muted" style={{ marginTop: 5 }}>{profile}</div>
            ))}
          </div>
        </main>
        <aside className="lyra-app-module-aside" data-edge="end">
          <h2 style={{ margin: "0 0 8px", fontSize: 14 }}>{copy.history}</h2>
          {bodyState.historyRows.length === 0 ? (
            <p className="lyra-app-module-muted">{copy.noHistory}</p>
          ) : bodyState.historyRows.map((entry) => (
            <button
              key={entry.id}
              className="lyra-ui-button lyra-ui-button-ghost lyra-ui-button-size-sm lyra-app-module-nav"
              onClick={entry.open}
            >
              <span style={{
                display: "block",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap"
              }}>{entry.title}</span>
              <small className="lyra-app-module-muted">
                {entry.visitsLabel}
              </small>
            </button>
          ))}
        </aside>
      </div>
    )}
  </section>
);

export const lyraAppModule = createFirstPartyAppModule({
  componentId: "lyra.browser",
  version: __LYRA_APP_VERSION__,
  contributions: {
    commands: [
      { id: "lyra.browser.new-tab", title: "Open browser tab" },
      { id: "lyra.browser.reload", title: "Reload browser tab" }
    ],
    status: [
      { id: "lyra.browser.status", title: "Browser" }
    ]
  },
  commandHandlers: browserCommandHandlers,
  surfaces: {
    browser: {
      title: "Browser",
      description: "Lyra browser tabs, profiles, history, and automation.",
      component: BrowserSurface
    }
  }
});

export default lyraAppModule;
