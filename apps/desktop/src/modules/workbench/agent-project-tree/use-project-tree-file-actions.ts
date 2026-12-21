import { useCallback } from "react";
import { writeClipboardText } from "../../../shared/clipboard";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import type { AgentProjectTreeModel } from "./types";
import { isValidEntryName, joinPath, parentDirectoryOf, relativeProjectPath } from "./tree-paths";

const copyPath = (path: string, relativeTo?: string): void => {
  void writeClipboardText(relativeTo === undefined ? path : relativeProjectPath(relativeTo, path));
};

export const useProjectTreeFileActions = (
  desktopApi: LyraDesktopApi | null, instanceId: string, model: AgentProjectTreeModel,
  loadDirectory: (path: string) => void, onError: (message: string | null) => void,
  directoryStatesRef: { readonly current: Readonly<Record<string, unknown>> }
) => {
  const runCreate = useCallback(async (
    parentPath: string,
    kind: "file" | "directory",
    name: string
  ): Promise<void> => {
    if (desktopApi?.files === undefined || isValidEntryName(name) === false) {
      return;
    }
    const nextPath = joinPath(parentPath, name.trim());
    try {
      if (kind === "directory") {
        await desktopApi.files.createFolder({ parentPath, name: name.trim() });
        model.revealPath(instanceId, nextPath);
        loadDirectory(parentPath);
        return;
      }
      await desktopApi.files.createFile({ parentPath, name: name.trim() });
      loadDirectory(parentPath);
      await model.openFile(instanceId, nextPath);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    }
  }, [desktopApi, instanceId, loadDirectory, model, onError]);

  const trashPath = useCallback(async (path: string) => {
    if (desktopApi?.files === undefined) return;
    try {
      await desktopApi.files.moveToTrash({ paths: [path] });
      loadDirectory(parentDirectoryOf(path));
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    }
  }, [desktopApi, loadDirectory, onError]);
  const revealPath = useCallback((path: string) => {
    void desktopApi?.revealInFolder?.(path);
  }, [desktopApi]);
  const openTreeFile = useCallback((path: string, options?: { readonly pinned?: boolean }) => {
    onError(null);
    const open = options?.pinned === true
      ? model.openFile(instanceId, path, undefined, { pinned: true })
      : model.openFile(instanceId, path);
    void open.catch((error: unknown) => onError(error instanceof Error ? error.message : String(error)));
  }, [instanceId, model, onError]);
  const openSearchHit = useCallback((path: string, line: number, column: number) => {
    onError(null);
    void model.openFile(instanceId, path, { line, column }).catch(
      (error: unknown) => onError(error instanceof Error ? error.message : String(error))
    );
  }, [instanceId, model, onError]);
  const toggleDirectory = useCallback((path: string) => {
    model.toggleDirectory(instanceId, path);
    if (directoryStatesRef.current[path] === undefined) loadDirectory(path);
  }, [directoryStatesRef, instanceId, loadDirectory, model]);
  const selectPath = useCallback((path: string) => {
    model.revealPath(instanceId, path);
  }, [instanceId, model]);
  return { runCreate, trashPath, revealPath, copyPath, openTreeFile, openSearchHit, toggleDirectory, selectPath };
};
