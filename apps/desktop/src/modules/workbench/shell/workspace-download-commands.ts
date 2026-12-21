import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { CORE_HOST_COMMANDS, registerWorkspaceCoreCommand } from "../workspace-apps";
import { asRecord, requiredString, toJsonValue } from "./workspace-command-input";

export const registerWorkspaceDownloadCommands = (desktopApi: LyraDesktopApi | null) => [
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.readDownloads, async () => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) {
      throw new Error("Core download runtime is unavailable.");
    }
    return toJsonValue(await downloads.list());
  }, "downloads:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.enqueueDownload, async (value) => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) {
      throw new Error("Core download runtime is unavailable.");
    }
    return toJsonValue(await downloads.enqueue({
      text: requiredString(asRecord(value), "text")
    }));
  }, "downloads:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.pauseDownload, async (value) => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) throw new Error("Core download runtime is unavailable.");
    return toJsonValue(await downloads.pause({
      taskId: requiredString(asRecord(value), "taskId")
    }));
  }, "downloads:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.resumeDownload, async (value) => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) throw new Error("Core download runtime is unavailable.");
    return toJsonValue(await downloads.resume({
      taskId: requiredString(asRecord(value), "taskId")
    }));
  }, "downloads:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.cancelDownload, async (value) => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) throw new Error("Core download runtime is unavailable.");
    return toJsonValue(await downloads.cancel({
      taskId: requiredString(asRecord(value), "taskId")
    }));
  }, "downloads:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.retryDownload, async (value) => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) throw new Error("Core download runtime is unavailable.");
    return toJsonValue(await downloads.retry({
      taskId: requiredString(asRecord(value), "taskId")
    }));
  }, "downloads:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.removeDownload, async (value) => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) throw new Error("Core download runtime is unavailable.");
    await downloads.remove({ taskId: requiredString(asRecord(value), "taskId") });
    return null;
  }, "downloads:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.pauseAllDownloads, async () => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) throw new Error("Core download runtime is unavailable.");
    return toJsonValue(await downloads.pauseAll());
  }, "downloads:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.resumeAllDownloads, async () => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) throw new Error("Core download runtime is unavailable.");
    return toJsonValue(await downloads.resumeAll());
  }, "downloads:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.cancelAllDownloads, async () => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) throw new Error("Core download runtime is unavailable.");
    return toJsonValue(await downloads.cancelAll());
  }, "downloads:write"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.openDownloadedFile, async (value) => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) throw new Error("Core download runtime is unavailable.");
    return downloads.openFile({ taskId: requiredString(asRecord(value), "taskId") });
  }, "downloads:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.revealDownloadedFile, async (value) => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) throw new Error("Core download runtime is unavailable.");
    return downloads.revealFile({ taskId: requiredString(asRecord(value), "taskId") });
  }, "downloads:read"),
  registerWorkspaceCoreCommand(CORE_HOST_COMMANDS.setDownloadPriority, async (value) => {
    const downloads = desktopApi?.downloads;
    if (downloads === undefined) throw new Error("Core download runtime is unavailable.");
    const input = asRecord(value);
    const priority = requiredString(input, "priority");
    if (priority !== "low" && priority !== "normal" && priority !== "high") {
      throw new Error("Core download priority is invalid.");
    }
    return toJsonValue(await downloads.setPriority({
      taskId: requiredString(input, "taskId"),
      priority
    }));
  }, "downloads:write"),
];
