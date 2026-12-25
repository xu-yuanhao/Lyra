# 07 记忆详情：集成交接（不随产品发布）

Windows 上已验证的独立交付文件：desktop/dot-memory-details.cjs、desktop/src/dot-memory-details.tsx、desktop/dot-memory-details.test.cjs、desktop/dot-memory-details-native.test.cjs。本文件只用于接线，勿作为产品资源。

## 模块、类型、宿主权限
- 主进程：`const {createDotMemoryDetailsHandler} = require("./dot-memory-details.cjs"); const memoryDetails = createDotMemoryDetailsHandler({call, msg, exportDir:path.join(home,"runtime","exports"), showItemInFolder: p => shell.showItemInFolder(p)});`
- 只在原有已验证的设置主框架内调用：`handle("dot-memory-details", request => memoryDetails(request, trustedMemoryContext(request.action)), true);`。复用 main.cjs 的 sender/mainFrame/URL/设置控制器校验，不暴露 Electron 事件或通用调用。
- trustedMemoryContext 由主进程维护，不能通过 IPC 参数扩展或覆盖。owner 用当前 settings.webContents 对象，isCurrent 捕获此设置页的世代、当前绑定对象和状态，返回 false 若离开会话/维护页、切换、标签或窗口关闭。这里的 isCurrent 是同步函数。开始另外一次读取或关闭时必须撤销旧上下文，防止延时操作在新页面生效。
- 会话入口：仅从原 memories/sessions 列表真实 agent.session.list 的本页返回值缓存可访问的 id，项目内入口先按可信项目过滤。现有 session 点击在该列表验证通过后，用 agent.session.read({sessionId:id}) 查权威快照，核对 id、workingDir、workingDirIsHome 和核心 agent.projects.list 的 path/aliases 归属（Windows canonical 路径按原项目方法处理）；由主进程记录 `{owner,sessionId:id,workingDir:snapshot.workingDir ?? null,projectId:权威项目ID或null,isCurrent}`，然后挂载详情组件。已有项目范围与权威归属冲突时拒绝；未分配与 home 不得推导为已分配项目。针对已归档会话沿用现有支持，不要接受未授权的任意 sessionId。保持原有受信设置管理入口可选择用户明确打开的其他项目会话。不得以渲染器传来的 projectId/workingDir 绑定或修改范围。选中请求 pending 时更新 generation，丢弃旧结果。原 session 处理器中的未限定 turn 的 selected 与其 React 行一并移除；旧 session report 若继续读取 audit，不向新组件透传其原始内容。
- 新请求只有 `{action:"turns",sessionId}`、`{action:"explain",sessionId,turnId}`、`{action:"reveal",ticket}`。类型见 DotMemoryAPI。每次查轮次都重新核验当前会话及快照内 runtimeTurns[].sessionId/runtimeTurnId。明细明确传 turnId，不回退到“最近一次”。只投影记录中的全局/本项目指标和依据；不展示无归属旧项目记忆，不修改其原始记录。若没有可信 scope，则失败关闭。全局旧记录没有 scope 的不自动暴露或重分配。
- 导出保留维护页原有隐私说明和确认逻辑。于 **现有** preferences.cjs 的 export/projectFiles 分支内开始一次受限导出；不得新增可调用 export 的 IPC action。给 preferences 工厂注入可选 beginExport 回调；实际应用必须传入，未接入的旧调用方保留现有返回契约供已存在的隔离测试。
```js
const finish = beginExport?.(action); // host-only 绑定当前维护页和世代
const result = await invoke(action === "export" ? "exportAudit" : "exportLayerProjections");
if (finish) return await finish(result);
// 老测试和非集成调用才使用原有纯显示路径，不可将显示路径用于 reveal。
```
主进程给 beginExport 注入 `kind => memoryDetails.beginExport(kind, trustedMaintenanceContext())`。该 context 只用于确认后的现有全局维护入口，含 `{owner,allowGlobalExport:true,isCurrent}`，不含 sessionId/projectId。退出维护、其他页激活、设置 tab/窗口关闭时 `memoryDetails.clear(owner)`。两种核心导出本就是全局，忽略传入的 scope；禁止把此能力标为项目私有或挂到聊天入口。仅返回本次核心结果中已知字段的真实文件名及临时 ticket。没有通用路径打开接口，主进程重新验证真实目录、文件类型、身份和时间戳；移动、替换和旧批次均失败。Electron 的 showItemInFolder 调用表示已请求系统定位，不表示窗口获得焦点。
- 设置 preload 只新增 `memoryDetails: req => ipcRenderer.invoke("dot-memory-details",req)`。定义 Settings API 和 PreferencesAPI 的 `memoryDetails: DotMemoryAPI`（type-only import）；不要引入 window 到子组件。`DotMemoryDetails` 在已有 session report 的 ItemGroup 之后替换旧的 memSelected 行。`<DotMemoryDetails key={detail.id} sessionId={detail.id} api={api.memoryDetails} t={msg}/>`。api 为稳定引用。仅在会话详情打开时加载，可通过 React.lazy(() => import("./dot-memory-details").then(m => ({default:m.DotMemoryDetails}))) 和现有 Suspense。
- 维护页原确认返回后 storing `result.files` 到组件状态，在原 note 附近渲染 `<DotMemoryExportFiles files={files} api={api.memoryDetails} t={msg}/>`，不重复显示路径或新设导出按钮。每次重新提交、切换页、关闭或失败清掉旧 files；非导出操作沿用原逻辑。设置入口及导出不额外启用服务、不触碰旧版。
- 本机 shadcn preset resolve 已核对 b27I2tlI，无 fallback。沿用已登记的设置侧栏与原记忆详情，不新增 block 或窗口。轮次选择直接复用 settings-choice 的 Choices/Field/Select，记录沿用原 ItemGroup > Item > ItemContent/ItemTitle，空态/错误用现有 Empty/Notice 而非重做。来源 https://ui.shadcn.com/docs/components/base/select 、https://ui.shadcn.com/docs/components/base/item 、https://ui.shadcn.com/blocks/sidebar 。更新 ui-patterns.json 精确声明新增真实入口和上述组合，不放宽原有审计。

## 词条（平铺键；只合入现有 zh/en，不增加运行时词典）
zh.json
```json
{
  "dotMemoryDetails.turn": "轮次",
  "dotMemoryDetails.turnNumber": "第 {{number}} 轮",
  "dotMemoryDetails.selected": "采用的记忆",
  "dotMemoryDetails.noTurns": "这段会话还没有轮次。",
  "dotMemoryDetails.empty": "本轮没有可显示的采用记录。",
  "dotMemoryDetails.noRecord": "核心没有记录本轮的记忆注入。",
  "dotMemoryDetails.scopeGlobal": "全局记忆",
  "dotMemoryDetails.scopeProject": "项目记忆",
  "dotMemoryDetails.score": "得分",
  "dotMemoryDetails.match": "匹配依据",
  "dotMemoryDetails.pair": "{{label}}：{{value}}",
  "dotMemoryDetails.reveal": "显示文件位置",
  "dotMemoryDetails.unavailable": "找不到本次导出的原文件。请重新导出。",
  "dotMemoryDetails.denied": "所选记忆详情已失效或不在此范围。",
  "dotMemoryDetails.failed": "无法读取此轮次的记忆详情。",
  "dotMemoryDetails.retry": "重试",
  "dotMemoryDetails.loading": "正在读取记忆详情",
  "dotMemoryDetails.fts": "全文匹配",
  "dotMemoryDetails.vector": "向量匹配",
  "dotMemoryDetails.metadata": "元数据匹配",
  "dotMemoryDetails.graph": "关联图匹配",
  "dotMemoryDetails.ftsScore": "全文匹配分",
  "dotMemoryDetails.vectorScore": "向量匹配分",
  "dotMemoryDetails.metadataRelevance": "元数据相关性",
  "dotMemoryDetails.confidenceBoost": "置信度加分",
  "dotMemoryDetails.accessFrequencyBoost": "访问频率加分",
  "dotMemoryDetails.graphBoost": "关联加分",
  "dotMemoryDetails.recencyBoost": "近期性加分",
  "dotMemoryDetails.decayPenalty": "衰减扣分",
  "dotMemoryDetails.contradictionPenalty": "矛盾扣分",
  "dotMemoryDetails.finalScore": "最终得分",
  "dotMemoryDetails.halfLifeDays": "半衰期（天）",
  "dotMemoryDetails.ageDays": "已存在天数",
  "dotMemoryDetails.retention": "保留系数"
}
```
en.json
```json
{
  "dotMemoryDetails.turn": "Turn",
  "dotMemoryDetails.turnNumber": "Turn {{number}}",
  "dotMemoryDetails.selected": "Selected memory",
  "dotMemoryDetails.noTurns": "This session has no turns yet.",
  "dotMemoryDetails.empty": "No selected memories to display for this turn.",
  "dotMemoryDetails.noRecord": "No memory injection was recorded for this turn.",
  "dotMemoryDetails.scopeGlobal": "Global memory",
  "dotMemoryDetails.scopeProject": "Project memory",
  "dotMemoryDetails.score": "Score",
  "dotMemoryDetails.match": "Matched by",
  "dotMemoryDetails.pair": "{{label}}: {{value}}",
  "dotMemoryDetails.reveal": "Show in folder",
  "dotMemoryDetails.unavailable": "The original exported file is unavailable. Export it again.",
  "dotMemoryDetails.denied": "The selected memory details are stale or outside this scope.",
  "dotMemoryDetails.failed": "Could not read memory details for this session or turn.",
  "dotMemoryDetails.retry": "Retry",
  "dotMemoryDetails.loading": "Loading memory details",
  "dotMemoryDetails.fts": "Full-text match",
  "dotMemoryDetails.vector": "Vector match",
  "dotMemoryDetails.metadata": "Metadata match",
  "dotMemoryDetails.graph": "Graph match",
  "dotMemoryDetails.ftsScore": "Full-text score",
  "dotMemoryDetails.vectorScore": "Vector score",
  "dotMemoryDetails.metadataRelevance": "Metadata relevance",
  "dotMemoryDetails.confidenceBoost": "Confidence boost",
  "dotMemoryDetails.accessFrequencyBoost": "Access frequency boost",
  "dotMemoryDetails.graphBoost": "Graph boost",
  "dotMemoryDetails.recencyBoost": "Recency boost",
  "dotMemoryDetails.decayPenalty": "Decay penalty",
  "dotMemoryDetails.contradictionPenalty": "Contradiction penalty",
  "dotMemoryDetails.finalScore": "Final score",
  "dotMemoryDetails.halfLifeDays": "Half-life (days)",
  "dotMemoryDetails.ageDays": "Age (days)",
  "dotMemoryDetails.retention": "Retention"
}
```

## 测试
desktop 下运行 `node --test dot-memory-details.test.cjs dot-memory-details-native.test.cjs memory-isolation.test.cjs`。各自单独运行 Windows 通过：2、1、1 项；注册所有新增测试到常规测试。真实 lyrad、真实数据库和注入，两项目同末级目录、A 两轮和 B 一轮、全局和项目记录；本地确定性测试模型仅生成 OK，不替代真实核心。空记录原因、禁止未分配/跨项目/过期/伪造路径、真实全局导出文件、移动/替换、旧令牌和其他窗口拒绝。无真实用户数据、未重启现有应用。测试直接使用 target/debug/lyrad.exe；原测试进程恢复只终止自身临时进程。
待协调者完成整合后验证：真实维护确认与列表选择、英中切换、tab 关闭重开、并发与过期恢复、键盘切换、窄窗长内容、系统文件管理器定位、常规全套和 UI 登记。macOS/Linux 尚未真机验证。没有 Rust 改动。