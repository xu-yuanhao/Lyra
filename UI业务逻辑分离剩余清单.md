# UI 与业务逻辑分离：核对清单

本清单基于当前工作树对桌面端、内置第一方应用、共享包与 Web 的非测试 `.tsx` 源码核对结果更新。

## 已完成分离（展示组件不再包含业务规则或直连服务层）

### 桌面端工作台与启动流程
- **文件管理器下载槽**（`apps/desktop/src/modules/workbench/file-manager/downloads-slot.tsx`）：应用实例版本检查、创建、错误与卸载关闭已抽离至 `use-downloads-slot-instance.ts`。
- **登录管理设置槽**（`apps/desktop/src/modules/workbench/login-manager/settings-slot.tsx`）：移除对 `./service` 的直接依赖，实例 ID 与生命周期由 `use-login-manager-instance.ts` 提供。
- **浏览器页面与搜索结果页**（`apps/desktop/src/modules/workbench/browser-tabs/page-surface.tsx`、`apps/desktop/src/modules/workbench/browser-search/result-surface.tsx`）：移除对 `browser-search/service` 中 `resolveNextSearchEngineSelection` 的直接调用，切换状态转移由 `workspace-search-surface-models.ts` 负责。
- **桌面文件编辑器与文件预览**（`file-editor/view.tsx`、`file-editor/surface-view.tsx`、`file-preview/*`）：保存、重试、差异解析、审阅工具栏状态、PDF/HTML/图片预览及分屏拖拽均由控制 hook 与渲染模型负责。
- **桌面图片查看器**（`apps/desktop/src/modules/workbench/image-viewer/view.tsx`）：WebGL 分块拉取、并发预算、LRU 纹理缓存和代际失效逻辑已抽离至 `use-image-tile-canvas.ts`；状态转换、重试与视口操作均在控制 hook 中。
- **桌面终端 Dock**（`apps/desktop/src/modules/workbench/terminal-dock/view.tsx`）：拖放分流、模型操作、重命名弹窗及诊断订阅筛选已移至 `dock-actions.ts`。
- **桌面 Agent 项目树**（`agent-project-tree/view.tsx`、`context-menu.tsx`）：文件打开、搜索定位、目录展开、右键选中、编辑器标签操作和地址栏搜索均由各自控制 hook 负责。
- **桌面 Agent 子会话视图**（`apps/desktop/src/modules/workbench/agent-subagent/view.tsx`）：会话转换、数据上下文构建与异步导航回调包装已移至 `use-subagent-session.ts`。
- **桌面 Agent 历史会话视图**（`apps/desktop/src/modules/workbench/agent-session-history/view.tsx`）：URL/路径/相对时间/标题格式化移至 `session-history-format.ts`，移除对 `browser-history/service` 的直接依赖。
- **设置页（账户统计与项目设置）**（`browser-tabs/settings-account-view.tsx`、`settings-projects/view.tsx`）：热力图/周累计统计聚合、时长与覆盖率计算、表单重置、搜索筛选与行状态推导已移至 `use-settings-account.ts` 与 `use-project-settings.ts`。
- **AI 面板展示组件**：
  - `features/media/view.tsx`：`useOptionalData()` 接入、工作台打开判断及布局度量移至 `use-media-view.ts`。
  - `features/rich-text/ActionTargets.tsx`：纯解析/目标分类移至 `action-targets-model.ts`，`useData()` 控制 hook 移至 `use-action-targets.ts`。
  - `features/rich-text/StreamingText.tsx` & `streamdown-components.tsx`：流式状态与点击路由移至 `use-streaming-text-view.ts`、`use-rich-text-click-handler.ts`。
  - `features/tools/ToolDetails.tsx` & `ToolGroup.tsx`：导航与子 Agent 打开移至 `use-tool-workbench-actions.ts`。
  - `features/chat/Message.tsx` & `message-text-block.tsx` & `page-citation-tab-icon.tsx` & `AiPanelDragAttachSurface.tsx` & `Composer.tsx` & `Header.tsx` & `PillsRail.tsx` & `ChatView.tsx`：消息控制器、历史分页预取、引用解析、Favicon 异步解析、拖放附件订阅、发送/取消/附件请求/模型切换、页头操作和变更汇总均已抽离至 `.ts` 控制层；并修复了消息压缩过程中提前折叠判断的回归。
- **启动引导与主题同步**（`apps/desktop/src/renderer/startup/startup-chrome.tsx`、`StartupGate.tsx`）：`@workbench/shell/service` 主题同步与音频异步播放移至 `use-startup-theme.ts`；步骤跳转、URL 常量和选项投影移至 `use-startup-controller.ts`。

### 内置第一方应用（`apps/lyra-*`）
- 全部 10 个第一方应用入口（`agent`、`browser`、`credentials`、`downloads`、`editor`、`files`、`images`、`notifications`、`office`、`terminal`）均通过 `commandHandlers` 注册宿主命令，不在 `.tsx` 中直接调用 `executeCommand`。
- `apps/lyra-editor/src/code-editor-surface.tsx`：编辑器服务查找（`optionalFirstPartyCodeEditorService`）与 Monaco/Diff 挂载销毁生命周期已移至 `use-code-editor-runtime.ts`。
- `apps/lyra-images`、`apps/lyra-browser`、`apps/lyra-terminal`、`apps/lyra-downloads`、`apps/lyra-credentials`、`apps/lyra-notifications`、`apps/lyra-files`、`apps/lyra-agent`：原始状态解析、操作可用性、确认与行投影均已移至各自 `use-*.ts` 控制层。

### Web 站点（`web/site`、`web/docs`）
- 官网偏好同步、下载版本推荐、文档站主题/语言模式、静态搜索客户端与 Mermaid/Markdown 渲染均已移至对应控制 hook。

## 保留的合法装配/启动边界（非 UI 违规）

以下文件在全仓 `.tsx` 扫描中仍命中宿主/上下文/懒加载关键字，均已逐一核实为必要的装配、引导或 DOM 能力边界：
- `apps/desktop/src/renderer/main.tsx`、`apps/desktop/src/modules/workbench/shell/index.tsx`：应用启动与工作台根装配边界（`window.lyraDesktop`、`getDesktopApi()`）。
- `apps/desktop/src/modules/workbench/ai-panel/lyra-agents/LyraAgentsApp.tsx`、`features/chat/ChatView.tsx`、`agent-browser-capsule.tsx`、`ProjectDirChip.tsx`、`BackgroundTerminalButton.tsx`：AI 面板装配壳，用于隔离轮询重渲染或向控制 hook 注入桌面桥/数据上下文。
- `apps/desktop/src/modules/workbench/agent-git/view.tsx`：仅向 `useAgentGit` 注入确认弹窗适配器。
- `apps/desktop/src/modules/workbench/activity-dock/index.tsx`：仅导入 3 项静态菜单常量（`activity-dock/service.ts` 无任何服务调用）。
- `apps/desktop/src/modules/workbench/shell/use-terminal-workspace-actions.tsx`、`features/chat/use-message-context-menu.tsx`：控制 hook，仅因构建右键菜单图标元素保留 `.tsx` 扩展名。
- `web/site/app/layout.tsx`：首屏防闪烁内联主题初始化脚本。
- `web/site/components/video-section.tsx`：`HTMLMediaElement.play()` 浏览器媒体元素调用。
- `agent-project-tree/view.tsx`、`file-editor/surface-view.tsx`、`image-viewer/view.tsx`、`web/docs/components/render-showcase-dynamic.tsx`：React `lazy(() => import(...))` 代码分割。

## 独立架构事项（非 UI 组件直连服务）

- `pnpm lint:architecture-health` 仍有 28 项违规，全部位于非 UI 组件文件：Rust crates（`crates/`）、Electron 主进程/预加载/共享类型（`apps/desktop/src/main`、`preload`、`shared`）、工具脚本（`tools/`），以及两个 `.ts` 模块（`use-lyra-agent-data-provider.ts` 控制 hook 与 `features/media/layout.ts` 纯布局算法）。
- 已知工作树既有测试失败（非本次分离引入）：`ChatView.test.tsx` 虚拟滚动窗口 5 项失败、`first-party-surfaces.test.tsx` 中 `lyra-files` 夹具字段 `selectedEntryIds` 与 `selectedEntryId` 不一致导致 1 项失败。
- 尚未在真实 Electron 运行时和浏览器中对全部改造页面执行人工端到端点击验证。
