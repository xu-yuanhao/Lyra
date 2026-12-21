import {
  Copy,
  FilePlus2,
  FolderPlus,
  FolderUp,
  Image,
  Terminal,
  Trash2
} from "@lyra/icons";
import { useCallback, type MouseEvent } from "react";

import type { ContextMenuItem, ContextMenuModel } from "../context-menu";
import type { GlobalDialogModel } from "../global-dialog";
import { isImageViewerSupportedPath } from "../image-viewer";
import type { AgentProjectTreeLabels } from "./types";
import {
  createParentPath,
  parentDirectoryOf
} from "./tree-paths";

export type ProjectTreeContextTarget = {
  readonly path: string;
  readonly name: string;
  readonly kind: "file" | "directory";
};

export const useAgentProjectTreeContextMenu = ({
  runCreate,
  trashPath,
  revealPath,
  copyPath,
  labels,
  rootPath,
  selectPath,
  contextMenu,
  openDialog,
  onOpenFile,
  onOpenTerminal,
}: {
  readonly runCreate: (parentPath: string, kind: "file" | "directory", name: string) => Promise<void>;
  readonly trashPath: (path: string) => Promise<void>;
  readonly revealPath: (path: string) => void;
  readonly copyPath: (path: string, relativeTo?: string) => void;
  readonly labels: AgentProjectTreeLabels;
  readonly rootPath: string;
  readonly selectPath: (path: string) => void;
  readonly contextMenu: ContextMenuModel;
  readonly openDialog?: GlobalDialogModel["openDialog"];
  readonly onOpenFile?: (filePath: string) => void;
  readonly onOpenTerminal?: (cwd: string) => void;
}): ((
  event: MouseEvent<HTMLElement>,
  target: ProjectTreeContextTarget
) => void) => {
  const openCreateDialog = useCallback((
    parentPath: string,
    kind: "file" | "directory"
  ): void => {
    if (openDialog === undefined) {
      return;
    }
    openDialog({
      title: kind === "directory" ? labels.createFolderTitle : labels.createFileTitle,
      input: {
        id: `create-${kind}`,
        label: kind === "directory" ? labels.createFolderPlaceholder : labels.createFilePlaceholder,
        placeholder: kind === "directory" ? labels.createFolderPlaceholder : labels.createFilePlaceholder,
        submitActionId: "create"
      },
      actions: [
        { id: "cancel", label: labels.cancelAction },
        {
          id: "create",
          label: labels.createConfirm,
          tone: "primary",
          onSelect: ({ inputValue }) => {
            void runCreate(parentPath, kind, inputValue ?? "");
          }
        }
      ]
    });
  }, [
    labels.cancelAction,
    labels.createConfirm,
    labels.createFilePlaceholder,
    labels.createFileTitle,
    labels.createFolderPlaceholder,
    labels.createFolderTitle,
    openDialog,
    runCreate
  ]);

  const openDeleteDialog = useCallback((target: ProjectTreeContextTarget): void => {
    if (openDialog === undefined) {
      return;
    }
    openDialog({
      title: labels.deleteConfirmTitle,
      description: labels.deleteConfirmDescription.replaceAll("{name}", target.name),
      source: {
        title: target.name,
        subtitle: target.path,
        iconTone: "danger"
      },
      actions: [
        { id: "cancel", label: labels.cancelAction },
        {
          id: "delete",
          label: labels.deleteConfirmAction,
          tone: "danger",
          onSelect: () => {
            void trashPath(target.path);
          }
        }
      ]
    });
  }, [
    labels.cancelAction,
    labels.deleteConfirmAction,
    labels.deleteConfirmDescription,
    labels.deleteConfirmTitle,
    trashPath,
    openDialog
  ]);

  return useCallback((
    event: MouseEvent<HTMLElement>,
    target: ProjectTreeContextTarget
  ): void => {
    event.preventDefault();
    event.stopPropagation();
    selectPath(target.path);
    const isRoot = target.path.replace(/[\\/]+$/u, "") === rootPath.replace(/[\\/]+$/u, "");
    const parentPath = createParentPath(target.path, target.kind);
    const terminalCwd = target.kind === "directory" ? target.path : parentDirectoryOf(target.path);
    const items: ContextMenuItem[] = [];

    if (openDialog !== undefined) {
      items.push(
        {
          id: "new-file",
          label: labels.newFile,
          icon: <FilePlus2 size={14} />,
          onSelect: () => {
            openCreateDialog(parentPath, "file");
          }
        },
        {
          id: "new-folder",
          label: labels.newFolder,
          icon: <FolderPlus size={14} />,
          onSelect: () => {
            openCreateDialog(parentPath, "directory");
          }
        }
      );
    }

    items.push({
      id: "reveal",
      label: labels.revealInFolder,
      icon: <FolderUp size={14} />,
      separatorBefore: items.length > 0,
      onSelect: () => {
        revealPath(target.path);
      }
    });

    if (
      target.kind === "file" &&
      onOpenFile !== undefined &&
      isImageViewerSupportedPath(target.path)
    ) {
      items.push({
        id: "image-preview",
        label: labels.openInImagePreview,
        icon: <Image size={14} />,
        onSelect: () => {
          onOpenFile(target.path);
        }
      });
    }

    if (onOpenTerminal !== undefined) {
      items.push({
        id: "terminal",
        label: labels.openInTerminal,
        icon: <Terminal size={14} />,
        onSelect: () => {
          onOpenTerminal(terminalCwd);
        }
      });
    }

    items.push(
      {
        id: "copy-path",
        label: labels.copyPath,
        icon: <Copy size={14} />,
        separatorBefore: true,
        onSelect: () => {
          copyPath(target.path);
        }
      },
      {
        id: "copy-relative-path",
        label: labels.copyRelativePath,
        icon: <Copy size={14} />,
        onSelect: () => {
          copyPath(target.path, rootPath);
        }
      }
    );

    if (isRoot === false && openDialog !== undefined) {
      items.push({
        id: "delete",
        label: labels.moveToTrash,
        icon: <Trash2 size={14} />,
        danger: true,
        separatorBefore: true,
        onSelect: () => {
          openDeleteDialog(target);
        }
      });
    }

    contextMenu.openMenu({
      anchorX: event.clientX,
      anchorY: event.clientY,
      items
    });
  }, [
    contextMenu,
    labels.copyPath,
    labels.copyRelativePath,
    labels.moveToTrash,
    labels.newFile,
    labels.newFolder,
    labels.openInImagePreview,
    labels.openInTerminal,
    labels.revealInFolder,
    selectPath,
    onOpenFile,
    onOpenTerminal,
    openCreateDialog,
    openDeleteDialog,
    openDialog,
    revealPath,
    copyPath,
    rootPath
  ]);
};
