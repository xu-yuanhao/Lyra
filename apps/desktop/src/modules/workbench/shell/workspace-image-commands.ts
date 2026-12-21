import type { ImageViewerBackground, ImageViewerModel } from "../image-viewer";
import { CORE_HOST_COMMANDS, registerWorkspaceCoreCommand } from "../workspace-apps";
import { asRecord, optionalNumber, optionalString, requiredString, toJsonValue } from "./workspace-command-input";

export const registerWorkspaceImageCommands = (imageViewerModel: ImageViewerModel) => [
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.readImage, async (value) => {
    const instanceId = requiredString(asRecord(value), "instanceId");
    return toJsonValue(imageViewerModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openImage, async (value) => {
    const input = asRecord(value);
    const instanceId = requiredString(input, "instanceId");
    await imageViewerModel.openImage(instanceId, requiredString(input, "path"));
    return toJsonValue(imageViewerModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openAdjacentImage, async (value) => {
    const input = asRecord(value);
    const direction = optionalNumber(input, "direction");
    if (direction !== -1 && direction !== 1) {
      throw new Error("Core command direction must be -1 or 1.");
    }
    const instanceId = requiredString(input, "instanceId");
    await imageViewerModel.openAdjacent(instanceId, direction);
    return toJsonValue(imageViewerModel.getState(instanceId));
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.setImageViewport, async (value) => {
    const input = asRecord(value);
    const backgroundValue = optionalString(input, "background");
    const zoom = optionalNumber(input, "zoom");
    const offsetX = optionalNumber(input, "offsetX");
    const offsetY = optionalNumber(input, "offsetY");
    const rotation = optionalNumber(input, "rotation");
    const background: ImageViewerBackground | undefined =
      backgroundValue === "checkerboard" || backgroundValue === "dark" || backgroundValue === "light"
        ? backgroundValue
        : undefined;
    imageViewerModel.setViewport(requiredString(input, "instanceId"), {
      ...(zoom === undefined ? {} : { zoom }),
      ...(offsetX === undefined ? {} : { offsetX }),
      ...(offsetY === undefined ? {} : { offsetY }),
      ...(rotation === undefined ? {} : { rotation }),
      ...(background === undefined ? {} : { background })
    });
    return null;
  }, "files:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.resetImageViewport, async (value) => {
    imageViewerModel.resetViewport(requiredString(asRecord(value), "instanceId"));
    return null;
  }, "files:read"),
];
