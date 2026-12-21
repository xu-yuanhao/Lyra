import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { LyraDesktopApi } from "../../../../../../shared/desktop-bridge";
import type { SessionMeta } from "../../core/types";
import { useBackgroundTerminals } from "./use-background-terminals";

test("closing a session's background terminal refreshes its list", async () => {
  const terminal = { sessionId: "terminal-1", title: "Build" };
  const listPrivateTerminals = vi.fn().mockResolvedValueOnce([terminal]).mockResolvedValue([]);
  const closePrivateTerminal = vi.fn().mockResolvedValue(undefined);
  const api = { agent: { listPrivateTerminals, closePrivateTerminal } } as unknown as LyraDesktopApi;
  const { result } = renderHook(() => useBackgroundTerminals({ id: " agent-1 " } as SessionMeta, api));

  await waitFor(() => expect(result.current.privateTerminals).toEqual([terminal]));
  await act(async () => result.current.closePrivate("terminal-1"));
  expect(closePrivateTerminal).toHaveBeenCalledWith({ sessionId: "agent-1", terminalSessionId: "terminal-1" });
  expect(result.current.privateTerminals).toEqual([]);
});
