import { useCallback, useEffect, useRef, useState } from "react";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import type { FileManagerDirectoryPatch, FileManagerEntry } from "../../../shared/file-manager";
import { prepareEntries, type DirectoryStateMap } from "./visible-rows";

export const applyPatchToEntries = (
  entries: readonly FileManagerEntry[],
  patch: FileManagerDirectoryPatch
): readonly FileManagerEntry[] => {
  if (patch.kind === "reset") {
    return patch.snapshot?.entries === undefined ? entries : prepareEntries(patch.snapshot.entries);
  }
  if (patch.kind === "remove") {
    const removePath = patch.path ?? patch.oldPath;
    if (removePath === undefined) return entries;
    return entries.filter((entry) => entry.path !== removePath);
  }
  if (patch.kind === "rename") {
    if (patch.oldPath === undefined || patch.entry === undefined) return entries;
    return prepareEntries([
      ...entries.filter((entry) => entry.path !== patch.oldPath),
      patch.entry
    ]);
  }
  if (patch.entry === undefined) return entries;
  const next = entries.filter((entry) => entry.path !== patch.entry!.path);
  next.push(patch.entry);
  return prepareEntries(next);
};

export const isHydrationOnlyDirectoryPatch = (
  entries: readonly FileManagerEntry[],
  patch: FileManagerDirectoryPatch
): boolean => {
  if (patch.kind !== "update" || patch.entry === undefined) {
    return false;
  }
  const current = entries.find((entry) => entry.path === patch.entry!.path);
  if (current === undefined) {
    return false;
  }
  return (
    current.name === patch.entry.name &&
    current.kind === patch.entry.kind &&
    current.isHidden === patch.entry.isHidden
  );
};

export const useProjectTreeDirectories = (
  desktopApi: LyraDesktopApi | null, rootPath: string, expandedPaths: ReadonlySet<string>, refreshKey: number, unavailable: string
) => {
  const files = desktopApi?.files;
  const [directoryStates, setDirectoryStates] = useState<DirectoryStateMap>({});
  const subByPathRef = useRef<Map<string, { subscriptionId: string; generation: number }>>(new Map());
  const pathBySubIdRef = useRef<Map<string, string>>(new Map());
  const directoryStatesRef = useRef(directoryStates);
  const inflightLoadsRef = useRef(new Set<string>());
  directoryStatesRef.current = directoryStates;

  const setDirectoryState = useCallback((
    path: string,
    next: DirectoryStateMap[string]
  ): void => {
    if (next === undefined) {
      return;
    }
    setDirectoryStates((current) => ({
      ...current,
      [path]: next
    }));
  }, []);

  const loadDirectory = useCallback((path: string): void => {
    const existing = directoryStatesRef.current[path];
    if (existing?.status === "ready" || inflightLoadsRef.current.has(path)) {
      return;
    }
    if (files === undefined) {
      setDirectoryState(path, {
        status: "error",
        entries: [],
        errorMessage: unavailable
      });
      return;
    }

    inflightLoadsRef.current.add(path);
    setDirectoryState(path, {
      status: "loading",
      entries: existing?.entries ?? [],
      errorMessage: null
    });
    const useSubscribe = typeof files.subscribeDirectory === "function";

    const load = useSubscribe
      ? files.subscribeDirectory!({ path }).then((response) => ({
          entries: response.snapshot.entries,
          subscriptionId: response.subscriptionId,
          generation: response.snapshot.generation
        }))
      : files.readDirectory({ path }).then((response) => ({
          entries: response.entries,
          subscriptionId: undefined as string | undefined,
          generation: undefined as number | undefined
        }));

    void load
      .then((result) => {
        if (result.subscriptionId !== undefined) {
          subByPathRef.current.set(path, {
            subscriptionId: result.subscriptionId,
            generation: result.generation ?? 0
          });
          pathBySubIdRef.current.set(result.subscriptionId, path);
        }
        setDirectoryState(path, {
          status: "ready",
          entries: prepareEntries(result.entries),
          errorMessage: null
        });
      })
      .catch((error: unknown) => {
        setDirectoryState(path, {
          status: "error",
          entries: [],
          errorMessage: error instanceof Error ? error.message : String(error)
        });
      })
      .finally(() => {
        inflightLoadsRef.current.delete(path);
      });
  }, [files, unavailable, setDirectoryState]);

  useEffect(() => {
    if (files?.onDirectoryPatch === undefined) return undefined;
    let frame = 0;
    const pending = new Map<string, FileManagerDirectoryPatch[]>();
    const flush = (): void => {
      frame = 0;
      const batches = [...pending.entries()];
      pending.clear();
      setDirectoryStates((current) => {
        let next = current;
        let changed = false;
        for (const [path, patches] of batches) {
          const node = next[path];
          if (node === undefined || node.status !== "ready") continue;
          let entries = node.entries;
          for (const patch of patches) {
            if (isHydrationOnlyDirectoryPatch(entries, patch)) {
              continue;
            }
            entries = applyPatchToEntries(entries, patch);
          }
          if (entries === node.entries) continue;
          if (!changed) {
            next = { ...current };
            changed = true;
          }
          next[path] = { ...node, entries };
        }
        return next;
      });
    };
    const unsubscribe = files.onDirectoryPatch((patch: FileManagerDirectoryPatch) => {
      const path = pathBySubIdRef.current.get(patch.subscriptionId);
      if (path === undefined) return;
      const sub = subByPathRef.current.get(path);
      if (sub === undefined || patch.generation < sub.generation) return;
      subByPathRef.current.set(path, { subscriptionId: sub.subscriptionId, generation: patch.generation });
      const queued = pending.get(path) ?? [];
      queued.push(patch);
      pending.set(path, queued);
      if (frame === 0) {
        frame = requestAnimationFrame(flush);
      }
    });
    return () => {
      unsubscribe();
      if (frame !== 0) {
        cancelAnimationFrame(frame);
      }
    };
  }, [files]);

  useEffect(() => {
    return () => {
      for (const path of subByPathRef.current.keys()) {
        const sub = subByPathRef.current.get(path);
        if (sub !== undefined) {
          void files?.unsubscribeDirectory?.(sub.subscriptionId);
        }
      }
      subByPathRef.current.clear();
      pathBySubIdRef.current.clear();
    };
  }, [files, rootPath]);

  useEffect(() => {
    setDirectoryStates({});
    directoryStatesRef.current = {};
    inflightLoadsRef.current.clear();
    subByPathRef.current.clear();
    pathBySubIdRef.current.clear();
    loadDirectory(rootPath);
  }, [loadDirectory, refreshKey, rootPath]);

  useEffect(() => {
    for (const path of expandedPaths) {
      if (path === rootPath || directoryStates[path] !== undefined) {
        continue;
      }
      const listedAsDirectory = Object.values(directoryStates).some((node) =>
        node?.status === "ready" &&
        node.entries.some((entry) => entry.kind === "directory" && entry.path === path)
      );
      if (listedAsDirectory) {
        loadDirectory(path);
      }
    }
  }, [directoryStates, expandedPaths, loadDirectory, rootPath]);

  return { directoryStates, directoryStatesRef, loadDirectory };
};
