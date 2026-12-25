# Lyra 桌面版

在 LyraNext 根目录运行 `pnpm --dir desktop start`。先构建桌面资源与当前平台的核心。Windows 使用 `target/debug/lyrad.exe` 和命名管道，macOS、Linux 使用 `target/debug/lyrad` 和独立临时目录下的 Unix 套接字。

首次安装或重新构建时，在根目录执行以下命令。

```powershell
cargo build --locked -p lyrad --bin lyrad
pnpm --dir desktop install --frozen-lockfile
pnpm --dir desktop typecheck
pnpm --dir desktop auditui
pnpm --dir desktop build
pnpm --dir desktop test
pnpm --dir desktop start
```

## 使用

- 聊天侧栏“通知”汇总各会话的任务结果和待处理请求。查看可跳转至对应会话，已读记录可清除，待处理请求由核心解决后移除。保留最近 100 条结果，重启保留已读状态。应用运行时通过 Electron Notification 投递新增通知。系统可能显示会话标题。点击有效通知会聚焦聊天窗口并定位会话，已读或已解决时请求撤回。系统禁用或投递失败时仍可从应用内查看。

- 在聊天侧栏点击“终端”，在独立工作区复用一个终端标签，左侧浮动侧边栏管理各组本地 Shell。已有会话使用其工作目录，新会话使用已选项目目录，未选择项目时使用用户主目录。与浏览器、设置切换时保留终端，关闭终端标签或整个工作区会请求结束其中全部 Shell。手动执行的命令不属于 Agent 对话检查点。

- 在浮动侧边栏点击“新建终端”选择检测到的 Shell。会话默认显示实际 Shell 名称，行尾菜单可重命名或关闭。清空自定义名称后恢复默认名称。分屏沿用当前会话的 Shell。会话工具栏支持左右分屏、上下分屏和关闭当前面板。点击目标面板后再分屏，可嵌套排列。拖动分隔条调整大小。关闭会话内最后一个面板会移除该会话。没有剩余会话时才关闭终端标签。
- 在独立设置窗口中选择 OpenAI、DeepSeek、OpenRouter、兼容 OpenAI Chat Completions 的服务或本机 Ollama。输入服务根地址和模型 ID。兼容接口地址应包含服务要求的版本路径，例如 /v1。Ollama 默认地址为 http://127.0.0.1:11434。
- “验证、保存并使用”会发起一次简短推理，可能计费。只在验证成功后写入配置。验证成功不保证模型支持 Agent 使用的工具或流式协议。
- 数据保存在 Windows 的 `%APPDATA%\LyraNext` 下。凭据由 Electron safeStorage 使用 Windows 系统加密。修改地址需重新输入密钥。
- Ctrl+N 新会话，Ctrl+P 选择项目目录，Ctrl+K 搜索标题和正文。Enter 发送，Shift+Enter 换行。重试会在同一会话重新发送上次用户消息。
- 默认工作目录是用户主目录。选择项目后，Agent 在项目实际目录下运行。关闭设置不影响对话。

## 跨平台发布要求

Windows 安装版的开始菜单快捷方式应匹配 `com.lyra.desktop` 及对应 Toast 激活注册。macOS 需要签名和通知授权，Linux 需要可用的桌面通知服务。发布前在各系统验证真实投递、点击定位、撤回以及关闭权限后的应用内降级。参考 [Electron 官方通知指南](https://www.electronjs.org/docs/latest/tutorial/notifications)。

Windows 和 Linux 的工作区与聊天窗口共用原生窗口控件覆盖层。macOS 使用系统原生标题栏。标签区域保留官方 Tabs 和 Base UI 视口，复用列表圆角。溢出时滚轮横移、原生触控板横移、键盘切换定位，省略可见滚动条。

## 验证范围

`pnpm --dir desktop test` 使用独立临时数据目录和真实 lyrad。离线测试使用不可达的本机地址，验证错误、取消和持久化。增量合并有独立的事件断言。窗口测试运行隐藏的真实 Electron 窗口，不生成截图。上述测试不需要供应商凭据，也不证明在线模型可用。

`official.json` 记录官方 CLI 生成文件的 SHA-256。组件边界扫描检查业务 JSX、样式和跨层依赖。变更组件时应逐项审查官方来源与调用点。

## 暂缓的回退性能问题

- 大项目首次启用终端工具需要等待文件基线，进程重启后需要重建。后续分别量化冷缓存与热缓存等待。
- 每轮首尾仍遍历元数据，项目越大越明显。后续评估减少遍历时如何保证漏事件和外部编辑可检测。
- 基线有内存与文件数量上限，大项目可能只覆盖部分文件。后续评估容量、持久化、清理和敏感内容保护。
- Windows 已有测量，macOS 和 Linux 需要真机复测监听与回退。以上问题单独处理，不扩展本次桌面终端范围。
