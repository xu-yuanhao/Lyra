# dot-usage 集成交接（仅供协调者，不随产品发布）

1. 在 desktop 下用现有 pnpm exec shadcn preset resolve --json 检查 b27I2tlI 无回退，再由协调者执行 pnpm exec shadcn add chart（禁止覆盖已有 UI 源码；先备份、核对依赖、仅接收缺少的官方 chart.tsx 和 recharts）。官方 chart 当前使用 Recharts 3。记录新增 registry 源与实际文件哈希到原有审计清单；不能整份重录。使用官方 chart-line-dots 组成 Card → ChartContainer → LineChart；设置页保留现有宿主导航、Choices、FieldGroup、Notice、Empty。图表不做填空插值、动画或双轴滚动；每日筛选在图外向键盘与读屏提供等价精确读数。行数据无上报以 null 留空；明确上报的 0 表示零。范围仅影响日趋势和区间活跃天数，全历史摘要明确标注。参考 https://ui.shadcn.com/charts/line ，https://ui.shadcn.com/blocks/dashboard-01 ，https://ui.shadcn.com/docs/components/base/chart 。

2. main.cjs 在 call 和 handle 可用处：
```js
const dotUsage = require("./dot-usage.cjs").createDotUsageHandler({ call, msg });
handle("dot-usage", dotUsage, true);
```
仅限 settings 主 frame。该窄接口不接受 sessionId、路径、项目、时区或任意 method。宿主读取 IANA 时区，每时区/本地日以及 30 秒窗口共用在途与已完成的 365 日数据；范围切换不触发重复扫描。成功删除会话后以及会话核心状态终结时，调用 dotUsage.invalidate()；如果更换 core，请重建 handler 或 invalidate。托管核心出错不向 renderer 泄露原始错误。运行时原始 totals 与 coverage 是全历史（不是范围总量），不尝试把缺失的逐日类别推算出来。核心本身只给出整轮 coverage；部分上报只呈现 core 统计的下限，不宣称字段逐个完整。

3. settings.preload.cjs 增加 dotUsage: request => ipcRenderer.invoke("dot-usage", request)。不应加到 chat bridge。settings-panel.tsx 导入 type DotUsageApi from ./dot-usage，给其现有 API 类型增加 dotUsage: DotUsageApi。用 React.lazy(() => import("./dot-usage")) 加入名为 dotUsage.title（配已有 Lucide 趋势图标）的设置分栏。仅当当前选择时挂载：
```tsx
<Suspense fallback={<Spinner aria-label={msg("dotUsage.loading")} />}>
  <DotUsage api={api.dotUsage} t={msg} />
</Suspense>
```
重输语言和日期无须重置范围，组件卸载时丢弃过期响应。现有设置 panel 的公共滚动区是唯一页面滚动区。接口类型为 DotUsageRequest / DotUsageResult / DotUsageApi / DotUsageKey，位于 src/dot-usage.tsx。请求 {action:"read",days:28|90|365}；结果包含 timeZone,start,end,buckets[{date,active,tokens:number|null}],activeDays,all，all 是剔除 ephemeral/deleted 且包含 archived 的设备级全历史摘要。

4. 合并扁平键入 desktop/zh.json：
```json
{
  "dotUsage.title": "使用统计",
  "dotUsage.range": "日期范围",
  "dotUsage.lastDays": "过去 {{days}} 天",
  "dotUsage.trend": "每日已上报用量",
  "dotUsage.rangeLabel": "{{start}} 至 {{end}}（{{zone}}）",
  "dotUsage.activeDays": "所选范围内共 {{days}} 个活跃日",
  "dotUsage.allTime": "全历史统计",
  "dotUsage.input": "已上报输入词元",
  "dotUsage.output": "已上报输出词元",
  "dotUsage.cacheRead": "缓存读取词元",
  "dotUsage.cacheWrite": "缓存写入词元",
  "dotUsage.allActive": "活跃天数",
  "dotUsage.coverage": "有 {{reported}} / {{eligible}} 轮模型调用上报了用量。",
  "dotUsage.partial": "其中 {{n}} 轮仅有部分用量，合计不包含未上报的部分。",
  "dotUsage.unreported": "未上报",
  "dotUsage.tokens": "已上报词元",
  "dotUsage.empty": "还没有会话记录",
  "dotUsage.loading": "正在读取用量",
  "dotUsage.retry": "重试",
  "dotUsage.date": "查看本地日期",
  "dotUsage.invalidRequest": "不支持的用量查询。",
  "dotUsage.readFailed": "无法读取用量统计，请重试。"
}
```
合并扁平键入 desktop/en.json：
```json
{
  "dotUsage.title": "Usage",
  "dotUsage.range": "Date range",
  "dotUsage.lastDays": "Last {{days}} days",
  "dotUsage.trend": "Daily reported usage",
  "dotUsage.rangeLabel": "{{start}} to {{end}} ({{zone}})",
  "dotUsage.activeDays": "Active days in this range: {{days}}",
  "dotUsage.allTime": "All-time totals",
  "dotUsage.input": "Reported input tokens",
  "dotUsage.output": "Reported output tokens",
  "dotUsage.cacheRead": "Cache read tokens",
  "dotUsage.cacheWrite": "Cache write tokens",
  "dotUsage.allActive": "Active days",
  "dotUsage.coverage": "Usage was reported for {{reported}} of {{eligible}} eligible turns.",
  "dotUsage.partial": "{{n}} turns have partial telemetry; totals exclude unreported usage.",
  "dotUsage.unreported": "Not reported",
  "dotUsage.tokens": "Reported tokens",
  "dotUsage.empty": "No session history yet",
  "dotUsage.loading": "Loading usage",
  "dotUsage.retry": "Retry",
  "dotUsage.date": "Inspect local date",
  "dotUsage.invalidRequest": "Unsupported usage request.",
  "dotUsage.readFailed": "Could not read usage. Try again."
}
```

5. 常规 Node 测试命令加入 dot-usage.test.cjs。独立运行：在 desktop 运行 node --test dot-usage.test.cjs。测试通过 runtime.connect 仅使用唯一临时目录和临时 daemon，先经真实核心新建 16 个会话，用原生 SQLite 写入合成记录，冷启动这份临时核心，验证 12800 条消息跨日、多会话、空历史、零值与部分覆盖和在途范围合并。性能输出为当次机器的观测值，没有把固定时延作为测试门限。由协调者将功能接入 Electron 后，从设置打开/切换范围、选择日期、切换中英、关闭重开；从未授权窗口调用时验证拒绝。
