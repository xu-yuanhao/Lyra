import type { ChatMessage, MessageBlock } from "../../core/types";
import { MarkdownCitationContext } from "../rich-text/markdown-citation";
import { StreamingText } from "../rich-text/StreamingText";
import { useMessageTextCitation } from "./use-message-text-citation";

export function MessageTextBlock({ message, block, streaming }: {
  readonly message: ChatMessage;
  readonly block: Extract<MessageBlock, { type: "text" }>;
  readonly streaming: boolean;
}) {
  const cite = useMessageTextCitation(message);

  return (
    <div className="lyra-agents-message-text-block" data-message-block-id={block.id}>
      <MarkdownCitationContext.Provider value={cite}>
        <StreamingText
          content={block.body}
          streaming={streaming}
          messageId={block.sourceMessageId ?? message.id}
          blockId={block.sourceBlockId ?? null}
        />
      </MarkdownCitationContext.Provider>
    </div>
  );
}
