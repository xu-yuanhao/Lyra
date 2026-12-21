import type { ToolCall } from "../../core/types";
import { parseUnifiedDiff } from "@workbench/agent-session-view-model/tool-parsing/diff";
import { looksLikeUnifiedDiff } from "@workbench/syntax/language-from-path";

export const createArtifactPreviewModel = (text: string) => ({
  unified: looksLikeUnifiedDiff(text) ? parseUnifiedDiff(text) : null,
  onCopy: () => { void navigator.clipboard.writeText(text); }
});

const artifactMediaSource = (
  target: NonNullable<ToolCall["artifactTargets"]>[number]
): string | null => {
  if (/^lyra-file:\/\//iu.test(target.value)) {
    return target.value;
  }
  // Generated media is downloaded into the local Artifact store before it is
  // shown. Do not auto-load arbitrary remote targets while rendering history:
  // that would disclose message-view activity to a third party.
  if (/^[a-z][a-z\d+.-]*:\/\//iu.test(target.value)) return null;
  return `lyra-file://preview?path=${encodeURIComponent(target.value)}&contentType=${encodeURIComponent(target.mediaType ?? "application/octet-stream")}`;
};

export const resolveArtifactTargets = (call: ToolCall) => {
  const detailPreviewSource = call.details?.type === "lumen" || call.details?.type === "web"
    ? call.details.screenshot
    : undefined;
  return (call.artifactTargets ?? []).filter(
    (target) => target.value !== detailPreviewSource
  );
};

export const resolveArtifactMedia = (call: ToolCall, targets = resolveArtifactTargets(call)) => {
  const mediaTargets = targets.filter((target) =>
    /^(?:image|audio|video)\//iu.test(target.mediaType ?? "")
  );
  return mediaTargets.flatMap((target) => {
    const source = artifactMediaSource(target);
    return source === null ? [] : [{ target, source, mediaType: target.mediaType?.toLowerCase() ?? "" }];
  });
};
