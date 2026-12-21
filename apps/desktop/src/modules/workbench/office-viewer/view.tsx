import type { Ref } from "react";

export const OfficePreviewView = ({ title, hostRef, status, message, detail }: {
  readonly title: string;
  readonly hostRef: Ref<HTMLDivElement>;
  readonly status: "loading" | "ready" | "error";
  readonly message: string | null;
  readonly detail: string | null;
}) => (
    <section
      className="lyra-app-module"
      data-lyra-component="lyra.office"
      aria-label="office-viewer-surface"
      style={{
        display: "grid",
        gridTemplateRows: "auto minmax(0, 1fr) auto",
        minHeight: "0",
        height: "100%",
        background: "var(--lyra-app-panel-bg)",
        color: "var(--lyra-text-primary)"
      }}
    >
      <header className="lyra-app-module-toolbar">
        <strong>{title}</strong>
      </header>
      <div
        ref={hostRef}
        style={{ minHeight: "0", height: "100%", overflow: "hidden", padding: "0" }}
      />
      <footer className="lyra-app-module-footer">
        <span>
          {status === "error"
            ? message
            : status === "loading"
              ? "Opening…"
              : detail}
        </span>
      </footer>
    </section>
);
