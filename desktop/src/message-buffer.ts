import type { MessageData, Update } from "./api";

export function upsert<T extends { id: string }>(rows: T[] = [], row: T) {
  return rows.some((r) => r.id === row.id)
    ? rows.map((r) => (r.id === row.id ? row : r))
    : [...rows, row];
}
export function split(rows: MessageData[]) {
  return { history: rows.slice(0, -1), last: rows.at(-1) };
}
export function merge(state: ReturnType<typeof split>, e: Update) {
  let id = e.message?.id || e.messageId;
  if (!id && e.step) {
    const owns = (m?: MessageData) =>
      m?.steps?.some((t) => t.id === e.step?.id);
    id = owns(state.last) ? state.last?.id : state.history.findLast(owns)?.id;
  }
  if (!id) return state;
  const { history, last } = state;
  const update = (previous?: MessageData): MessageData =>
    e.message
      ? previous?.steps || previous?.reasoning
        ? { ...previous, ...e.message }
        : e.message
      : {
          ...previous,
          ...(e.step
            ? {
                steps: upsert(previous?.steps, e.step),
                leadingSteps: previous?.text.trim()
                  ? previous.leadingSteps
                  : (previous?.steps?.length ?? 0) +
                    (previous?.steps?.some((s) => s.id === e.step!.id) ? 0 : 1),
              }
            : {}),
          ...(e.reasoningDelta
            ? { reasoning: (previous?.reasoning ?? "") + e.reasoningDelta }
            : {}),
          sources: e.sources ?? previous?.sources,
          id,
          role: "assistant",
          text: (previous?.text ?? "") + (e.delta ?? ""),
        };
  if (last?.id === id) return { history, last: update(last) };
  const i = history.findLastIndex((m) => m.id === id);
  if (i < 0)
    return { history: last ? [...history, last] : history, last: update() };
  const copy = history.slice();
  copy[i] = update(copy[i]);
  return { history: copy, last };
}

// The runtime may commit several assistant records per reply. Keep the raw
// records intact for deltas and pagination, and group only for presentation.
const empty: MessageData[] = [];
export function groupHistory(
  history: MessageData[],
  next?: MessageData["role"],
  nextTurn?: string,
) {
  const groups: { message: MessageData; previous: MessageData[] }[] = [];
  let pending: MessageData[] = [];
  function flush() {
    const message = pending.pop();
    if (message)
      groups.push({ message, previous: pending.length ? pending : empty });
    pending = [];
  }
  for (const message of history) {
    const id = pending.at(-1)?.turnId;
    if (
      message.role === "user" ||
      (id && message.turnId && id !== message.turnId)
    )
      flush();
    if (message.role === "user") groups.push({ message, previous: empty });
    else if (
      message.text.trim() ||
      message.reasoning ||
      message.steps?.length ||
      message.sources?.length
    )
      pending.push(message);
  }
  const lastTurn = pending.at(-1)?.turnId;
  if (next !== "assistant" || (nextTurn && lastTurn && lastTurn !== nextTurn))
    flush();
  return { groups, previous: pending.length ? pending : empty };
}

type Step = NonNullable<MessageData["steps"]>[number];
type Part = { id: string } & (
  | { type: "text"; message: MessageData }
  | { type: "reasoning"; text: string; running: boolean }
  | { type: "steps"; steps: Step[] }
);

// Only adjacent actions may merge. A comment, reasoning or reply ends a run.
export function workParts(
  previous: MessageData[],
  message: MessageData,
  streaming: boolean,
) {
  const parts: Part[] = [];
  function append(step: Step) {
    const last = parts.at(-1);
    const other = last?.type === "steps" ? last.steps[0] : undefined;
    if (
      last?.type === "steps" &&
      other &&
      (other.kind || other.title) === (step.kind || step.title)
    )
      last.steps.push(step);
    else parts.push({ type: "steps", id: "step:" + step.id, steps: [step] });
  }
  for (const m of [...previous, message]) {
    if (m.reasoning)
      parts.push({
        id: "thought:" + m.id,
        type: "reasoning",
        text: m.reasoning,
        running: streaming && m === message && !m.text && !m.steps?.length,
      });
    const steps = m.steps ?? [],
      before = m.leadingSteps ?? 0;
    steps.slice(0, before).forEach(append);
    if (m !== message && m.text.trim())
      parts.push({ id: "text:" + m.id, type: "text", message: m });
    if (m !== message || !streaming || !m.text.trim())
      steps.slice(before).forEach(append);
  }
  return parts;
}
