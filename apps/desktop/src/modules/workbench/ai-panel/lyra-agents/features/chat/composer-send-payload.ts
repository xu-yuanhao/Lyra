import { segmentsToFileAttachments } from "./composer-file";
import { segmentsToImages } from "./composer-image";
import { hasComposerContent, segmentsToCitations, segmentsToPlainText, type ComposerSegment } from "./message-citation";
import { segmentsToPageCitations } from "./page-citation";

export const buildComposerSendPayload = (segments: ComposerSegment[]) => {
  if (!hasComposerContent(segments)) return null;
  const citations = segmentsToCitations(segments);
  const pages = segmentsToPageCitations(segments);
  const files = segmentsToFileAttachments(segments);
  return [
    segmentsToPlainText(segments).trim(),
    segmentsToImages(segments),
    citations.length > 0 ? citations : undefined,
    pages.length > 0 ? pages : undefined,
    files.length > 0 ? files : undefined,
    segments
  ] as const;
};
