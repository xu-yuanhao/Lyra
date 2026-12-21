import { AppEmptyState, AppLoadingState } from "@renderer/ui/components";
import { t } from "@workbench/i18n";
import { LyraMarkdown } from "../ai-panel/lyra-agents/features/rich-text/LyraMarkdown";
import type { FilePreviewHost } from "./detect-html-preview";
import { useHtmlPreview } from "./use-html-preview";
import type { FilePreviewKind } from "./kinds";

import { useImageFilePreview } from "./use-image-file-preview";
import { usePaperPreview } from "./use-paper-preview";

const mermaidDocument = (content: string): string => {
  const trimmed = content.trim();
  if (trimmed.startsWith("```")) {
    return content;
  }
  return `\`\`\`mermaid\n${content}\n\`\`\``;
};

const MarkdownPreview = ({
  content,
  documentKey
}: {
  readonly content: string;
  readonly documentKey: string;
}) => (
  <LyraMarkdown
    arrangeMedia={false}
    className="lyra-file-preview-markdown"
    content={content}
    documentKey={documentKey}
  />
);

const HtmlPreview = ({
  filePath,
  content,
  host
}: {
  readonly filePath: string;
  readonly content: string;
  readonly host?: FilePreviewHost | undefined;
}) => {
  const preview = useHtmlPreview(filePath, host);
  if (preview.kind === "loading") {
    return <AppLoadingState title={t("editor.viewPreview")} />;
  }
  if (preview.kind === "frame") {
    return (
      <iframe
        className="lyra-file-preview-frame"
        title={t("editor.viewPreview")}
        src={preview.url}
      />
    );
  }
  return (
    <iframe
      className="lyra-file-preview-frame"
      title={t("editor.viewPreview")}
      sandbox="allow-scripts"
      srcDoc={content}
    />
  );
};

const PdfFrame = ({ src }: { readonly src: string }) => (
  <iframe
    className="lyra-file-preview-frame"
    title={t("editor.viewPreview")}
    src={src}
  />
);

const ImageFilePreview = ({
  filePath,
  contentType
}: {
  readonly filePath: string;
  readonly contentType?: string;
}) => {
  const { stageRef, view, src, onPointerDown, onPointerMove, onPointerEnd } = useImageFilePreview(filePath, contentType);

  return (
    <div
      ref={stageRef}
      className="lyra-file-preview-image-stage"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      <img
        className="lyra-file-preview-image"
        alt=""
        src={src}
        draggable={false}
        style={{
          transform: `translate(${view.offsetX}px, ${view.offsetY}px) scale(${view.zoom})`
        }}
      />
    </div>
  );
};

const PaperPreview = ({
  filePath,
  content,
  host
}: {
  readonly filePath: string;
  readonly content: string;
  readonly host?: FilePreviewHost | undefined;
}) => {
  const preview = usePaperPreview(filePath, host);

  if (preview.kind === "loading") {
    return <AppLoadingState title={t("editor.viewPreview")} />;
  }
  if (preview.kind === "pdf") {
    return <PdfFrame src={preview.url} />;
  }
  return <MarkdownPreview content={content} documentKey={filePath} />;
};

export const FilePreviewPane = ({
  kind,
  filePath,
  content,
  host
}: {
  readonly kind: FilePreviewKind;
  readonly filePath: string;
  readonly content: string;
  readonly host?: FilePreviewHost | undefined;
}) => {
  if (kind === "svg") {
    return <ImageFilePreview filePath={filePath} contentType="image/svg+xml" />;
  }
  if (kind === "image") {
    return <ImageFilePreview filePath={filePath} />;
  }
  if (kind === "html") {
    return <HtmlPreview filePath={filePath} content={content} host={host} />;
  }
  if (kind === "paper") {
    return (
      <PaperPreview
        filePath={filePath}
        content={content}
        host={host}
      />
    );
  }
  if (kind === "mermaid") {
    return (
      <MarkdownPreview
        content={mermaidDocument(content)}
        documentKey={filePath}
      />
    );
  }
  if (content.trim().length === 0) {
    return (
      <AppEmptyState
        className="lyra-file-preview-empty"
        title={t("editor.viewPreview")}
      />
    );
  }
  return <MarkdownPreview content={content} documentKey={filePath} />;
};
