# 01 权限管理：协调者交接（不随产品发布）

## 已有核心、边界和前置条件

`crates/lyra-agent-runtime/src/native_backend/permission_policy.rs` 定义 presets、实际检查和持久化；`mod.rs` 分发旧 read/setMode。`context.rs`/permission 模板注入操作约定，`user_gate.rs` 的 auto_resolve 只在 autonomous。三个模式是全用户策略，不是单个项目、会话或 OS 授权。full_auto 和 autonomous 的内置工具匹配同为 allow-all；后者还可自行决定搁置的审批。此页面**不提供**开启这些不受范围约束的自动模式的操作；不改旧单次审批，不获取凭据。仅允许从完整匹配的两种宽松预设返回 approval。custom 和损坏值不重写，因为重写可能削弱规则。

旧 `agent.permissionPolicy.read` 会在读取旧 ask-all 配置时自动迁移并写成 file-allow 策略，且返回 configPath、warning、elevationCredentialRef。旧 `setMode` 不验证源模式，写坏或不可读时仍可能重写。**新页面不可退回旧调用**。协调者核心协议：

- `agent.permissionPolicy.inspect({})`：真正只读（不能调用迁移），返回 `{mode,effectiveMode,valid,exists,canRestrict}`。可选未来字段不透传。错误配置为 mode:custom/effectiveMode:approval/valid:false，不代表原始文件有效，也不代表已修复。canRestrict 只对实际、有效、完全匹配预设 full_auto/autonomous 为 true。默认无文件保留原默认；不把任何配置路径、凭据引用、规则、原始错误或用户输入发送给渲染器。
- `agent.permissionPolicy.restrictToApproval({expectedMode})`：目标硬编码 approval；在可信核心的政策写锁内与当前确切规则重新匹配，验证 expectedMode，原子落盘，不把外部修改/自定义/损坏策略覆盖为默认；保留既有不透明凭据引用。成功返回与 inspect 相同的投影；写入失败不能报成功。
- 未升级的 daemon 会显示无法安全读取。**不得**把旧二进制对未知参数的忽略当作支持原子条件，不得注册通用 setMode 或添加模式选择。

## 宿主接线

在 main.cjs 的 start() 中放入下段。使用既有 `handle` 的 settings-only 顶级 frame、精确 URL 和 controller 校验。独立 handler 不接收 renderer context，用户决定来自绑定正确 BrowserWindow 的原生消息框。仅保留一次且默认取消。

```js
const policy = require("./dot-policy.cjs").createDotPolicyHandler({
  call,
  confirmRestrict: async (owner) => {
    if (!owner || owner !== settings || owner.isDestroyed()) return false;
    const result = await dialog.showMessageBox(owner, {
      type: "warning", title: msg("dotPolicy.confirmTitle"),
      message: msg("dotPolicy.confirmTitle"), detail: msg("dotPolicy.confirmBody"),
      buttons: [msg("dotPolicy.cancel"), msg("dotPolicy.confirm")],
      defaultId: 0, cancelId: 0, noLink: true
    });
    return result.response === 1;
  }
});
handle("dot-policy", req => {
  const owner = settings, active = controller;
  return policy(req, {owner, isCurrent: () => !!owner && !owner.isDestroyed() &&
    owner === settings && !!active && controller === active && !active.signal.aborted});
}, true);
```

settings.preload.cjs 显式方法 `dotPolicy: request => ipcRenderer.invoke("dot-policy", request)`；绝不挂入聊天、外部浏览器或 terminal 网页。settings-panel.tsx 和真实设置入口使用 `import type {DotPolicyAPI} from "./dot-policy"`，注入稳定引用 `api.dotPolicy: DotPolicyAPI`。将 dotPolicy.title 加到已有设置导航（如 ShieldCheck 图标），按需 `const DotPolicy = lazy(() => import("./dot-policy").then(m => ({default:m.DotPolicy})))`；仅在对应页面 `<Suspense fallback={<Spinner aria-label={msg("dotPolicy.loading")}/>}><DotPolicy api={api.dotPolicy} t={msg}/></Suspense>`。关闭、卸载和切页不保留状态，宿主拒绝已过期确认。账号、OS 弹窗和持久化规则未接入渲染器。Windows/macOS/Linux 使用同一 Electron 和核心 RPC。

## UI 与翻译

沿用现有 settings-panel/preference 项目组合：SettingsHeading + FieldGroup + ItemGroup/Item + Notice/Spinner；对应 https://ui.shadcn.com/blocks 与 https://ui.shadcn.com/docs/components/base/item 和 field 的公开模式；本地 preset b27I2tlI 无 fallback。不新增组件库。原生确认是可信操作边界，不用 renderer 模拟。请按现有 audit 规范在 ui-patterns.json 登记实际引用。以下是精确平铺键，合入现有语言包，不另建词典。

zh.json:
```json
{
  "dotPolicy.title": "Agent 权限",
  "dotPolicy.scope": "适用于本机当前用户的所有 Lyra 会话。核心在每次权限检查时读取策略，不影响已完成的操作。",
  "dotPolicy.active": "当前策略：{{mode}}",
  "dotPolicy.effective": "基础模式：{{mode}}",
  "dotPolicy.invalid": "策略文件无效，权限检查将改为询问。此处不会覆盖配置。",
  "dotPolicy.custom": "正在使用基于“{{mode}}”的自定义规则。此处不会覆盖配置。",
  "dotPolicy.default": "策略文件不存在，当前使用内置审批预设。",
  "dotPolicy.restrict": "恢复审批模式",
  "dotPolicy.refresh": "刷新",
  "dotPolicy.loading": "正在读取权限策略",
  "dotPolicy.saved": "审批模式已生效。",
  "dotPolicy.readError": "无法安全读取权限策略。请检查本地核心版本和配置后刷新。",
  "dotPolicy.writeError": "无法确认权限变更是否生效，请刷新查看实际策略。",
  "dotPolicy.modes": "权限模式",
  "dotPolicy.customMode": "自定义",
  "dotPolicy.approval": "审批",
  "dotPolicy.full_auto": "托管自动",
  "dotPolicy.autonomous": "自主",
  "dotPolicy.detail.approval": "标准预设允许文件风险类操作，其他工具风险会询问。此处不会更改单次审批。",
  "dotPolicy.detail.full_auto": "内置预设不逐次询问工具操作，但问题和计划审核仍会等待用户。",
  "dotPolicy.detail.autonomous": "内置预设不逐次询问工具操作；权限、问题或计划审核长时间无人处理时，Agent 也可能自行决定。",
  "dotPolicy.confirmTitle": "恢复审批模式？",
  "dotPolicy.confirmBody": "这将更改本机当前用户的所有 Lyra 会话。后续非文件类工具风险会请求审批，已完成的操作不会撤销。",
  "dotPolicy.cancel": "取消",
  "dotPolicy.confirm": "恢复审批"
}
```

en.json:
```json
{
  "dotPolicy.title": "Agent permissions",
  "dotPolicy.scope": "Applies to all Lyra sessions for this OS user. The core reads the policy at each permission check. Already completed actions are not changed.",
  "dotPolicy.active": "Current policy: {{mode}}",
  "dotPolicy.effective": "Base mode: {{mode}}",
  "dotPolicy.invalid": "The policy file is invalid. Permission checks fall back to asking. This screen will not overwrite it.",
  "dotPolicy.custom": "Custom rules are active on top of {{mode}}. This screen will not overwrite them.",
  "dotPolicy.default": "No policy file exists. The built-in approval preset is in effect.",
  "dotPolicy.restrict": "Return to approval",
  "dotPolicy.refresh": "Refresh",
  "dotPolicy.loading": "Reading policy",
  "dotPolicy.saved": "Approval mode is active.",
  "dotPolicy.readError": "The policy could not be read safely. Check the local core version and configuration, then refresh.",
  "dotPolicy.writeError": "The change could not be verified. Refresh to read the current policy.",
  "dotPolicy.modes": "Policy modes",
  "dotPolicy.customMode": "Custom",
  "dotPolicy.approval": "Approval",
  "dotPolicy.full_auto": "Managed automatic",
  "dotPolicy.autonomous": "Autonomous",
  "dotPolicy.detail.approval": "The standard preset allows file-risk operations and asks on other tool risks. Individual approvals are not changed here.",
  "dotPolicy.detail.full_auto": "The built-in preset allows tools without per-action approval; questions and plan reviews still wait for the user.",
  "dotPolicy.detail.autonomous": "The built-in preset allows tools without per-action approval. The agent may also decide idle permission, question, or plan-review prompts.",
  "dotPolicy.confirmTitle": "Return to approval mode?",
  "dotPolicy.confirmBody": "This changes the policy for all Lyra sessions for this OS user. Subsequent non-file tool risks will request approval. This does not undo completed operations.",
  "dotPolicy.cancel": "Cancel",
  "dotPolicy.confirm": "Return to approval"
}
```

## 验证

desktop 下 `node --test dot-policy.test.cjs`；测试包含真实隔离 daemon，临时设置 HOME、USERPROFILE、APPDATA、LOCALAPPDATA、XDG_CONFIG_HOME、XDG_DATA_HOME 及 LYRA 运行目录。未启动用户应用、未触及真实策略或凭据。旧核心分支只在合成 fixture 上核实原接口、安全拒绝、降权、重启、损坏状态。**最终验收须**将 `LYRA_TEST_REQUIRE_CHECKED_POLICY=1` 设入测试环境并使用具有两个新 RPC 的隔离 daemon，环境不满足时该检查故意失败。加入常规测试入口，确保发布对应的核心。建议验证失败写入（合成路径）、翻译双切、信任边界、父窗销毁、取消焦点恢复，检查关闭/重开没有陈旧成功状态。用户可从当前页面读诊断、刷新或实际降权，不能开启无限制自动操作。
