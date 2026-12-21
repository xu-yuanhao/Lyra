import { PlainAgentText } from "./LyraDocument";
import { LyraMarkdown } from "./LyraMarkdown";
import { streamdownLinkSafety } from "./streamdown-plugins";
import { useStreamingTextView } from "./use-streaming-text-view";

/**
 * Renders agent text during and after streaming using a single renderer
 * (Streamdown) for both states. During streaming, settled Markdown chunks
 * keep a stable Streamdown instance and only the live tail re-parses, so
 * tokens paint without waiting for a whole-document transition. After
 * streaming ends, the same chunks remain; the finalized text from
 * messageCommitted (passed as `content`) becomes the source of truth.
 */
export function StreamingText({
  content,
  streaming,
  messageId,
  blockId
}: {
  content: string;
  streaming: boolean;
  messageId: string;
  blockId: string | null;
}) {
  const { aiRichRenderingEnabled, rootRef, text, documentKey, handleClick } =
    useStreamingTextView(content, streaming, messageId, blockId);
  if (!aiRichRenderingEnabled) {
    if (streaming) {
      return (
        <div className="lyra-agents-streaming-text lyra-agents-plain-text">
          <span>{text}</span>
        </div>
      );
    }
    return <PlainAgentText content={text} />;
  }

  return (
    <div
      ref={rootRef}
      className="lyra-agents-streaming-text lyra-agents-rich-text"
      onClick={handleClick}
    >
      <LyraMarkdown
        content={text}
        documentKey={documentKey}
        linkSafety={streamdownLinkSafety}
        streaming={streaming}
      />
    </div>
  );
}
