import type { ReactNode } from "react";

import { renderFileEditorAppIcon } from "../file-editor/icon-registry";
import type { FileEditorAppIconKey } from "../file-editor/types";
import { renderFileManagerAppIcon } from "../file-manager/icon-registry";
import type { FileManagerAppIconKey } from "../file-manager/types";
import { renderImageViewerAppIcon } from "../image-viewer/icon-registry";
import type { ImageViewerAppIconKey } from "../image-viewer/types";
import { renderNotificationCenterAppIcon } from "../notifications/icon-registry";
import { renderAgentSessionHistoryAppIcon } from "../agent-session-history/icon-registry";
import type { AgentSessionHistoryAppIconKey } from "../agent-session-history/types";
import { renderAgentProjectTreeAppIcon } from "../agent-project-tree/icon-registry";
import type { AgentProjectTreeAppIconKey } from "../agent-project-tree/types";
import { renderAgentPlanBoardAppIcon } from "../agent-plan-board/icon-registry";
import type { AgentPlanBoardAppIconKey } from "../agent-plan-board/types";
import { renderAgentSubagentAppIcon } from "../agent-subagent/icon-registry";
import type { AgentSubagentAppIconKey } from "../agent-subagent/types";
import { renderAgentGitAppIcon } from "../agent-git/icon-registry";
import type { AgentGitAppIconKey } from "../agent-git/types";
import { renderSoftwareStoreAppIcon } from "../software-store/icon-registry";
import type { SoftwareStoreAppIconKey } from "../software-store/types";
import { renderLoginManagerAppIcon } from "../login-manager/icon-registry";
import type { LoginManagerAppIconKey } from "../login-manager/types";
import type { WorkbenchAppId, WorkspaceAppIconKey } from "./types";

const renderers: Record<WorkbenchAppId, (iconKey: WorkspaceAppIconKey) => ReactNode> = {
  "file-manager": (iconKey) => renderFileManagerAppIcon(iconKey as FileManagerAppIconKey),
  "file-editor": (iconKey) => renderFileEditorAppIcon(iconKey as FileEditorAppIconKey),
  "image-viewer": (iconKey) => renderImageViewerAppIcon(iconKey as ImageViewerAppIconKey),
  "office-viewer": (iconKey) => renderFileEditorAppIcon(iconKey as FileEditorAppIconKey),
  "agent-project-tree": (iconKey) =>
    renderAgentProjectTreeAppIcon(iconKey as AgentProjectTreeAppIconKey),
  "agent-plan-board": (iconKey) =>
    renderAgentPlanBoardAppIcon(iconKey as AgentPlanBoardAppIconKey),
  "agent-subagent": (iconKey) =>
    renderAgentSubagentAppIcon(iconKey as AgentSubagentAppIconKey),
  "agent-git": (iconKey) =>
    renderAgentGitAppIcon(iconKey as AgentGitAppIconKey),
  "agent-session-history": (iconKey) =>
    renderAgentSessionHistoryAppIcon(iconKey as AgentSessionHistoryAppIconKey),
  "login-manager": (iconKey) =>
    renderLoginManagerAppIcon(iconKey as LoginManagerAppIconKey),
  "notification-center": (iconKey) =>
    renderNotificationCenterAppIcon(iconKey as "notification-center-default"),
  "software-store": (iconKey) =>
    renderSoftwareStoreAppIcon(iconKey as SoftwareStoreAppIconKey)
};

export const renderWorkspaceAppIcon = (
  appId: WorkbenchAppId,
  iconKey: WorkspaceAppIconKey
): ReactNode => {
  const renderer = renderers[appId];
  return renderer === undefined
    ? renderNotificationCenterAppIcon("notification-center-default")
    : renderer(iconKey);
};
