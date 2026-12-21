import { act, renderHook } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { LyraDesktopApi } from "../../../../shared/desktop-bridge";
import { useFileEditorModel } from "../service";

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe("useFileEditorModel rapid file switching", () => {
  test("ignores stale resolveProjectRoot completion after switching to a newer file", async () => {
    const statA = deferred<{ exists: boolean; isDirectory: boolean }>();
    const readTextFile = vi.fn(async ({ path }: { path: string }) => ({
      kind: "text" as const,
      content: path.endsWith("a.ts") ? "const a = 1;" : "const b = 2;",
      encoding: "utf8" as const,
      readOnly: false,
      revision: "rev-1",
      sizeBytes: 12
    }));
    const statFile = vi.fn(async ({ path }: { path: string }) => {
      if (path.startsWith("/proj-a/")) {
        return statA.promise;
      }
      return { exists: path.endsWith("package.json"), isDirectory: false };
    });
    const desktopApi = {
      appMeta: { platform: "win32" },
      files: { readTextFile, statFile }
    } as unknown as LyraDesktopApi;

    const { result } = renderHook(() =>
      useFileEditorModel({ desktopApi, onMetaChange: vi.fn() })
    );

    act(() => {
      result.current.ensureInstance("preview-1", { filePath: "/proj-a/a.ts" });
    });

    const openA = result.current.openFile("preview-1", "/proj-a/a.ts");
    await Promise.resolve();

    act(() => {
      result.current.ensureInstance("preview-1", { filePath: "/proj-b/b.ts" });
    });
    await act(async () => {
      await result.current.openFile("preview-1", "/proj-b/b.ts");
    });

    expect(result.current.getState("preview-1")?.filePath).toBe("/proj-b/b.ts");
    expect(result.current.getState("preview-1")?.content).toBe("const b = 2;");

    await act(async () => {
      statA.resolve({ exists: true, isDirectory: false });
      await openA;
    });

    expect(result.current.getState("preview-1")?.filePath).toBe("/proj-b/b.ts");
    expect(result.current.getState("preview-1")?.content).toBe("const b = 2;");
  });

  test("deduplicates concurrent hydrateIfNeeded + openFile and caches projectRoot stats", async () => {
    const readGate = deferred<{
      kind: "text";
      content: string;
      encoding: "utf8";
      readOnly: boolean;
      revision: string;
      sizeBytes: number;
    }>();
    const readTextFile = vi.fn(({ path }: { path: string }) =>
      path.endsWith("one.ts")
        ? readGate.promise
        : Promise.resolve({
            kind: "text" as const,
            content: "export const two = 2;",
            encoding: "utf8" as const,
            readOnly: false,
            revision: "rev-2",
            sizeBytes: 21
          })
    );
    const statFile = vi.fn(async ({ path }: { path: string }) => ({
      exists: path === "/repo/package.json",
      isDirectory: false
    }));
    const desktopApi = {
      appMeta: { platform: "win32" },
      files: { readTextFile, statFile }
    } as unknown as LyraDesktopApi;

    const { result } = renderHook(() =>
      useFileEditorModel({ desktopApi, onMetaChange: vi.fn() })
    );

    act(() => {
      result.current.ensureInstance("ed-1", { filePath: "/repo/src/one.ts" });
    });

    const p1 = result.current.hydrateIfNeeded("ed-1");
    const p2 = result.current.openFile("ed-1", "/repo/src/one.ts");
    expect(readTextFile).toHaveBeenCalledTimes(1);

    await act(async () => {
      readGate.resolve({
        kind: "text",
        content: "export const one = 1;",
        encoding: "utf8",
        readOnly: false,
        revision: "rev-1",
        sizeBytes: 21
      });
      await Promise.all([p1, p2]);
    });

    const statsAfterFirst = statFile.mock.calls.length;
    expect(statsAfterFirst).toBeGreaterThan(0);

    act(() => {
      result.current.ensureInstance("ed-1", { filePath: "/repo/src/two.ts" });
    });
    await act(async () => {
      await result.current.openFile("ed-1", "/repo/src/two.ts");
    });

    expect(statFile).toHaveBeenCalledTimes(statsAfterFirst);
    expect(result.current.getState("ed-1")?.projectRoot).toBe("/repo");
  });

  test("notifies subscribers without re-rendering the shell host for external instances", async () => {
    let hostRenders = 0;
    const desktopApi = {
      appMeta: { platform: "win32" },
      files: {
        readTextFile: vi.fn(async () => ({
          kind: "text" as const,
          content: "hello",
          encoding: "utf8" as const,
          readOnly: false,
          revision: "rev-1",
          sizeBytes: 5
        })),
        statFile: vi.fn(async () => ({ exists: false, isDirectory: false }))
      }
    } as unknown as LyraDesktopApi;

    const { result } = renderHook(() => {
      hostRenders += 1;
      return useFileEditorModel({ desktopApi, onMetaChange: vi.fn() });
    });

    const listener = vi.fn();
    const unsubscribe = result.current.subscribe(listener);

    act(() => {
      result.current.syncExternalInstances(["tree-ed-1"]);
    });
    const rendersBeforeSwitch = hostRenders;

    act(() => {
      result.current.ensureInstance("tree-ed-1", { filePath: "/repo/a.ts" });
    });
    await act(async () => {
      await result.current.openFile("tree-ed-1", "/repo/a.ts");
    });

    expect(hostRenders).toBe(rendersBeforeSwitch);
    expect(listener).toHaveBeenCalled();
    expect(result.current.getState("tree-ed-1")?.content).toBe("hello");
    unsubscribe();
  });
});
