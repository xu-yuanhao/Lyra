import { useCallback, useEffect, useMemo, useState } from "react";
import type { FirstPartyNestedAppSlotProps, FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { isRecord, parseAgentProjectTreeProjection, type AgentProjectTreeProjection } from "./model";
import { CORE, labels, restoredString, toMessage } from "./surface-model";

type NestedAppDescriptor = Parameters<NonNullable<
  FirstPartyNestedAppSlotProps["onDescriptorChange"]
>>[0];

const withNestedEditorFile = (
  descriptor: NestedAppDescriptor,
  filePath: string
): NestedAppDescriptor => ({
  ...descriptor,
  opaqueState: {
    ...(isRecord(descriptor.opaqueState) ? descriptor.opaqueState : {}),
    filePath
  }
});

export const useAgentProjectTree = ({
  host,
  instanceId,
  opaqueState,
  presentation,
  updateOpaqueState
}: FirstPartySurfaceProps) => {
  const copy = labels(presentation.locale);
  const [tree, setTree] = useState<AgentProjectTreeProjection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState(() => restoredString(opaqueState, "selectedPath"));
  const restoredEditorChild = useMemo(() => {
    if (!isRecord(opaqueState) || !isRecord(opaqueState.editorChild)) return null;
    const child = opaqueState.editorChild;
    if (
      child.schemaVersion !== 2
      || child.appId !== "file-editor"
      || typeof child.appVersion !== "string"
      || typeof child.instanceId !== "string"
      || typeof child.route !== "string"
      || !("opaqueState" in child)
    ) {
      return null;
    }
    return child as NestedAppDescriptor;
  }, [opaqueState]);

  const refresh = useCallback(async () => {
    try {
      const next = parseAgentProjectTreeProjection(
        await host.executeCommand(CORE.readProjectTree, { instanceId })
      );
      setTree(next);
      if (next !== null) {
        setSelected(next.selectedPath ?? next.selectedFilePath ?? "");
      }
      setError(null);
    } catch (cause) {
      setError(toMessage(cause));
    }
  }, [host, instanceId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const editorChild: FirstPartyNestedAppSlotProps["child"] | null =
    tree !== null && tree.selectedFilePath !== null && tree.editorInstanceId !== null
    ? (
        restoredEditorChild !== null
        && restoredEditorChild.instanceId === tree.editorInstanceId
        ? restoredEditorChild
        : {
            appId: "file-editor",
            instanceId: tree.editorInstanceId,
            route: "/"
          }
      )
    : null;
  const persistEditorChild = (descriptor: NestedAppDescriptor): void => {
    if (tree === null) return;
    updateOpaqueState({
      selectedPath: tree.selectedPath ?? tree.selectedFilePath ?? selected,
      editorChild: tree.selectedFilePath === null
        ? descriptor
        : withNestedEditorFile(descriptor, tree.selectedFilePath)
    });
  };
  const selectEntry = (entry: AgentProjectTreeProjection["entries"][number]) => {
    setSelected(entry.path);
    if (entry.kind === "directory") {
      void host.executeCommand(CORE.toggleProjectDirectory, {
        instanceId,
        path: entry.path
      }).then((value) => {
        const next = parseAgentProjectTreeProjection(value);
        setTree(next);
        if (next !== null) {
          updateOpaqueState({
            selectedPath: next.selectedPath ?? next.selectedFilePath ?? entry.path,
            ...(restoredEditorChild === null ? {} : {
              editorChild: next.selectedFilePath === null
                ? restoredEditorChild
                : withNestedEditorFile(restoredEditorChild, next.selectedFilePath)
            })
          });
        }
      }).catch((cause: unknown) => setError(toMessage(cause)));
    } else {
      void host.executeCommand(CORE.openProjectFile, {
        instanceId,
        path: entry.path
      }).then((value) => {
        const next = parseAgentProjectTreeProjection(value);
        setTree(next);
        if (next !== null) {
          setSelected(next.selectedPath ?? entry.path);
          updateOpaqueState({
            selectedPath: next.selectedPath ?? entry.path,
            ...(
              restoredEditorChild === null
              || restoredEditorChild.instanceId !== next.editorInstanceId
                ? {}
                : {
                    editorChild: next.selectedFilePath === null
                      ? restoredEditorChild
                      : withNestedEditorFile(
                          restoredEditorChild,
                          next.selectedFilePath
                        )
                  }
            )
          });
        }
      }).catch((cause: unknown) => setError(toMessage(cause)));
    }
  };
  const project = tree === null ? null : {
    title: tree.title,
    rootPath: tree.rootPath,
    rows: tree.entries.map((entry) => ({
      id: entry.id,
      name: entry.name,
      label: entry.kind === "directory" ? copy.directory : copy.open,
      active: selected === entry.path,
      select: () => selectEntry(entry)
    }))
  };
  return { copy, project, error, refresh, editorChild, persistEditorChild };
};
