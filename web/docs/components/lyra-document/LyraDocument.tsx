"use client";

import { useDocumentPreview } from "./use-document-mermaid";

function PlainDocumentText({ content }: { readonly content: string }) {
  return <pre className="lyra-docs-plain-text">{content}</pre>;
}

export function LyraDocument({ content }: { readonly content: string }) {
  const preview = useDocumentPreview(content);
  if (preview.kind === "plain") {
    return <PlainDocumentText content={preview.text} />;
  }

  return (
    <div
      ref={preview.rootRef}
      className="lyra-docs-rich-document"
      dangerouslySetInnerHTML={{ __html: preview.html }}
    />
  );
}
