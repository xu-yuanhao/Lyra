import { useEffect, useRef } from "react";
import { ArrowUp } from "@lyra/icons";

import {
  AppButton,
  AppStatusMessage,
  AppTextarea
} from "@renderer/ui/components";
import { LyraMarkdown } from "../ai-panel/lyra-agents/features/rich-text/LyraMarkdown";
import { usePlanTempChat, type PlanTempChatProps } from "./use-plan-temp-chat";

export const PlanTempChat = (props: PlanTempChatProps) => <PlanTempChatView model={usePlanTempChat(props)} labels={props.labels} />;

const PlanTempChatView = ({ model, labels }: {
  readonly model: ReturnType<typeof usePlanTempChat>;
  readonly labels: PlanTempChatProps["labels"];
}) => {
  const { messages, draft, setDraft, busy, error, handleSend, streamingMessageId, canEditDraft, canSend } = model;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // Auto-scroll the message list on new content.
  useEffect(() => {
    const node = scrollRef.current;
    if (node !== null) {
      node.scrollTop = node.scrollHeight;
    }
  }, [messages, busy]);

  return (
    <div className="lyra-agent-plan-board-temp-chat">
      <div className="lyra-agent-plan-board-temp-chat-body" ref={scrollRef}>
        {messages.map((message) => (
          <div
            key={message.id}
            className={`lyra-agent-plan-board-temp-chat-message is-${message.role}`}
          >
            {message.role === "note" ? message.text : (
              <LyraMarkdown
                content={message.text}
                streaming={message.role === "assistant" && message.id === streamingMessageId}
              />
            )}
          </div>
        ))}
        {busy ? <div className="lyra-agent-plan-board-temp-chat-busy">{labels.tempChatBusy}</div> : null}
        {error !== null ? (
          <AppStatusMessage className="lyra-agent-plan-board-temp-chat-error" role="alert" tone="error">
            {error}
          </AppStatusMessage>
        ) : null}
      </div>
      <div className="lyra-agents-composer-wrap lyra-agent-plan-board-temp-chat-composer-wrap">
        <form
          className="lyra-agents-composer"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSend();
          }}
        >
          <AppTextarea
            className="lyra-agents-composer-input"
            placeholder={labels.tempChatPlaceholder}
            value={draft}
            disabled={!canEditDraft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void handleSend();
              }
            }}
          />
          <div className="lyra-agents-composer-bottom">
            <div className="lyra-agents-composer-primary-actions">
              <AppButton
                variant="ghost"
                size="sm"
                type="submit"
                className="lyra-agents-composer-send"
                disabled={!canSend}
                title={labels.tempChatSend}
                aria-label={labels.tempChatSend}
              >
                <ArrowUp size={14} strokeWidth={2.1} />
              </AppButton>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
