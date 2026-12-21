import type { FileManagerFavorite } from "../../../shared/file-manager";
import type { FileManagerModel } from "../file-manager";
import { CORE_HOST_COMMANDS, registerWorkspaceCoreCommand } from "../workspace-apps";
import { asRecord, requiredString, toJsonValue } from "./workspace-command-input";

export const registerWorkspaceFileCommands = (
  fileManagerModel: FileManagerModel,
  onOpenFilesFavorite: (favorite: FileManagerFavorite) => void
) => [
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.readFiles, async (value) => {
    const instanceId = requiredString(asRecord(value), "instanceId");
    fileManagerModel.ensureInstance(instanceId);
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openFilesHome, async (value) => {
    const instanceId = requiredString(asRecord(value), "instanceId");
    fileManagerModel.ensureInstance(instanceId);
    await fileManagerModel.openHome(instanceId);
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openFilesDirectory, async (value) => {
    const input = asRecord(value);
    const instanceId = requiredString(input, "instanceId");
    fileManagerModel.ensureInstance(instanceId);
    await fileManagerModel.openDirectory(instanceId, requiredString(input, "path"));
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openFilesTrash, async (value) => {
    const instanceId = requiredString(asRecord(value), "instanceId");
    fileManagerModel.ensureInstance(instanceId);
    await fileManagerModel.openTrash(instanceId);
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openFilesDownloads, async (value) => {
    const instanceId = requiredString(asRecord(value), "instanceId");
    fileManagerModel.ensureInstance(instanceId);
    await fileManagerModel.openDownloads(instanceId);
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openFilesFavorite, async (value) => {
    const input = asRecord(value);
    const instanceId = requiredString(input, "instanceId");
    const favoriteId = requiredString(input, "favoriteId");
    fileManagerModel.ensureInstance(instanceId);
    const state = fileManagerModel.getState(instanceId);
    const favorite = state?.favorites.find((item) => item.id === favoriteId);
    if (favorite === undefined) {
      throw new Error(`Core Files favorite is unavailable: ${favoriteId}`);
    }
    if (favorite.kind === undefined || favorite.kind === "path") {
      await fileManagerModel.openDirectory(instanceId, favorite.path);
    } else {
      onOpenFilesFavorite(favorite);
    }
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "apps:open"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.navigateFiles, async (value) => {
    const input = asRecord(value);
    const instanceId = requiredString(input, "instanceId");
    const direction = requiredString(input, "direction");
    if (direction === "back") {
      await fileManagerModel.goBack(instanceId);
    } else if (direction === "forward") {
      await fileManagerModel.goForward(instanceId);
    } else if (direction === "up") {
      await fileManagerModel.goUp(instanceId);
    } else if (direction === "refresh") {
      await fileManagerModel.refresh(instanceId);
    } else {
      throw new Error(`Core command direction is invalid: ${direction}`);
    }
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.setFilesPresentation, async (value) => {
    const input = asRecord(value);
    const mode = requiredString(input, "mode");
    if (mode !== "list" && mode !== "large") {
      throw new Error(`Core command presentation mode is invalid: ${mode}`);
    }
    const instanceId = requiredString(input, "instanceId");
    fileManagerModel.setPresentationMode(instanceId, mode);
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.selectFilesEntry, async (value) => {
    const input = asRecord(value);
    const instanceId = requiredString(input, "instanceId");
    fileManagerModel.selectEntry(instanceId, requiredString(input, "entryId"));
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.selectFilesTrashEntry, async (value) => {
    const input = asRecord(value);
    const instanceId = requiredString(input, "instanceId");
    fileManagerModel.selectTrashEntry(instanceId, requiredString(input, "entryId"));
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.createFilesEntry, async (value) => {
    const input = asRecord(value);
    const instanceId = requiredString(input, "instanceId");
    const kind = requiredString(input, "kind");
    if (kind !== "file" && kind !== "directory") {
      throw new Error(`Core command entry kind is invalid: ${kind}`);
    }
    fileManagerModel.beginCreateDraft(instanceId, kind);
    fileManagerModel.updateCreateDraft(instanceId, requiredString(input, "name"));
    await fileManagerModel.commitCreateDraft(instanceId);
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.moveFilesSelectionToTrash, async (value) => {
    const instanceId = requiredString(asRecord(value), "instanceId");
    await fileManagerModel.moveSelectionToTrash(instanceId);
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.restoreFilesSelection, async (value) => {
    const instanceId = requiredString(asRecord(value), "instanceId");
    await fileManagerModel.restoreSelectionFromTrash(instanceId);
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.emptyFilesTrash, async (value) => {
    const instanceId = requiredString(asRecord(value), "instanceId");
    await fileManagerModel.emptyTrash(instanceId);
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.toggleFilesFavorite, async (value) => {
    const instanceId = requiredString(asRecord(value), "instanceId");
    await fileManagerModel.toggleCurrentDirectoryFavorite(instanceId);
    return toJsonValue(fileManagerModel.getState(instanceId));
  }, "files:write"),
];
