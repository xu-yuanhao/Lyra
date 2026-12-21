import { AppButton } from "@renderer/ui/components";
import type { SqliteInspectResult } from "../../../shared/desktop-bridge";

export const SqliteViewerView = ({
  heading, result, status, message, onSelectTable, onRetry
}: {
  readonly heading: string;
  readonly result: SqliteInspectResult | null;
  readonly status: "loading" | "ready" | "error";
  readonly message: string | null;
  readonly onSelectTable: (table: string) => void;
  readonly onRetry: () => void;
}) => {
  const shown = result?.rows.length ?? 0;

  return (
    <section
      className="lyra-app-module lyra-sqlite-viewer"
      data-lyra-component="lyra.sqlite"
      aria-label="sqlite-viewer-surface"
    >
      <header className="lyra-app-module-toolbar">
        <strong>{heading}</strong>
      </header>
      <div className="lyra-sqlite-viewer-tables">
        {result?.tables.map((entry) => (
          <AppButton
            key={entry.name}
            type="button"
            size="sm"
            variant={entry.name === result.table ? "secondary" : "ghost"}
            aria-pressed={entry.name === result.table}
            onClick={() => onSelectTable(entry.name)}
          >
            {entry.name}
          </AppButton>
        ))}
      </div>
      <div className="lyra-sqlite-viewer-grid">
        {result !== null && result.columns.length > 0 ? (
          <table>
            <thead>
              <tr>
                {result.columns.map((column) => <th key={column}>{column}</th>)}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, cellIndex) => <td key={result.columns[cellIndex] ?? cellIndex}>{cell ?? ""}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
      <footer className="lyra-app-module-footer">
        <span>
          {status === "error"
            ? message
            : status === "loading"
              ? "Opening…"
              : result?.table === null
                ? "No tables."
                : result?.truncated
                  ? `Showing ${shown} rows. More rows remain.`
                  : `${shown} rows`}
        </span>
        {status === "error" ? (
          <AppButton type="button" size="sm" variant="secondary" onClick={onRetry}>
            Retry
          </AppButton>
        ) : null}
      </footer>
    </section>
  );
};
