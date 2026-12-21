// ============================================================================
// PillsRail — hosts the Diff pill below the header
// ============================================================================

import { DiffStats } from "./DiffStats";
import type { summarizeDiffFiles } from "./diff-summary";

export function PillsRail({ summary }: { readonly summary: ReturnType<typeof summarizeDiffFiles> }) {
  if (summary === null) return null;

  return (
    <div className="lyra-agents-pills-rail">
      <DiffStats {...summary} />
    </div>
  );
}
