import { createFirstPartyAppModule, LyraAppState, type FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { imageCommandHandlers, useImages } from "./use-images";

export { parseImageModuleState, type ImageModuleState } from "./use-images";

const ImagesSurface = (props: FirstPartySurfaceProps) => {
  const model = useImages(props);
  return <ImagesView {...model} />;
};

const ImagesView = ({
  title,
  backgroundKind,
  canNavigateAdjacent,
  zoomLabel,
  copy,
  metadata,
  bodyState,
  previous,
  next,
  zoomOut,
  zoomIn,
  actual,
  rotateLeft,
  rotateRight,
  cycleBackground,
  reset
}: ReturnType<typeof useImages>) => {
  const background = backgroundKind === "dark" ? "#17191d"
    : backgroundKind === "light" ? "#fff"
      : "repeating-conic-gradient(#d7d9dd 0 25%, #f1f2f4 0 50%) 0 / 20px 20px";

  return (
    <section
      className="lyra-app-module"
      data-lyra-component="lyra.images"
      aria-label="image-viewer-surface"
      style={{ display: "grid", gridTemplateRows: "auto minmax(0, 1fr) auto" }}
    >
      <header className="lyra-app-module-toolbar">
        <strong style={{ marginRight: 6, whiteSpace: "nowrap" }}>{title}</strong>
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" disabled={!canNavigateAdjacent} onClick={previous}>{copy.previous}</button>
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" disabled={!canNavigateAdjacent} onClick={next}>{copy.next}</button>
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={zoomOut}>{copy.zoomOut}</button>
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={zoomIn}>{copy.zoomIn}</button>
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={actual}>{copy.actual}</button>
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={rotateLeft}>{copy.rotateLeft}</button>
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={rotateRight}>{copy.rotateRight}</button>
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={cycleBackground}>{copy.background}</button>
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={reset}>{copy.reset}</button>
      </header>
      <div style={{ display: "grid", placeItems: "center", position: "relative", minWidth: 0, minHeight: 0, overflow: "hidden", background }}>
        {bodyState.kind === "error" ? (
          <LyraAppState
            kind="error"
            title={bodyState.message}
            actionLabel={copy.retry}
            onAction={bodyState.onRetry}
          />
        ) : bodyState.kind === "empty" ? (
          <LyraAppState kind="empty" title={bodyState.title} />
        ) : bodyState.kind === "loading" ? (
          <LyraAppState
            kind="loading"
            title={bodyState.title}
            {...(bodyState.description === undefined ? {} : { description: bodyState.description })}
          />
        ) : (
          <img
            src={bodyState.sourceUrl}
            alt={bodyState.title}
            draggable={false}
            onError={bodyState.onError}
            style={{
              maxWidth: "none",
              maxHeight: "none",
              transformOrigin: "center",
              transform: bodyState.transform,
              userSelect: "none"
            }}
          />
        )}
      </div>
      <footer className="lyra-app-module-footer">
        <span>{metadata}</span><span>{zoomLabel}</span>
      </footer>
    </section>
  );
};

export const lyraAppModule = createFirstPartyAppModule({
  componentId: "lyra.images",
  version: __LYRA_APP_VERSION__,
  contributions: {
    commands: [
      { id: "lyra.images.reset-view", title: "Reset image view" }
    ],
    status: [
      { id: "lyra.images.status", title: "Image viewer" }
    ]
  },
  commandHandlers: imageCommandHandlers,
  surfaces: {
    "image-viewer": {
      title: "Images",
      description: "Inspect images and large native image sources.",
      component: ImagesSurface
    }
  }
});
export default lyraAppModule;
