import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { FileEditorModel } from "../../file-editor/types";
import type { FileManagerModel } from "../../file-manager/types";
import type { ImageViewerModel } from "../../image-viewer/types";
import type { AgentProjectTreeModel } from "../../agent-project-tree/types";
import type { AgentSubagentModel } from "../../agent-subagent/types";
import type { AgentPlanBoardModel } from "../../agent-plan-board/types";
import type { WorkspaceTab, WorkspaceTabsModel } from "../../workspace-tabs";
import { useWorkbenchAppRestoration } from "../use-workbench-app-restoration";

const createTabsModel = (tabs: readonly WorkspaceTab[]): WorkspaceTabsModel => ({
  tabs
} as unknown as WorkspaceTabsModel);

const createImageViewerModel = (): ImageViewerModel => ({
  syncTabInstances: vi.fn(),
  getState: vi.fn(() => null),
  ensureInstance: vi.fn(),
  openImage: vi.fn().mockResolvedValue(undefined),
  touchInstance: vi.fn()
} as unknown as ImageViewerModel);

const createAgentProjectTreeModel = (): AgentProjectTreeModel => ({
  syncTabInstances: vi.fn(),
  getState: vi.fn(() => null),
  ensureInstance: vi.fn(),
  revealPath: vi.fn(),
  openFile: vi.fn().mockResolvedValue(undefined),
  activateEditorTab: vi.fn(),
  closeEditorTab: vi.fn(),
  pinEditorTab: vi.fn(),
  toggleDirectory: vi.fn(),
  updateRoot: vi.fn()
});

const createAgentSubagentModel = (): AgentSubagentModel => ({
  syncTabInstances: vi.fn(),
  getState: vi.fn(() => null),
  ensureInstance: vi.fn()
});

const createAgentPlanBoardModel = (): AgentPlanBoardModel => ({
  syncTabInstances: vi.fn(),
  getState: vi.fn(() => null),
  ensureInstance: vi.fn(),
  ensureManagerInstance: vi.fn(),
  refreshManager: vi.fn().mockResolvedValue(undefined),
  restoreDetailInstance: vi.fn().mockResolvedValue(undefined),
  openManagedPlan: vi.fn().mockResolvedValue(undefined),
  deleteManagedPlan: vi.fn().mockResolvedValue(undefined),
  revisePlan: vi.fn().mockResolvedValue(undefined)
} as unknown as AgentPlanBoardModel);

describe("useWorkbenchAppRestoration", () => {
  test("restores file manager tabs into model instances", async () => {
    const tab = {
      id: "tab-fm",
      title: "Files",
      pageKind: "app",
      appId: "file-manager",
      appInstanceId: "fm-1",
      filePath: "/tmp",
      inputValue: "",
      displayAddress: ""
    } as WorkspaceTab;
    const fileManagerModel = {
      syncTabInstances: vi.fn(),
      getState: vi.fn(() => null),
      ensureInstance: vi.fn(),
      openDirectory: vi.fn().mockResolvedValue(undefined),
      openHome: vi.fn().mockResolvedValue(undefined)
    } as unknown as FileManagerModel;
    const fileEditorModel = {
      syncTabInstances: vi.fn(),
      getState: vi.fn(() => null),
      ensureInstance: vi.fn(),
      hydrateIfNeeded: vi.fn().mockResolvedValue(undefined),
      touchInstance: vi.fn()
    } as unknown as FileEditorModel;
    const imageViewerModel = createImageViewerModel();
    const agentProjectTreeModel = createAgentProjectTreeModel();

    renderHook(() =>
      useWorkbenchAppRestoration({
        activeTab: tab,
        tabsModel: createTabsModel([tab]),
        fileManagerModel,
        fileEditorModel,
        imageViewerModel,
        agentProjectTreeModel,
        agentSubagentModel: createAgentSubagentModel(),
        agentPlanBoardModel: createAgentPlanBoardModel()
      })
    );

    await waitFor(() => {
      expect(fileManagerModel.syncTabInstances).toHaveBeenCalledWith(["fm-1"]);
    });
    expect(fileManagerModel.ensureInstance).toHaveBeenCalledWith("fm-1");
    expect(fileManagerModel.openDirectory).toHaveBeenCalledWith("fm-1", "/tmp", false);
  });

  test("restores a persisted agent plan board manager tab", async () => {
    const tab = {
      id: "tab-plan-manager",
      title: "Plans and Todos",
      pageKind: "app",
      appId: "agent-plan-board",
      appInstanceId: "agent-plan-board-manager-s1-C-dir-both",
      inputValue: "",
      displayAddress: "",
      fileSessionId: "s1",
      appOpaqueState: {
        kind: "manager",
        sessionId: "s1",
        workingDir: "C:/dir",
        view: "both"
      }
    } as unknown as WorkspaceTab;
    const agentPlanBoardModel = createAgentPlanBoardModel();

    renderHook(() =>
      useWorkbenchAppRestoration({
        activeTab: tab,
        tabsModel: createTabsModel([tab]),
        fileManagerModel: {
          syncTabInstances: vi.fn(),
          getState: vi.fn(() => null),
          ensureInstance: vi.fn(),
          openDirectory: vi.fn().mockResolvedValue(undefined),
          openHome: vi.fn().mockResolvedValue(undefined)
        } as unknown as FileManagerModel,
        fileEditorModel: {
          syncTabInstances: vi.fn(),
          getState: vi.fn(() => null),
          ensureInstance: vi.fn(),
          hydrateIfNeeded: vi.fn().mockResolvedValue(undefined),
          touchInstance: vi.fn()
        } as unknown as FileEditorModel,
        imageViewerModel: createImageViewerModel(),
        agentProjectTreeModel: createAgentProjectTreeModel(),
        agentSubagentModel: createAgentSubagentModel(),
        agentPlanBoardModel
      })
    );

    await waitFor(() => {
      expect(agentPlanBoardModel.syncTabInstances).toHaveBeenCalledWith([
        "agent-plan-board-manager-s1-C-dir-both"
      ]);
    });
    expect(agentPlanBoardModel.ensureManagerInstance).toHaveBeenCalledWith(
      "agent-plan-board-manager-s1-C-dir-both",
      {
        agentSessionId: "s1",
        workingDir: "C:/dir",
        title: "Plans and Todos",
        view: "both"
      }
    );
  });

  test("restores a persisted agent plan board detail tab by re-reading the plan", async () => {
    const tab = {
      id: "tab-plan-detail",
      title: "Plan",
      pageKind: "app",
      appId: "agent-plan-board",
      appInstanceId: "agent-plan-board-s1",
      inputValue: "",
      displayAddress: "",
      fileSessionId: "s1",
      appOpaqueState: {
        kind: "detail",
        sessionId: "s1",
        workingDir: "C:/dir",
        planId: "plan-9"
      }
    } as unknown as WorkspaceTab;
    const agentPlanBoardModel = createAgentPlanBoardModel();

    renderHook(() =>
      useWorkbenchAppRestoration({
        activeTab: tab,
        tabsModel: createTabsModel([tab]),
        fileManagerModel: {
          syncTabInstances: vi.fn(),
          getState: vi.fn(() => null),
          ensureInstance: vi.fn(),
          openDirectory: vi.fn().mockResolvedValue(undefined),
          openHome: vi.fn().mockResolvedValue(undefined)
        } as unknown as FileManagerModel,
        fileEditorModel: {
          syncTabInstances: vi.fn(),
          getState: vi.fn(() => null),
          ensureInstance: vi.fn(),
          hydrateIfNeeded: vi.fn().mockResolvedValue(undefined),
          touchInstance: vi.fn()
        } as unknown as FileEditorModel,
        imageViewerModel: createImageViewerModel(),
        agentProjectTreeModel: createAgentProjectTreeModel(),
        agentSubagentModel: createAgentSubagentModel(),
        agentPlanBoardModel
      })
    );

    await waitFor(() => {
      expect(agentPlanBoardModel.restoreDetailInstance).toHaveBeenCalledWith(
        "agent-plan-board-s1",
        {
          agentSessionId: "s1",
          workingDir: "C:/dir",
          planId: "plan-9",
          title: "Plan"
        }
      );
    });
  });

  test("restores a detail tab opened from a home-dir session that stores no plan id", async () => {
    const tab = {
      id: "tab-plan-detail-home",
      title: "Plan",
      pageKind: "app",
      appId: "agent-plan-board",
      appInstanceId: "agent-plan-board-s1",
      inputValue: "",
      displayAddress: "",
      fileSessionId: "s1",
      appOpaqueState: {
        kind: "detail",
        sessionId: "s1"
      }
    } as unknown as WorkspaceTab;
    const agentPlanBoardModel = createAgentPlanBoardModel();

    renderHook(() =>
      useWorkbenchAppRestoration({
        activeTab: tab,
        tabsModel: createTabsModel([tab]),
        fileManagerModel: {
          syncTabInstances: vi.fn(),
          getState: vi.fn(() => null),
          ensureInstance: vi.fn(),
          openDirectory: vi.fn().mockResolvedValue(undefined),
          openHome: vi.fn().mockResolvedValue(undefined)
        } as unknown as FileManagerModel,
        fileEditorModel: {
          syncTabInstances: vi.fn(),
          getState: vi.fn(() => null),
          ensureInstance: vi.fn(),
          hydrateIfNeeded: vi.fn().mockResolvedValue(undefined),
          touchInstance: vi.fn()
        } as unknown as FileEditorModel,
        imageViewerModel: createImageViewerModel(),
        agentProjectTreeModel: createAgentProjectTreeModel(),
        agentSubagentModel: createAgentSubagentModel(),
        agentPlanBoardModel
      })
    );

    await waitFor(() => {
      expect(agentPlanBoardModel.restoreDetailInstance).toHaveBeenCalledWith(
        "agent-plan-board-s1",
        {
          agentSessionId: "s1",
          title: "Plan"
        }
      );
    });
  });

  test("touches and hydrates the active file editor tab", async () => {
    const tab = {
      id: "tab-editor",
      title: "Editor",
      pageKind: "app",
      appId: "file-editor",
      appInstanceId: "editor-1",
      filePath: "/tmp/app.ts",
      inputValue: "",
      displayAddress: ""
    } as WorkspaceTab;
    const fileManagerModel = {
      syncTabInstances: vi.fn(),
      getState: vi.fn(() => null),
      ensureInstance: vi.fn(),
      openDirectory: vi.fn().mockResolvedValue(undefined),
      openHome: vi.fn().mockResolvedValue(undefined)
    } as unknown as FileManagerModel;
    const fileEditorModel = {
      syncTabInstances: vi.fn(),
      getState: vi.fn(() => null),
      ensureInstance: vi.fn(),
      hydrateIfNeeded: vi.fn().mockResolvedValue(undefined),
      touchInstance: vi.fn()
    } as unknown as FileEditorModel;
    const imageViewerModel = createImageViewerModel();
    const agentProjectTreeModel = createAgentProjectTreeModel();

    renderHook(() =>
      useWorkbenchAppRestoration({
        activeTab: tab,
        tabsModel: createTabsModel([tab]),
        fileManagerModel,
        fileEditorModel,
        imageViewerModel,
        agentProjectTreeModel,
        agentSubagentModel: createAgentSubagentModel(),
        agentPlanBoardModel: createAgentPlanBoardModel()
      })
    );

    await waitFor(() => {
      expect(fileEditorModel.ensureInstance).toHaveBeenCalledWith("editor-1", {
        filePath: "/tmp/app.ts"
      });
    });
    expect(fileEditorModel.touchInstance).toHaveBeenCalledWith("editor-1");
    expect(fileEditorModel.hydrateIfNeeded).toHaveBeenCalledWith("editor-1");
  });
});
