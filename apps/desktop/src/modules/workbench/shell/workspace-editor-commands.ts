import type { FileEditorModel } from "../file-editor";
import { CORE_HOST_COMMANDS, registerWorkspaceCoreCommand } from "../workspace-apps";
import { asRecord, optionalNumber, requiredString, toJsonValue } from "./workspace-command-input";

export const registerWorkspaceEditorCommands = (fileEditorModel: FileEditorModel) => [
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.readEditor, async (value) => {
    const instanceId = requiredString(asRecord(value), "instanceId");
    await fileEditorModel.hydrateIfNeeded(instanceId);
    return toJsonValue(fileEditorModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openEditor, async (value) => {
    const input = asRecord(value);
    const instanceId = requiredString(input, "instanceId");
    const path = requiredString(input, "path");
    fileEditorModel.ensureInstance(instanceId, { filePath: path });
    await fileEditorModel.openFile(instanceId, path);
    return toJsonValue(fileEditorModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.setEditorContent, async (value) => {
    const input = asRecord(value);
    const instanceId = requiredString(input, "instanceId");
    const content = input.content;
    if (typeof content !== "string") {
      throw new Error("Core command field is required: content");
    }
    fileEditorModel.setContent(instanceId, content);
    return toJsonValue(fileEditorModel.getState(instanceId));
  }, "files:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.saveEditor, async (value) => {
    const instanceId = requiredString(asRecord(value), "instanceId");
    await fileEditorModel.save(instanceId, "manual");
    return toJsonValue(fileEditorModel.getState(instanceId));
  }, "files:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.statEditorFile, async (value) => {
    const instanceId = requiredString(asRecord(value), "instanceId");
    return toJsonValue(await fileEditorModel.statFile(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.requestEditorCompletion, async (value) => {
    const input = asRecord(value);
    const line = optionalNumber(input, "line");
    const column = optionalNumber(input, "column");
    if (line === undefined || column === undefined || line < 0 || column < 0) {
      throw new Error("Core command completion position is invalid.");
    }
    return toJsonValue(await fileEditorModel.requestCompletion(
      requiredString(input, "instanceId"),
      Math.floor(line),
      Math.floor(column)
    ));
  }, "files:read"),
];
