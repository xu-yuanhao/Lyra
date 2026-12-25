# 05 主动提醒：协调者接线（不随产品发布）
仅新增 dot-proactive.cjs、src/dot-proactive.tsx、dot-proactive.test.cjs 和本说明。共享模块由协调者修改。

## 权威事件与边界
唯一已证实可产出事件的业务路径：memory_autonomy.rs 的 process_extracted_candidate → 高置信记忆冲突 → 配置闸门 → create_proactive_event → memory.sqlite。memory_store 为真持久化。agent.runtime 的 {kind:"proactiveChanged"} 是无数据提示，不是事件来源。agent.proactive.list({status:"pending",limit:500}) 返回权威开关、禁用类型、事件和新核心 openSessionVersion:2。关闭功能或禁用某触发器时不显示；每次操作重新读取。只传当前最多 100 项必要文案，不暴露 source 原始数据。新核心确保真实关联会话重用、拒绝失效目标、未关联才创建且幂等。旧核心只允许安全查询、忽略，不调用错误的 openSession。不要使用虚构计时器或添加轮询。原 Unix scheduler 每 30 秒只查询并丢弃列表，不据此产出定时提醒；Windows 入口不启动该 companion。scheduled_reminder 注册项不是已实现的调度数据模型；无触发条件不应杜撰。

## 主进程、已有通知中心
1. notifications.cjs 导入 reconcileDotProactiveRows。注入一个通过已有 schedule/commit 的方法：
```js
let proactiveReady = false;
function replaceProactive(incoming) {
  return schedule(async () => {
    const next = reconcileDotProactiveRows(rows,incoming);
    const initial = !proactiveReady;
    proactiveReady = true;
    try {
      if (JSON.stringify(next)!==JSON.stringify(rows)) await commit(next,false);
      else if(initial){ revision++; emit(snapshot()); }
    } catch(e) { if(initial) proactiveReady=false; throw e; }
  });
}
```
将 replaceProactive 加到 notifications 的返回对象，普通通知流程不变。snapshot 的可见列表取 rows.filter(r => !r.proactiveId || (proactiveReady && !r.proactiveHidden))，由可见列表计算 unread。已有文件读入时可保留只含主机字段的专属行；等待 refresh 成功之前不要向 renderer 显示旧行。read-all 仍通过同一 commit；clear-read 对已读 proactive 行写入持久化 proactiveHidden:true，而不是删除后下一次从核心复活；其他行仍按现有规则清除。通用 read 不得接受 proactiveId；owns(sessionId) 只检查非 proactive 行且有效的 ID。清理已移除 session 时触发 refresh 不可凭 renderer 给出的 id 删除提醒。refresh 的 commit 总是 fresh=false，不产生第二套系统通知，正常通知仍按现有机制发出。禁用或移除通知行后 unread 一致，重放不会取消用户已读或清除状态。多个提示合并且队列不阻塞原有 inbox 事务。
2. main.cjs 中同一 home 对应的核心连接、inbox、service 建立后：
```js
const {createDotProactiveHandler}=require("./dot-proactive.cjs");
dotProactive=createDotProactiveHandler({
  call,msg,replaceRows:inbox.replaceProactive,
  allowsSource:id=>!!service && !service.isTemporary(id)
});
const refreshProactive=()=>dotProactive.refresh().catch(()=>console.warn(msg("dotProactive.unavailable")));
await refreshProactive(); // 首次以及重连；旧行在验证前不可见
handle("dot-proactive", q=>{
  const owner=chat;
  return dotProactive(q,{
    isCurrent:()=>!!owner && owner===chat && !owner.isDestroyed(),
    canOpenLinked:id=>service.checkProactiveSession(id),
    acceptSession:(id,eventId,created)=>service.acceptProactiveSession(id,eventId,created)
  });
});
```
connection 回调在转入原 inbox 之前，对 name==="agent.runtime" && e.kind==="proactiveChanged" 使用非阻塞 void dotProactive?.refresh().catch(...)。现有配置写入成功和通知中心主动打开时也调用 refresh；配置提交若延迟，请以核心可见状态为准。before-quit 先等待 dotProactive.drain() 再等 inbox.drain()。不要以 sessionSnapshot 或其它事件 payload 直接构造通知或把数据转发给渲染器。已有设置/外部窗口与 renderer 禁止调用。
3. chat.cjs 在 closure 内构造两个仅供可信主机调用的方法。checkProactiveSession(id) 调用 agent.session.readWindow({sessionId:id,messageLimit:1,toolOutputPreviewChars:1})，确保返回 s.id===id、非 ephemeral、非 temporary.has(id)，保留已有账户/可进入会话的其他校验；对 missing/error 返回 false。acceptProactiveSession(id,eventId,created) 再读取该真实窗口；若 created 必须核实 s.proactive?.eventId===eventId（若 readWindow 无该字段，则专门用受信任的完整 read 或 host 读取原生 openSession.snapshot 直接比对，不降低验证），成功后 sessions.add(id)，使原有 open(id) 入口可用；这两个方法绝不暴露到 preload。已有会话来自核心已核实所属的事件，不需渲染器提供任何路径、sessionId 或项目。
4. index.preload.cjs 暴露 dotProactive:(q)=>ipcRenderer.invoke("dot-proactive",q)，settings preload 不增加权限。src/api.ts 的 API 增加 dotProactive:DotProactiveAPI；Inbox.rows 类型增加 proactiveId?:string、openReady?:boolean。sessionId 仍为 string，专属行固定空串，不用它跟进会话。
5. src/notifications.tsx 在此已有懒加载模块中导入 DotProactive。ItemGroup 的 map 仅在 row.proactiveId 时使用以下分支，否则复用原普通 Item。保持父层 Notice、useLocale、Dialog 及单一滚动边界：
```tsx
if(row.proactiveId) return <DotProactive key={row.id}
  row={{...row,proactiveId:row.proactiveId}} api={api.dotProactive} t={msg}
  open={open} onError={fail} />;
```
进入专属行后调用已有 open(sessionId)；忽略后保留原窗口，支持 Tab/ESC。可选 onDismiss={()=>...} 将焦点恢复至该通知中心下一条可操作行或可聚焦的 DialogHeading。对话框打开时一次性 api.dotProactive({action:"list"})，不设定时器。沿用 desktop/ui-patterns.json 的 notifications 既有官方 Dialog / Item / Badge / Button / Empty / ScrollArea 组合，添加 DotProactive 分支和可达性回归，不添加设计体系、图标主题或新的浮层。核实 preset b27I2tlI（fallbacks:[]）及 https://ui.shadcn.com/docs/components/base/item 、 https://ui.shadcn.com/docs/components/base/dialog 。

## 成对词条（平面 key）
| Key | zh | en |
|---|---|---|
| dotProactive.open | 进入会话 | Open chat |
| dotProactive.dismiss | 忽略 | Dismiss |
| dotProactive.upgrade | 当前核心不支持安全打开此提醒的关联会话。 | This runtime cannot safely open the chat linked to this reminder. |
| dotProactive.unavailable | 暂时无法更新提醒，请重试。 | Could not update reminders. Try again. |
| dotProactive.expired | 此提醒已不可用。 | This reminder is no longer available. |
| dotProactive.missingSession | 关联会话已不可用。 | The linked chat is no longer available. |
| dotProactive.unread | 未读 | Unread |
| dotProactive.conflictTitle | 有一项记忆冲突需要确认 | A memory conflict needs review |
| dotProactive.conflictReason | 新提取的记忆与已有长期记忆不一致。 | A newly extracted memory conflicts with an existing durable memory. |

## 测试
将 dot-proactive.test.cjs 纳入常规 Node 测试入口。命令 node --test dot-proactive.test.cjs（仅临时 home、真实守护进程、合成 SQLite 测试种子、真实读写和重开）。Windows 集成验收必须配置 $env:LYRA_REQUIRE_PROACTIVE_V2="1" 并使 runtime.connect 确实启动新构建；旧构建中安全降级仅验证不调用有问题的 openSession，不等于通过新契约。另跑 cargo test -p lyra-agent-runtime memory_conflict_auto_supersedes_low_confidence_and_confirms_high_confidence 核查真实业务生产者；须配置隔离 LYRA_AGENT_RUNTIME_HOME 并验证核心版本。fixture 注入不是 scheduler 自动产生提醒。在 Electron 新建临时 profile 后，测试真实中心入口、已读/清除、重复事件、关闭重开、切换语言、跨会话拒绝和两种按钮的焦点。macOS/Linux 及 Electron 最终验收属协调者。