import type { API, Row, Page } from "../../../desktop/src/api";
export function createSessionHost(zh: boolean) {
  const local = zh ? "本页体验" : "Local preview";
  const desktopOnly = zh
    ? "此操作需要 Lyra 桌面版。"
    : "This action requires Lyra desktop.";
  const sessions = new Map<string, { row: Row; page: Page }>();
  const drafts = new Map<string, string>();
  const confirmations = new Map<string, string>();
  function read(id: string) {
    const item = sessions.get(id);
    if (!item) throw Error(zh ? "找不到会话" : "Conversation unavailable");
    return item;
  }
  const unavailable = async () => {
    throw Error(desktopOnly);
  };
  const api: Partial<API> = {
    seenCompletions: () => [],
    saveSeenCompletions: () => {},
    readDraft: (key) => drafts.get(key) ?? "",
    saveDraft: (key, value) => {
      if (value) drafts.set(key, value);
      else drafts.delete(key);
    },
    subscribe: () => () => {},
    projects: async () => [],
    gates: async () => [],
    browsers: async () => [],
    notifications: async () => ({ revision: 0, unread: 0, rows: [] }),
    model: async () => ({
      current: "local",
      options: [{ id: "local", provider: "Lyra", label: local, model: local }],
    }),
    policy: async (mode) => (mode ? unavailable() : "approval"),
    adminSession: async (action) =>
      action === "status" ? { active: false, native: false } : unavailable(),
    history: async (query = "", offset = 0, collection = "active") => {
      const q = query.trim().toLocaleLowerCase();
      const rows = [...sessions.values()]
        .reverse()
        .filter(
          ({ row, page }) =>
            (collection === "all" ||
              (collection === "archived"
                ? row.archived
                : !row.archived && (collection !== "saved" || row.saved))) &&
            (!q ||
              [row.title, ...page.messages.map((m) => m.text)].some((v) =>
                v.toLocaleLowerCase().includes(q),
              )),
        )
        .map(({ row }) => ({ ...row }));
      return {
        rows: rows.slice(offset, offset + 30),
        next: rows.length > offset + 30 ? offset + 30 : null,
      };
    },
    open: async (id) => (id ? structuredClone(read(id).page) : null),
    page: async (id) => structuredClone(read(id).page),
    send: async (id, project, text, ids) => {
      if (ids.length || project || !text.trim() || text.length > 64000)
        return unavailable();
      const key = id ?? crypto.randomUUID();
      const item = id
        ? read(id)
        : ({
            row: {
              id: key,
              title: text.trim().slice(0, 70),
              saved: false,
              archived: false,
              canBind: false,
            },
            page: {
              id: key,
              project: "",
              running: false,
              status: "",
              messages: [],
            },
          } satisfies { row: Row; page: Page });
      const page: Page = item.page;
      page.messages.push({ id: crypto.randomUUID(), role: "user", text });
      confirmations.delete(key);
      sessions.delete(key);
      sessions.set(key, item);
      return { id: key };
    },
    updateChat: async (id, action, title) => {
      const { row } = read(id);
      if (action === "rename" && title?.trim()) row.title = title.trim();
      else if (action === "save" || action === "unsave")
        row.saved = action === "save";
      else if (action === "archive" || action === "restore")
        row.archived = action === "archive";
      else return unavailable();
      confirmations.delete(id);
    },
    deleteSession: async (request) => {
      const { sessionId: id } = request;
      if (!sessions.has(id)) return { kind: "error", reason: "unknown" };
      if (request.action === "prepare") {
        const token = crypto.randomUUID();
        confirmations.set(id, token);
        return { kind: "ready", sessionId: id, token };
      }
      if (confirmations.get(id) !== request.token)
        return { kind: "error", reason: "stale" };
      confirmations.delete(id);
      if (request.action === "cancel") return { kind: "cancelled" };
      sessions.delete(id);
      drafts.delete("session:" + id);
      return { kind: "deleted", sessionId: id, cleanupPending: false };
    },
  };
  return {
    languageBridge: { initial: zh ? "zh" : "en", subscribe: () => {} },
    chat: new Proxy(api, {
      get: (target, key) =>
        Object.hasOwn(target, key) ? Reflect.get(target, key) : unavailable,
    }),
  };
}
