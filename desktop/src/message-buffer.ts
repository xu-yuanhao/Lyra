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
          ...(e.step ? {
            steps: upsert(previous?.steps, e.step),
            leadingSteps:previous?.text.trim()?previous.leadingSteps:(previous?.steps?.length??0)+(previous?.steps?.some(s=>s.id===e.step!.id)?0:1)
          } : {}),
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
    if (message.role === "user") {
      flush();
      groups.push({ message, previous: empty });
    } else if (message.text.trim()) {
      groups.push({ message, previous: pending.length ? pending : empty });
      pending = [];
    } else if (
      message.reasoning ||
      message.steps?.length ||
      message.sources?.length
    ) {
      pending.push(message);
    }
  }
  if (next !== "assistant") flush();
  return { groups, previous: pending.length ? pending : empty };
}
