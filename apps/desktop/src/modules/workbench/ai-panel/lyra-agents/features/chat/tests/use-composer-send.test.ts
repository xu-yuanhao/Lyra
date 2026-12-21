import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useComposerSend } from "../use-composer-send";

it("ignores duplicate cancellation while pending and lets the user retry after failure", async () => {
  let rejectCancellation!: (error: Error) => void;
  const onCancelTurn = vi.fn()
    .mockImplementationOnce(() => new Promise<void>((_resolve, reject) => {
      rejectCancellation = reject;
    }))
    .mockResolvedValueOnce(undefined);
  const { result } = renderHook(() => useComposerSend({
    disabled: false,
    readSegments: () => [],
    onSend: vi.fn(),
    onStart: vi.fn(),
    onSuccess: vi.fn(),
    onCancelTurn
  }));

  let cancellation!: Promise<void>;
  act(() => {
    cancellation = result.current.cancelTurn();
    void result.current.cancelTurn();
  });
  expect(onCancelTurn).toHaveBeenCalledTimes(1);
  expect(result.current.cancelBusy).toBe(true);

  await act(async () => {
    rejectCancellation(new Error("cancel failed"));
    await expect(cancellation).rejects.toThrow("cancel failed");
  });
  expect(result.current.cancelBusy).toBe(false);
  await act(() => result.current.cancelTurn());
  expect(onCancelTurn).toHaveBeenCalledTimes(2);
});
