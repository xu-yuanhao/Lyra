import { isRecord } from "./model";
import type { createFirstPartyAppModule, FirstPartySurfaceProps } from "@lyra/first-party-app-kit";

type ModuleJsonValue = FirstPartySurfaceProps["opaqueState"];

export const agentCommandHandlers: NonNullable<Parameters<typeof createFirstPartyAppModule>[0]["commandHandlers"]> = {
  "lyra.agent.refresh": (host, input) => host.executeCommand(CORE.readSession, input),
  "lyra.agent.new-session": (host, input) => host.executeCommand(CORE.createSession, input),
  "lyra.agent.open-session": (host, input) => host.executeCommand(CORE.readHistorySession, input),
  "lyra.agent.refresh-plans": (host, input) => host.executeCommand(CORE.refreshPlans, input),
  "lyra.agent.refresh-git": (host, input) => host.executeCommand(CORE.readGit, input)
};

export const CORE = {
  readSession: "lyra.core.agent.session.read",
  createSession: "lyra.core.agent.session.create",
  sendTurn: "lyra.core.agent.session.send-turn",
  cancelTurn: "lyra.core.agent.session.cancel-turn",
  listHistory: "lyra.core.agent.history.list",
  readHistorySession: "lyra.core.agent.history.read-session",
  renameHistorySession: "lyra.core.agent.history.rename",
  saveHistorySession: "lyra.core.agent.history.save",
  archiveHistorySession: "lyra.core.agent.history.archive",
  deleteHistorySession: "lyra.core.agent.history.delete",
  readProjectTree: "lyra.core.agent.project-tree.read",
  toggleProjectDirectory: "lyra.core.agent.project-tree.toggle-directory",
  openProjectFile: "lyra.core.agent.project-tree.open-file",
  readPlan: "lyra.core.agent.plan.read",
  refreshPlans: "lyra.core.agent.plan.refresh",
  openPlan: "lyra.core.agent.plan.open",
  deletePlan: "lyra.core.agent.plan.delete",
  revisePlan: "lyra.core.agent.plan.revise",
  readGit: "lyra.core.agent.git.read",
  readGitDiff: "lyra.core.agent.git.read-diff",
  stageGitFile: "lyra.core.agent.git.stage",
  unstageGitFile: "lyra.core.agent.git.unstage",
  discardGitFile: "lyra.core.agent.git.discard"
} as const;

export const labels = (locale: string) => {
  const chinese = locale.toLowerCase().startsWith("zh");
  return chinese ? {
    loading: "正在读取…", unavailable: "Agent 运行时不可用", retry: "重试",
    refresh: "刷新", create: "新建会话", send: "发送", cancelTurn: "停止",
    workingDir: "项目", messages: "消息",
    tools: "工具", todos: "任务", noMessages: "还没有消息", draft: "向 Agent 发送消息…",
    history: "会话历史", search: "搜索会话", all: "全部", saved: "已保存",
    archived: "已归档", archive: "归档", unarchive: "取消归档", save: "保存",
    unsave: "取消保存", rename: "重命名", delete: "删除", preview: "预览",
    noSessions: "没有匹配的会话", deleteSessionConfirm: "确定删除此会话？此操作无法撤销。",
    project: "项目", emptyProject: "项目目录为空", open: "打开", directory: "目录",
    plan: "计划", plans: "计划", noPlans: "没有计划", edit: "编辑", apply: "保存修订",
    discardEdit: "取消编辑", deletePlanConfirm: "确定删除此计划？此操作无法撤销。",
    git: "Git", changes: "更改", staged: "已暂存", unstaged: "未暂存",
    untracked: "未跟踪", conflicts: "冲突", stage: "暂存", unstage: "取消暂存",
    discard: "丢弃", discardConfirm: "确定丢弃这个文件的未提交更改？", selectFile: "选择文件查看差异",
    binary: "二进制差异不可显示", notRepo: "当前目录不是 Git 仓库",
    basicPreview: "这是独立 Agent 模块的 Preview 界面；完整生产界面仍由 Core 静态实现提供。"
  } : {
    loading: "Loading…", unavailable: "Agent runtime unavailable", retry: "Retry",
    refresh: "Refresh", create: "New session", send: "Send", cancelTurn: "Stop",
    workingDir: "Project", messages: "Messages",
    tools: "Tools", todos: "Todos", noMessages: "No messages yet", draft: "Message the Agent…",
    history: "Session history", search: "Search sessions", all: "All", saved: "Saved",
    archived: "Archived", archive: "Archive", unarchive: "Unarchive", save: "Save",
    unsave: "Unsave", rename: "Rename", delete: "Delete", preview: "Preview",
    noSessions: "No matching sessions", deleteSessionConfirm: "Delete this session permanently?",
    project: "Project", emptyProject: "This project directory is empty", open: "Open", directory: "Directory",
    plan: "Plan", plans: "Plans", noPlans: "No plans", edit: "Edit", apply: "Save revision",
    discardEdit: "Cancel edit", deletePlanConfirm: "Delete this plan permanently?",
    git: "Git", changes: "Changes", staged: "Staged", unstaged: "Unstaged",
    untracked: "Untracked", conflicts: "Conflicts", stage: "Stage", unstage: "Unstage",
    discard: "Discard", discardConfirm: "Discard this file's uncommitted changes?", selectFile: "Select a file to inspect its diff",
    binary: "Binary diff cannot be displayed", notRepo: "This directory is not a Git repository",
    basicPreview: "This independent Agent module is in Preview; Core keeps the complete static production surface."
  };
};

export const toMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

export const restoredString = (
  opaqueState: FirstPartySurfaceProps["opaqueState"],
  key: string
): string => isRecord(opaqueState) && typeof opaqueState[key] === "string"
  ? opaqueState[key]
  : "";
