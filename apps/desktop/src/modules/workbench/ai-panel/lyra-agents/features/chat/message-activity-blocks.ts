import {
  AGENT_FOLLOW_ACTIVITY_CONNECTING,
  type AgentRuntimeTurnState
} from "../../../../../../shared/agent";
import type { ChatMessage, MessageBlock } from "../../core/types";
import { selectStreamingText } from "../rich-text/use-streaming-message-text";

/** Local activity is separate from the lifecycle of the whole turn. */
export function isAgentMessageWorking(message: ChatMessage): boolean {
  return message.blocks.some(
    (b) => (b.type === "tools" && b.group.status === "running")
      || (b.type === "thinking" && b.status === "running")
  );
}

export function isEmptyPendingAgentMessage(message: ChatMessage): boolean {
  return (
    message.author === "agent" &&
    message.blocks.length > 0 &&
    message.blocks.every((b) => b.type === "text" && b.body.trim().length === 0)
  );
}

export function shouldShowAgentActivityIndicator(message: ChatMessage): boolean {
  return (
    message.author === "agent" &&
    (isEmptyPendingAgentMessage(message) || isAgentMessageWorking(message))
  );
}

export function resolveAgentActivityHostMessageId(
  messages: readonly ChatMessage[],
  isTurnRunning: boolean
): string | null {
  if (!isTurnRunning) return null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.author === "user") break;
    if (message?.author === "agent") return message.id;
  }
  return null;
}

export const normalizeFollowActivity = (
  activity: string | null | undefined
): AgentRuntimeTurnState | null => {
  if (activity === null || activity === undefined || activity.trim().length === 0) {
    return null;
  }
  const normalized = activity.trim().toLowerCase().replace(/\s+/g, "_");
  switch (normalized) {
    case "calling_model":
    case "streaming_model":
    case "waiting_for_tool":
    case "retrying_provider":
      return normalized;
    default:
      return null;
  }
};

export const isRecognizedFollowActivity = (
  activity: string | null | undefined
): boolean => activity === AGENT_FOLLOW_ACTIVITY_CONNECTING || normalizeFollowActivity(activity) !== null;

export const usesServiceStatusDots = (activity: string | null | undefined): boolean =>
  activity === AGENT_FOLLOW_ACTIVITY_CONNECTING ||
  normalizeFollowActivity(activity) === "retrying_provider";

export const isContextCompressionBlock = (block: MessageBlock | undefined): boolean =>
  block?.type === "tools"
  && block.group.calls.length > 0
  && block.group.calls.every((call) => call.toolName === "context_compress");

export const resolveMessageActivityLayout = (
  blocks: readonly MessageBlock[],
  canFoldSummary: boolean
) => {
  let end = blocks.length;
  while (end > 0 && isContextCompressionBlock(blocks[end - 1])) {
    end -= 1;
  }
  const head = blocks.slice(0, end);
  const tail = blocks.slice(end);
  const isRunning = (block: MessageBlock) => block.type === "tools" && block.group.status === "running";
  const runningCompression = tail.filter(isRunning);
  const finishedCompression = tail.filter((block) => !isRunning(block));
  const last = head.at(-1);
  const summaryBlocks = last?.type === "text"
    ? [...head.slice(0, -1), ...finishedCompression, last]
    : [...head, ...finishedCompression];
  const summary = summaryBlocks.at(-1);
  const summaryWorking = summaryBlocks.some(
    (block) => (block.type === "tools" && block.group.status === "running")
      || (block.type === "thinking" && block.status === "running")
  );
  const finalSummaryBlockId = canFoldSummary && !summaryWorking && summary?.type === "text" && summary.body.trim().length > 0
    && summaryBlocks.slice(0, -1).some((block) => block.type === "tools") ? summary.id : null;
  const preSummaryBlocks = finalSummaryBlockId === null ? [] : summaryBlocks.filter((block) => block.id !== finalSummaryBlockId);
  return { runningCompression, summaryBlocks, finalSummaryBlockId, preSummaryBlocks };
};

/** Model rounds share a bubble, but reasoning remains owned by its source response. */
export const withStreamingReasoning = (
  message: ChatMessage,
  reasoning: string,
  open: boolean
): readonly MessageBlock[] => {
  if (reasoning.length === 0) return message.blocks;
  const sourceMessageId = message.streamingMessageId ?? message.id;
  const persistedIndex = message.blocks.findLastIndex((block) => block.type === "thinking"
    && (block.sourceMessageId ?? message.id) === sourceMessageId);
  if (persistedIndex >= 0) {
    const persisted = message.blocks[persistedIndex];
    if (persisted?.type !== "thinking" || persisted.status === "done") return message.blocks;
    // Loading an active session gives us a prefix, not a completed thought.
    // Keep its identity (and disclosure state) while the store supplies either
    // the complete stream or the tail received after loading the snapshot.
    const choice = persisted.body.startsWith(reasoning)
      ? "fallback"
      : selectStreamingText(persisted.body, reasoning, false);
    const body = choice === "fallback" ? persisted.body
      : choice === "store" ? reasoning : `${persisted.body}${reasoning}`;
    const status = open ? "running" : "done";
    if (body === persisted.body && status === persisted.status) return message.blocks;
    return message.blocks.map((block, index) => index === persistedIndex
      ? { ...persisted, body, status } : block);
  }

  // Insert before this response's visible text, not before earlier tool rounds.
  const textIndex = message.blocks.findIndex((block) => block.type === "text"
    && (block.sourceMessageId ?? message.id) === sourceMessageId);
  const index = textIndex < 0 ? message.blocks.length : textIndex;
  return [
    ...message.blocks.slice(0, index),
    {
      type: "thinking", id: `${sourceMessageId}-streaming-thinking`, sourceMessageId,
      body: reasoning, status: open ? "running" : "done"
    },
    ...message.blocks.slice(index)
  ];
};
