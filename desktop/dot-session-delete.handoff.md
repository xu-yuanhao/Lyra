# 03 会话永久删除：协调者接线（不打包）

新增实现：`dot-session-delete.cjs` 的 `createDotSessionDeleteHandler({call})`、`src/dot-session-delete.tsx` 的 `DotSessionDelete` 和 `DotSessionDeleteRequest/Result/Api/Key`、`dot-session-delete.test.cjs`。目录是共享 checkout；本任务不改现有文件。

## 核心与风险边界

原 `native_backend/sessions.rs:delete_session` 成功响应为 `{sessionId,deleted:true}`，但未检查运行状态和存在性、忽略存储删除错误。原 `subagent.rs:delete_child_sessions` 只处理直接子会话。不能仅以宿主读前检查替代核心锁内校验。必须和协调者修正后的核心一起发布：核对存储归属、真实 ID、父/全部后代的运行及排队状态、工作目录/版本；安全隔离删除存储目录，禁止删除工作目录，保证失败时不复活或部分消失。修正核心又可返回 cleanupPending/metadataPending，二者均映射为 cleanupPending 告警；不可误报为可重试删除失败。不把项目路径、原生快照、原始错误、Token 等输出到可见诊断。保存/归档是会话属性；删除相应真实存储后无需额外模拟记录。

## IPC 与宿主

1. 在 `chatService` 中构造一个稳定上下文（不要为每个 IPC 调用创建新对象）；可在窗口重建时换新上下文以废止旧的确认。只允许 `handle` 的 index 顶层窗口，不允许其他 preload 或接收额外 renderer context。关闭窗口后不保留请求或监听。以下使用既有闭包数据：

```js
const {createDotSessionDeleteHandler} = require("./dot-session-delete.cjs");
const runDelete = createDotSessionDeleteHandler({call});
const deletionContext = {
  known: id => sessions.has(id) && !temporary.has(id),
  blocked: id => busy.has(id) || changing.has(id),
  acquire(id) {
    if (!sessions.has(id) || temporary.has(id) || busy.has(id) || changing.has(id)) return false;
    changing.add(id); return true;
  },
  release: id => changing.delete(id),
  forget(id) {
    const removed = new Set([id]);
    for (let previous = -1; previous !== removed.size;) {
      previous = removed.size;
      for (const [child, v] of temporary) if (removed.has(v.parent)) removed.add(child);
    }
    if (removed.has(selected)) select(null);
    if (removed.has(confirmation?.sessionId)) confirmation = undefined;
    for (const key of removed) { sessions.delete(key); temporary.delete(key); }
    // Notify the existing notification owner to discard any stale links for these exact IDs.
    // It must not reopen an unknown/deleted id from an old notification.
  }
};
const deleteSession = req => runDelete(req, deletionContext);
// Include deleteSession in chatService's returned object.
```

2. Main: `handle("dot-session-delete", service.deleteSession)`. Index preload only (never workspace/remote webpage): `api.deleteSession = (request) => ipcRenderer.invoke("dot-session-delete", request)` before expose. In API type add `deleteSession: import("./dot-session-delete").DotSessionDeleteApi;`.
3. Freshly read core returns id/workingDir/updatedAt/activeTurnId/follow/turnStatus. prepare validates ownership and state (no renderer path), returns single-use token scoped to host context and target; cancel invalidates token; commit revalidates then calls `agent.session.delete({sessionId,expectedWorkingDir,expectedUpdatedAt})`, returns only stable result. Never run rollback or operate on project files.
4. Cache coherence: invalidate or filter in-flight history/collection/search/page loads on success (existing generation counters); notifications.owns fallback in open() must not re-add deleted IDs (verify real session before authorization and clear stale inbox rows; avoid indefinitely accumulating tombstones). Refresh authoritative lists. Archives currently offer only restore; add a menu with both restore and permanent delete, retaining the restore click; do not make unarchive a prerequisite. Keep archived operations discoverable.

## 对话框与菜单

从 `src/index.tsx` 懒加载；不同菜单不要各挂一个对话框：

```tsx
const DeleteChat = lazy(() => import("./dot-session-delete").then(m => ({default: m.DotSessionDelete})));
const [deleting, setDeleting] = useState<Row>();
// Under session options’ DropdownMenuGroup; same action in archived row options:
<DropdownMenuItem variant="destructive" onClick={() => setDeleting(r)}>
  <Trash2 />{msg("dotSessionDelete.menu")}
</DropdownMenuItem>
// Outside menu content, the dialog is mounted only for the selected row.
{deleting && <Suspense fallback={null}><DeleteChat key={deleting.id}
  target={deleting} api={api.deleteSession} t={msg}
  onClose={() => setDeleting(undefined)}
  returnFocus={() => /* return the live row menu trigger, else new-chat trigger */ null}
  onDeleted={(id,pendingCleanup) => {
    setDeleting(undefined);
    setRows(prev => prev.filter(row => row.id !== id));
    colSet(prev => prev.filter(row => row.id !== id));
    colCursor(null); setSearch(false); revise(n => n+1);
    if (currentPage.current === id) {
      currentPage.current = undefined; ++generation.current; show(null);
      setEditing(undefined); setRetryPlan(undefined); sentUser.current = undefined;
      wait(false); key(n => n+1);
    }
    void refresh();
    if (pendingCleanup) fail(msg("dotSessionDelete.cleanup"));
  }}
/></Suspense>}
```

Use a ref attached to the existing row menu trigger for final focus on cancel/failure; if successful deletion detached that trigger, use the new-chat trigger. Reuse existing selection race protection: if another open request is underway, do not discard the new requested page after deleting the old page. If a temporary child of the deleted session is shown, clear it consistently with trusted `forget`. No list is optimistically changed on pending/error/cancel. The existing useLocale subscription updates labels without resetting the token.

UI: `components.json` base-rhea, installed preset resolves b27I2tlI without fallbacks. Existing patterns reuse shadcn Base UI Dropdown Menu and Alert Dialog. Official destructive confirmation: https://ui.shadcn.com/docs/components/base/alert-dialog#destructive ; original menu: https://ui.shadcn.com/docs/components/base/dropdown-menu . Preserve modal focus/keyboard behavior, unmount menu separately from dialog, cancel focus first, leave dialog open if mutation fails. On uncertain completion, refresh rather than retrying blindly. Register reachable combinations in ui-patterns.json; do not broadly refresh baselines.

## 翻译（由协调者分别并入现有词典，不随包重复发布）

zh.json:
```json
{
  "dotSessionDelete.menu": "永久删除…",
  "dotSessionDelete.title": "永久删除“{{title}}”？",
  "dotSessionDelete.warning": "会话及其关联的子会话记录将被永久删除，无法恢复。项目文件不会被删除。",
  "dotSessionDelete.cancel": "取消",
  "dotSessionDelete.confirm": "永久删除",
  "dotSessionDelete.pending": "正在删除…",
  "dotSessionDelete.invalid": "删除请求无效。请关闭此对话框并重试。",
  "dotSessionDelete.unknown": "此会话已不可用。请刷新会话列表。",
  "dotSessionDelete.busy": "会话仍在运行或正在更改。请在操作结束后重试。",
  "dotSessionDelete.failed": "未能确认删除结果。请刷新会话列表后再试。",
  "dotSessionDelete.stale": "会话或确认请求已改变。请关闭此对话框后重新确认。",
  "dotSessionDelete.cleanup": "会话已从列表移除，但部分清理或状态同步仍未完成。请重新打开应用后核对。"
}
```

en.json:
```json
{
  "dotSessionDelete.menu": "Delete permanently…",
  "dotSessionDelete.title": "Permanently delete “{{title}}”?",
  "dotSessionDelete.warning": "This chat and its associated child chat records will be permanently deleted. This cannot be undone. Project files won’t be deleted.",
  "dotSessionDelete.cancel": "Cancel",
  "dotSessionDelete.confirm": "Delete permanently",
  "dotSessionDelete.pending": "Deleting…",
  "dotSessionDelete.invalid": "This deletion request is invalid. Close the dialog and try again.",
  "dotSessionDelete.unknown": "This chat is no longer available. Refresh the chat list.",
  "dotSessionDelete.busy": "The chat is running or being changed. Try again when the operation finishes.",
  "dotSessionDelete.failed": "Deletion couldn’t be confirmed. Refresh the chat list before trying again.",
  "dotSessionDelete.stale": "The chat or its confirmation has changed. Close this dialog and confirm again.",
  "dotSessionDelete.cleanup": "The chat was removed, but some cleanup or state syncing is still pending. Reopen the app to verify."
}
```

## 回归

Windows 已通过 `node --test dot-session-delete.test.cjs`，1/1，真实隔离 lyrad 进程及临时会话库（未接触用户数据）：取消、二次确认重放拒绝、跨上下文拒绝、宿主运行态拒绝、确认后改名拒绝、当前及非当前删除、搜索/收藏/归档与重启持久性、相邻会话及项目哨兵文件保留。此验证使用运行时既有二进制；需在修正后的核心上复跑（尤其是核心 running/queued descendants、失败恢复、后续清理）。加入常规 node --test；不能覆盖或丢弃原有用例。Windows 真实对话框鼠标/键盘、失败留在确认框、焦点恢复、搜索/归档/项目列表刷新、窄窗口、语言切换、窗口关闭重开待协调者集成回归；macOS/Linux 未实测。勿把未验证项写成已通过。