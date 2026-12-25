# 06 配置来源审阅：协调者接线

当前安全子集：真实本地项目来源引用队列。只按所选项目检测标准路径下单层技能 SKILL.md 与可能的 MCP 配置文件；不解析文件，不声称检测出 MCP 服务，不迁移正文，不安装、不启用、不自动执行。五个来源共用源定义；不包括用户目录、动态 OpenCode 路径、嵌套技能或其他项目，不可将本子集记作完整配置迁移。长名、非安全 ASCII 名称、非法目录、硬链接或重解析点拒绝或不列出。各项目独立，重复保存和变更冲突不会覆盖。任一选中项不合格时整批不写。没有 legacy detect/sync 回退。

## 原生核心（仅协调者）
将临时交接源 desktop/dot-imports-core.rs 移至 crates/lyra-agent-runtime/src/native_backend/import_sync/scoped.rs；在 import_sync.rs 声明 pub(crate) mod scoped；mod.rs 受信任分派：
```rust
"agent.import.scopedReviewStatus" => Ok(json!({"scopedReviewVersion":1})),
"agent.import.previewScoped" => import_sync::scoped::preview_scoped(payload),
"agent.import.commitSelected" => import_sync::scoped::commit_selected(payload),
```
由服务端项目注册表指定根目录；调用者不能传路径。逐段锚定打开目录，Windows 拒绝重解析点，Unix 使用 openat/fstatat；来源文件只检查元数据。提交重新枚举已预览来源、校验项目、时效和身份，SQLite 事务只新增选中的引用。旧核心不调用遗留 getPreferences/listSources/detect/sync/setPreferences；其中 detect 遍历所有项目、sync 不能逐项选择且可能默认激活、写凭据。

## 主进程：在 service、controller、settings 可用后
```js
const reviewImports = require("./dot-imports.cjs").createDotImportsHandler({call});
handle("dot-imports", req => {
  const owner = settings, guard = controller;
  return reviewImports(req,{owner,isCurrent:()=>!!guard && guard === controller &&
    !guard.signal.aborted && !!owner && owner === settings && !owner.isDestroyed(),
    projectDirectory:id=>service.projectDirectory(id)});
}, true);
```
仅设置 preload 暴露 `dotImports: req => ipcRenderer.invoke("dot-imports",req)`。类型 `import type { DotImportsAPI } from "./dot-imports"`；宿主 API `dotImports: DotImportsAPI`。设置层按需加载：
```tsx
const ImportReview=lazy(()=>import("./dot-imports").then(m=>({default:m.DotImports})));
<ImportReview api={settingsAPI.dotImports} t={msg}/>
```
Settings UI 要提供稳定的 api 函数引用，避免失焦/重置；复用现有 Scroll Area。权限失败不暴露原始错误/路径。status 查只读能力再列可用项目，用原生项目 ID 区分同名项目；preview 只在点击后执行；默认零选择。设置窗口和控制器失效后拒绝提交。真实目的地 runtime/source-review.v1.sqlite；没有自动清理或激活逻辑。

## 设计来源
沿用现有设置页 Field、Item、Choices、Switch、Button、Empty、Notice 的布局和交互，不新增导航/滚动器；官方 Base/Rhea preset b27I2tlI，无回退。来源：https://ui.shadcn.com/blocks 、https://ui.shadcn.com/docs/components/base/field 、https://ui.shadcn.com/docs/components/base/item 、https://ui.shadcn.com/docs/components/base/switch 。请将真实入口纳入 ui-patterns 和 audit。中英文、最小窗口、键盘焦点、取消和重启须在隔离 Electron 入口复测。

## zh.json
```json
{
  "dotImports.heading": "配置来源审阅",
  "dotImports.limits": "只检查所选项目内的标准位置，并保存来源引用。不会读取配置或技能正文，不会安装技能、导入 MCP 服务或启用工具。",
  "dotImports.project": "项目",
  "dotImports.selectProject": "选择项目",
  "dotImports.source": "来源工具",
  "dotImports.preview": "预览来源",
  "dotImports.save": "保存所选来源供审阅",
  "dotImports.cancel": "取消",
  "dotImports.skill": "技能文档引用",
  "dotImports.mcpFile": "可能包含 MCP 设置的文件引用（未解析）",
  "dotImports.ready": "可保存",
  "dotImports.saved": "已保存",
  "dotImports.conflict": "来源已变化，不覆盖旧记录",
  "dotImports.empty": "未找到可审阅的标准来源。",
  "dotImports.noProject": "先在 Lyra 中打开一个项目。",
  "dotImports.unavailable": "当前核心不支持安全的项目来源审阅。",
  "dotImports.failed": "未能完成操作。请重新预览后重试。",
  "dotImports.load": "正在读取来源",
  "dotImports.done": "已保存 {{count}} 个来源引用。未安装或启用任何工具。",
  "dotImports.destination": "目标：此项目的本地来源审阅清单。",
  "dotImports.retry": "重试"
}
```

## en.json
```json
{
  "dotImports.heading": "Configuration source review",
  "dotImports.limits": "Check standard locations in the selected project and save references only. Configuration and skill contents are not read. No skills or MCP servers are imported, installed, or enabled.",
  "dotImports.project": "Project",
  "dotImports.selectProject": "Choose a project",
  "dotImports.source": "Source tool",
  "dotImports.preview": "Preview sources",
  "dotImports.save": "Save selected sources for review",
  "dotImports.cancel": "Cancel",
  "dotImports.skill": "Skill document reference",
  "dotImports.mcpFile": "Possible MCP settings file reference (not parsed)",
  "dotImports.ready": "Ready to save",
  "dotImports.saved": "Already saved",
  "dotImports.conflict": "Source changed; the saved reference will not be overwritten",
  "dotImports.empty": "No supported source was found in a standard project location.",
  "dotImports.noProject": "Open a project in Lyra first.",
  "dotImports.unavailable": "This runtime does not support safe project source review.",
  "dotImports.failed": "The operation could not be completed. Preview the sources again and retry.",
  "dotImports.load": "Loading sources",
  "dotImports.done": "Saved {{count}} source references. Nothing was installed or enabled.",
  "dotImports.destination": "Destination: this project's local source review list.",
  "dotImports.retry": "Retry"
}
```

## 测试
`node --test dot-imports.test.cjs`（注册进常规测试），`cargo test -p lyra-agent-runtime --locked review_queue_is_scoped_atomic_inactive_and_metadata_only`。正向 Node 测试必须运行新编译且确实含上述 RPC 的真实 daemon；旧二进制确认安全拒绝但明确报失败，不计验收通过。仅在临时 home、临时目录和合成文件上执行。真实内容迁移、MCP 服务解析和激活没有实现，与引用保存不同；不得用预览或通过安全拒绝的旧核心代替正向通过。临时 Markdown 和临时 Rust 载体不随产品发布。