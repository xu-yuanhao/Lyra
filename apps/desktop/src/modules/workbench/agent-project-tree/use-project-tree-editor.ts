import { useCallback, useEffect, useSyncExternalStore } from "react";
import { isOfficeDocumentPath } from "../../../shared/office-documents";
import { isSqliteDocumentPath } from "../../../shared/sqlite-documents";
import { isRasterImageViewerPath } from "../image-viewer/path-utils";
import type { AgentProjectTreeSurfaceProps } from "./types";

export const useProjectTreeEditor = (
  editorTabs: AgentProjectTreeSurfaceProps["state"]["editorTabs"],
  editorInstanceId: string | null,
  fileEditorModel: AgentProjectTreeSurfaceProps["fileEditorModel"],
  imageViewerModel: AgentProjectTreeSurfaceProps["imageViewerModel"],
  model: AgentProjectTreeSurfaceProps["model"],
  instanceId: string
) => {
  const onPin = useCallback((id: string) => {
    model.pinEditorTab(instanceId, id);
  }, [model, instanceId]);
  const actions = {
    onPin,
    onActivate: (id: string) => model.activateEditorTab(instanceId, id),
    onClose: (id: string) => model.closeEditorTab(instanceId, id)
  };
  const activeTab = editorTabs.find((tab) => tab.editorInstanceId === editorInstanceId);
  const imageViewerFile = activeTab !== undefined && isRasterImageViewerPath(activeTab.filePath);
  const officeFile = activeTab !== undefined && isOfficeDocumentPath(activeTab.filePath);
  const sqliteFile = activeTab !== undefined && isSqliteDocumentPath(activeTab.filePath);
  const fileEditorState = useSyncExternalStore(
    fileEditorModel.subscribe,
    () => imageViewerFile || officeFile || sqliteFile || editorInstanceId === null ? null : fileEditorModel.getState(editorInstanceId),
    () => imageViewerFile || officeFile || sqliteFile || editorInstanceId === null ? null : fileEditorModel.getState(editorInstanceId)
  );
  const imageViewerState = useSyncExternalStore(
    imageViewerModel.subscribe,
    () => imageViewerFile === false || editorInstanceId === null
      ? null
      : imageViewerModel.getState(editorInstanceId),
    () => imageViewerFile === false || editorInstanceId === null
      ? null
      : imageViewerModel.getState(editorInstanceId)
  );

  useEffect(() => {
    if (fileEditorState?.isDirty !== true || editorInstanceId === null) {
      return;
    }
    onPin(editorInstanceId);
  }, [editorInstanceId, fileEditorState?.isDirty, onPin]);

  if (sqliteFile) return { kind: "sqlite" as const, filePath: activeTab.filePath, actions };
  if (officeFile) return { kind: "office" as const, filePath: activeTab.filePath, actions };
  if (imageViewerState !== null) return { kind: "image" as const, state: imageViewerState, actions };
  if (fileEditorState !== null) return { kind: "text" as const, state: fileEditorState, actions };
  return { kind: "empty" as const, actions };
};
