import type { FileEditorAppId } from "../file-editor/types";
import type { FileManagerAppId } from "../file-manager/types";
import type { ImageViewerAppId } from "../image-viewer/types";
import type { AgentSessionHistoryAppId } from "../agent-session-history/types";
import type { AgentProjectTreeAppId } from "../agent-project-tree/types";
import type { AgentPlanBoardAppId } from "../agent-plan-board/types";
import type { AgentSubagentAppId } from "../agent-subagent/types";
import type { AgentGitAppId } from "../agent-git/types";
import type { SoftwareStoreAppId } from "../software-store/types";
import type { LoginManagerAppId } from "../login-manager/types";
import type { WorkbenchAppId } from "./types";

export const isFileManagerAppId = (value: WorkbenchAppId): value is FileManagerAppId =>
  value === "file-manager";

export const isFileEditorAppId = (value: WorkbenchAppId): value is FileEditorAppId =>
  value === "file-editor";

export const isImageViewerAppId = (value: WorkbenchAppId): value is ImageViewerAppId =>
  value === "image-viewer";

export const isAgentProjectTreeAppId = (
  value: WorkbenchAppId
): value is AgentProjectTreeAppId =>
  value === "agent-project-tree";

export const isAgentPlanBoardAppId = (
  value: WorkbenchAppId
): value is AgentPlanBoardAppId =>
  value === "agent-plan-board";

export const isAgentSubagentAppId = (
  value: WorkbenchAppId
): value is AgentSubagentAppId =>
  value === "agent-subagent";

export const isAgentGitAppId = (
  value: WorkbenchAppId
): value is AgentGitAppId =>
  value === "agent-git";

export const isAgentSessionHistoryAppId = (
  value: WorkbenchAppId
): value is AgentSessionHistoryAppId =>
  value === "agent-session-history";

export const isLoginManagerAppId = (
  value: WorkbenchAppId
): value is LoginManagerAppId =>
  value === "login-manager";

export const isNotificationCenterAppId = (value: WorkbenchAppId): value is "notification-center" =>
  value === "notification-center";

export const isSoftwareStoreAppId = (
  value: WorkbenchAppId
): value is SoftwareStoreAppId =>
  value === "software-store";
