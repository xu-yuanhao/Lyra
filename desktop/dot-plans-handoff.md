# 04 交接：项目任务 → 计划全文（临时，不随产品发布）

## 可信主进程

1. 在 main.cjs 的 projectPlans/projectTasks 后注册一次。只允许原有主聊天窗口 handle 校验；不可授予设置窗口、网页或通用 IPC。不要用 renderer 的路径或 sessionId 装配 context。

```js
const dispatchPlans = require("./dot-plans.cjs").createDotPlansHandler({call});
handle("dot-plans", req => dispatchPlans(req, {
  owner: chat.webContents,
  knownPlan: (projectId,planId) => plans.get(projectId)?.has(planId) === true,
  projectDirectory: id => service.projectDirectory(id),
  openReview: async sessionId => { emit({openSession:sessionId}); }
}));
```

projectPlans 只返回 { planId, title }；保留原有缓存用于筛选可见标识。每次真实操作再运行 projectDirectory（已重新核查项目）和 agent.plan.read 以及最小窗口 agent.session.readWindow；持久层和会话版本、归属匹配才准修改。不得从 arbitrary path 或任意 sessionId 构造权限。已打开的确认单绑定发送者、项目、计划、路径、会话、版本，五分钟，单次。旧核心忽略未知参数，因此**只有** plan.read 顶层 supportsCheckedMutation === true 才允许写，不能用版本字符串或软开关代替。agent.plan.delete 在锁/事务内核对 expectedSessionId/baseVersionId 与目录，并拒绝仍由活动计划、任务或运行中的会话引用的计划；仅历史计划可确认删除。revise 传 expectedWorkingDir、baseVersionId，省略 annotations，由核心在同一状态锁内原样保留。使用现有 plan_review gate；本功能只能跳转、不能批准。计划执行中不开放修订/删除。未经验证的读回不视为成功。

2. index.preload.cjs：在已有具名方法旁增加 `dotPlans: req => ipcRenderer.invoke("dot-plans", req)`（使用该文件现有 IPC 命名包装）。不要扩展 settings preload。src/api.ts 中 `import type {DotPlanAPI} from "./dot-plans"`，API 增加 `dotPlans: DotPlanAPI`。输入仅 action、projectId、planId 与 action 专属字段；返回为简要结果 discriminated union，未透传路径、历史、批注原文或内部错误。类型见 src/dot-plans.tsx。

3. 仅项目任务面板显示入口。在 project-dialog.tsx 中与现有项目任务 FieldGroup/VerticalArea 共用一个滚动区；不静态引入大功能。在文件顶层 lazy 导入：
```tsx
const DotPlans = lazy(() => import("./dot-plans").then(m=>({default:m.DotPlans})));
```
在已选择 plan 时（任务清单内容相邻处）加入：
```tsx
{mode === "projectTasks" && plan && !busy && <Suspense fallback={null}>
  <DotPlans api={api.dotPlans} projectId={id} planId={plan} t={msg}
    onDeleted={()=>{void load();}} onReviewOpened={close}/>
</Suspense>}
```
组件首次渲染只显示入口，全文按需读取；项目或计划变化立即释放旧视图与草稿。取消编辑不发 IPC，保存失败保留草稿；成功响应携带已验证的版本、正文与 metadataPending。若提交已成立而会话同步或刷新未完成，保留已提交的版本，明确显示无需再次保存。语言由 useLocale 与 t 在显示时求值，不重挂草稿。保存只修订，不推进审批；验证 pending gate 归属/版本后复用现有聊天审批。删除成功刷新原有计划列表/选项/任务。

## 资源：直接合并为 flat keys，不另建词典

### zh.json
```json
{
  "dotPlans.open": "查看计划全文",
  "dotPlans.body": "计划全文",
  "dotPlans.edit": "修订",
  "dotPlans.cancel": "取消",
  "dotPlans.save": "保存修订",
  "dotPlans.delete": "删除计划",
  "dotPlans.deleteTitle": "删除这份计划？",
  "dotPlans.deleteDescription": "计划、版本记录及其任务清单将永久删除。此操作无法撤销。",
  "dotPlans.review": "在会话中审批",
  "dotPlans.refresh": "重新读取",
  "dotPlans.reading": "正在读取计划",
  "dotPlans.details": "版本：{{version}} · 批注：{{count}}",
  "dotPlans.readOnly": "此计划当前只读。",
  "dotPlans.syncPending": "修订已保存，但会话同步尚未完成。不必再次保存。",
  "dotPlans.savedReloadFailed": "修订已保存，但未能刷新详情。请重新读取计划，无需再次保存。",
  "dotPlans.invalid": "计划请求无效。",
  "dotPlans.scope": "此计划不属于当前项目或会话。",
  "dotPlans.changed": "计划已更改或正在执行。请先保留草稿，再重新读取。",
  "dotPlans.unsupported": "当前核心只支持查看计划。",
  "dotPlans.failed": "无法完成计划操作。请重新读取后重试。"
}
```

### en.json
```json
{
  "dotPlans.open": "View full plan",
  "dotPlans.body": "Plan text",
  "dotPlans.edit": "Edit",
  "dotPlans.cancel": "Cancel",
  "dotPlans.save": "Save revision",
  "dotPlans.delete": "Delete plan",
  "dotPlans.deleteTitle": "Delete this plan?",
  "dotPlans.deleteDescription": "The plan, its version history and its task list will be permanently deleted. This cannot be undone.",
  "dotPlans.review": "Review in conversation",
  "dotPlans.refresh": "Reload",
  "dotPlans.reading": "Loading plan",
  "dotPlans.details": "Version: {{version}} · Annotations: {{count}}",
  "dotPlans.readOnly": "This plan is currently read-only.",
  "dotPlans.syncPending": "The revision was saved, but conversation sync is incomplete. No need to save it again.",
  "dotPlans.savedReloadFailed": "The revision was saved, but its details could not be refreshed. Reload the plan without saving again.",
  "dotPlans.invalid": "The plan request is invalid.",
  "dotPlans.scope": "This plan does not belong to the current project or session.",
  "dotPlans.changed": "The plan changed or is running. Keep a copy of your draft, then reload.",
  "dotPlans.unsupported": "This runtime supports viewing plans only.",
  "dotPlans.failed": "The plan operation failed. Reload and try again."
}
```

## UI 与验收

复用 project-dialog.tsx 原有 FieldGroup/Field/FieldLabel/FieldDescription、共享 Notice，官方 Textarea 和 Base AlertDialog 的完整 Header/Title/Description/Footer/Cancel/Action，保留原窗口滚动容器，无附加侧栏或外观。来源：https://ui.shadcn.com/docs/components/base/field ，https://ui.shadcn.com/docs/components/base/alert-dialog ，https://ui.shadcn.com/docs/components/base/textarea 。项目预设 b27I2tlI 无回退。将本入口及新源码纳入 auditui，按官方来源核对并逐项评估，无需调整生成文件。

将 `dot-plans.test.cjs` 加入常规测试清单。独立运行 `node --test dot-plans.test.cjs`，必须加载校验过的新版隔离核心。使用两个同名叶目录的临时真实项目、真实会话数据库合成初始快照并通过真实 agent.plan.revise 建立两份计划；测试旧基线、无关字段、撤销确认、他窗重放、保留批注、持久化与不同项目隔离；旧版 daemon 必然在「checked mutations」缺少能力握手处失败，不会把降级当通过。最终 Electron 回归请实际打开两个项目任务清单，验证全文、输入后取消、保存、审批入口、删除确认取消与确认删除、语言热切换、关窗重开、焦点和窄屏，及原有项目文件与邻近计划不变。Windows 原生 UI、macOS/Linux 均须按实测区分。