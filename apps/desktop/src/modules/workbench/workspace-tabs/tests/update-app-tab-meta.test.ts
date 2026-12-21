import { describe, expect, test } from "vitest";

import { reduceWorkspaceTabsState } from "../reducer";
import { createInitialRuntimeState } from "../session-codec";
import type { WorkspaceTabsConfig } from "../types";

const config: WorkspaceTabsConfig = {
  homeTabTitle: "Home",
  settingsTabTitle: "Settings",
  homeSearchAddress: "lyra://search",
  maxSearchTitleLength: 48
};

const context = {
  config,
  options: {
    splitOverflowPolicy: "replace_oldest" as const
  }
};

describe("workspace-tabs update-app-tab-meta", () => {
  test("returns unchanged state when no tab matches or metadata is identical", () => {
    const initial = createInitialRuntimeState(config);
    const opened = reduceWorkspaceTabsState(
      initial,
      {
        type: "open-app-tab",
        request: {
          appId: "agent-project-tree",
          appInstanceId: "tree-1",
          title: "Lyra",
          iconKey: "agent-project-tree-default",
          filePath: "/repo"
        },
        tab: {
          id: "tab-tree-1",
          pageKind: "app",
          appId: "agent-project-tree",
          appInstanceId: "tree-1",
          title: "Lyra",
          query: "",
          inputValue: "",
          displayAddress: "",
          faviconUrl: undefined,
          appIconKey: "agent-project-tree-default",
          filePath: "/repo"
        }
      },
      context
    );

    const unmatched = reduceWorkspaceTabsState(
      opened.state,
      {
        type: "update-app-tab-meta",
        request: {
          appId: "file-editor",
          appInstanceId: "embedded-editor-1",
          title: "a.ts",
          iconKey: "file-editor-default",
          filePath: "/repo/a.ts"
        }
      },
      context
    );
    expect(unmatched.state).toBe(opened.state);
    expect(unmatched.state.tabs).toBe(opened.state.tabs);

    const identical = reduceWorkspaceTabsState(
      opened.state,
      {
        type: "update-app-tab-meta",
        request: {
          appId: "agent-project-tree",
          appInstanceId: "tree-1",
          title: "Lyra",
          iconKey: "agent-project-tree-default",
          filePath: "/repo"
        }
      },
      context
    );
    expect(identical.state).toBe(opened.state);

    const dirtyChanged = reduceWorkspaceTabsState(
      opened.state,
      {
        type: "update-app-tab-meta",
        request: {
          appId: "agent-project-tree",
          appInstanceId: "tree-1",
          title: "Lyra",
          iconKey: "agent-project-tree-default",
          filePath: "/repo",
          isDirty: true
        }
      },
      context
    );
    expect(dirtyChanged.state).not.toBe(opened.state);
    expect(dirtyChanged.state.tabs.find((t) => t.appInstanceId === "tree-1")?.isDirty).toBe(true);
  });
});
