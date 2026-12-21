import { useCallback, useEffect, useMemo, useState } from "react";
import type { createFirstPartyAppModule, FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { resolveMessages } from "./l10n/resolve";
import { isRecord, parseFilesModuleState } from "./parse";
import type { FileLocation, FilesModuleState } from "./types";

export const COMMANDS = {
  read: "lyra.core.files.read",
  openHome: "lyra.core.files.open-home",
  openDirectory: "lyra.core.files.open-directory",
  openTrash: "lyra.core.files.open-trash",
  openDownloads: "lyra.core.files.open-downloads",
  openFavorite: "lyra.core.files.open-favorite",
  navigate: "lyra.core.files.navigate",
  setPresentation: "lyra.core.files.set-presentation",
  selectEntry: "lyra.core.files.select-entry",
  selectTrashEntry: "lyra.core.files.select-trash-entry",
  createEntry: "lyra.core.files.create-entry",
  moveSelectionToTrash: "lyra.core.files.move-selection-to-trash",
  restoreSelection: "lyra.core.files.restore-selection",
  emptyTrash: "lyra.core.files.empty-trash",
  toggleFavorite: "lyra.core.files.toggle-favorite",
  openResource: "lyra.core.open-resource"
} as const;

export const filesCommandHandlers: NonNullable<Parameters<typeof createFirstPartyAppModule>[0]["commandHandlers"]> = {
  "lyra.files.refresh": (host, input) =>
    host.executeCommand(COMMANDS.navigate, isRecord(input)
      ? { ...input, direction: "refresh" }
      : { direction: "refresh" }),
  "lyra.files.open-home": (host, input) =>
    host.executeCommand(COMMANDS.openHome, input)
};

export const EVENTS = {
  changed: "lyra.core.files-changed"
} as const;

export const useFiles = ({
  host,
  instanceId,
  presentation,
  updateOpaqueState
}: FirstPartySurfaceProps) => {
  const labels = useMemo(
    () => resolveMessages(presentation.locale),
    [presentation.locale]
  );
  const [state, setState] = useState<FilesModuleState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [createKind, setCreateKind] = useState<"file" | "directory" | null>(null);
  const [createName, setCreateName] = useState("");
  const [destructiveAction, setDestructiveAction] = useState<
    "move-to-trash" | "empty-trash" | null
  >(null);
  const [showingFavorites, setShowingFavorites] = useState(false);

  const acceptState = useCallback((value: unknown) => {
    const next = parseFilesModuleState(value);
    setState(next);
    setError(null);
    if (next !== null) {
      updateOpaqueState({
        viewKind: next.viewKind,
        presentationMode: next.presentationMode,
        ...(next.currentLocation?.path === undefined
          ? {}
          : { currentPath: next.currentLocation.path })
      });
    }
    return next;
  }, [updateOpaqueState]);

  const refresh = useCallback(async () => {
    try {
      acceptState(await host.executeCommand(COMMANDS.read, { instanceId }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [acceptState, host, instanceId]);

  const run = useCallback(async (
    command: string,
    input: Readonly<Record<string, string | number | boolean>> = {}
  ) => {
    try {
      const result = await host.executeCommand(command, { instanceId, ...input });
      acceptState(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [acceptState, host, instanceId]);

  useEffect(() => {
    void refresh();
    try {
      const registration = host.subscribeEvent(EVENTS.changed, async (value) => {
        if (!isRecord(value) || !Array.isArray(value.instanceIds)) {
          await refresh();
          return;
        }
        const changedInstanceIds = value.instanceIds.filter(
          (item): item is string => typeof item === "string"
        );
        if (changedInstanceIds.includes(instanceId)) {
          await refresh();
        }
      });
      return () => registration.dispose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      return undefined;
    }
  }, [host, instanceId, refresh]);

  useEffect(() => {
    setDestructiveAction(null);
    setShowingFavorites(false);
  }, [state?.viewKind]);

  const openLocation = useCallback((location: FileLocation) => {
    setShowingFavorites(false);
    if (location.specialId === "trash" || location.kind === "trash") {
      void run(COMMANDS.openTrash);
    } else if (location.specialId === "downloadManager") {
      void run(COMMANDS.openDownloads);
    } else if (location.path !== undefined) {
      void run(COMMANDS.openDirectory, { path: location.path });
    } else {
      void run(COMMANDS.openHome);
    }
  }, [run]);

  const currentFavorite = Boolean(
    state?.currentLocation?.path !== undefined
    && state.favorites.some((item) => item.path === state.currentLocation?.path)
  );

  const sidebarLocations = (state?.systemLocations ?? []).filter((location) =>
    location.specialId !== "downloadManager"
    && location.specialId !== "home"
    && location.specialId !== "trash"
    && location.kind !== "home"
    && location.kind !== "trash"
  );
  const trimmedCreateName = createName.trim();
  const canCreate = createKind !== null && trimmedCreateName.length > 0;

  return {
    labels, state, instanceId, error, createKind, createName, destructiveAction, currentFavorite, showingFavorites,
    sidebarLocations, canCreate,
    onOpenHome: () => {
      setShowingFavorites(false);
      void run(COMMANDS.openHome);
    },
    onOpenDownloads: () => {
      setShowingFavorites(false);
      void run(COMMANDS.openDownloads);
    },
    onOpenTrash: () => {
      setShowingFavorites(false);
      void run(COMMANDS.openTrash);
    },
    onOpenFavorite: (favoriteId: string) => {
      setShowingFavorites(false);
      void run(COMMANDS.openFavorite, { favoriteId });
    },
    onOpenFavorites: () => setShowingFavorites(true),
    onOpenLocation: openLocation,
    onNavigate: (direction: "back" | "forward" | "up" | "refresh") => void run(COMMANDS.navigate, { direction }),
    onSetPresentation: (mode: "list" | "large") => void run(COMMANDS.setPresentation, { mode }),
    onToggleFavorite: () => void run(COMMANDS.toggleFavorite),
    onBeginCreate: setCreateKind,
    onCreateNameChange: setCreateName,
    onCreate: () => {
      if (!canCreate) return;
      void run(COMMANDS.createEntry, { kind: createKind, name: trimmedCreateName }).then(() => {
        setCreateKind(null);
        setCreateName("");
      });
    },
    onCancelCreate: () => setCreateKind(null),
    onSelectEntry: (entryId: string) => void run(COMMANDS.selectEntry, { entryId }),
    onOpenEntry: (kind: "file" | "directory", path: string) => {
      if (kind === "directory") {
        void run(COMMANDS.openDirectory, { path });
      } else {
        void host.executeCommand(COMMANDS.openResource, { path });
      }
    },
    onSelectTrashEntry: (entryId: string) => void run(COMMANDS.selectTrashEntry, { entryId }),
    onBeginDestructive: setDestructiveAction,
    onCancelDestructive: () => setDestructiveAction(null),
    onConfirmDestructive: () => {
      const command = destructiveAction === "move-to-trash"
        ? COMMANDS.moveSelectionToTrash
        : COMMANDS.emptyTrash;
      setDestructiveAction(null);
      void run(command);
    },
    onRestore: () => void run(COMMANDS.restoreSelection),
  };
};
