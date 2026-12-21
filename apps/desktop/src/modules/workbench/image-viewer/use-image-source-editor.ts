import { useSyncExternalStore } from "react";
import type { FileEditorLabels, FileEditorModel } from "../file-editor";
import { imageViewerSourceEditorId } from "./path-utils";

const unusedSubscribe = () => () => undefined;

export const useImageSourceEditor = (
  instanceId: string | undefined,
  isVector: boolean,
  model: FileEditorModel | undefined,
  labels: FileEditorLabels | undefined
) => {
  const enabled = isVector && model !== undefined && labels !== undefined;
  const editorId = !enabled || instanceId === undefined ? null : imageViewerSourceEditorId(instanceId);
  const getSnapshot = () => editorId === null ? null : model?.getState(editorId) ?? null;
  const state = useSyncExternalStore(enabled ? model.subscribe : unusedSubscribe, getSnapshot, getSnapshot);
  return enabled ? { state, model, labels } : null;
};
