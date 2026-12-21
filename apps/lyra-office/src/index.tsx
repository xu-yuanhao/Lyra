import { createFirstPartyAppModule, LyraAppState, type FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { useOfficePreview } from "./use-office-preview";

const OfficeSurface = (props: FirstPartySurfaceProps) => {
  const model = useOfficePreview(props);
  return <OfficePreviewView {...model} />;
};

const OfficePreviewView = ({ title, status, message, hostRef }: ReturnType<typeof useOfficePreview>) => {
  return (
    <section
      className="lyra-app-module"
      data-lyra-component="lyra.office"
      aria-label="office-viewer-surface"
      style={{
        display: "grid",
        gridTemplateRows: "auto minmax(0, 1fr) auto",
        minHeight: 0,
        height: "100%",
        background: "var(--lyra-app-panel-bg)",
        color: "var(--lyra-text-primary)"
      }}
    >
      <header className="lyra-app-module-toolbar">
        <strong>{title}</strong>
      </header>
      <div ref={hostRef} style={{ minHeight: 0, height: "100%" }} />
      {status !== "ready" && <LyraAppState kind={status === "error" ? "error" : "loading"} title={message ?? "Opening…"} />}
    </section>
  );
};

export const lyraAppModule = createFirstPartyAppModule({
  componentId: "lyra.office",
  version: __LYRA_APP_VERSION__,
  surfaces: {
    "office-viewer": {
      title: "Office",
      description: "Preview pdf, docx, xlsx, and pptx.",
      component: OfficeSurface
    }
  }
});

export default lyraAppModule;
