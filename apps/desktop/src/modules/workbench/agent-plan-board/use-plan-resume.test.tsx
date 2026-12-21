import { act, renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { usePlanResume } from "./use-plan-resume";

it("hides the resume action when no handler is available", async () => {
  const { result } = renderHook(() => usePlanResume("set_aside", undefined));
  expect(result.current.canShowResume).toBe(false);
  await act(() => result.current.handleResume());
  expect(result.current.resuming).toBe(false);
});

it("clears the pending state after a failed resume so it can be retried", async () => {
  const failure = new Error("Resume failed");
  const resume = vi.fn(async () => {}).mockRejectedValueOnce(failure);
  const { result } = renderHook(() => usePlanResume("set_aside", resume));
  expect(result.current.canShowResume).toBe(true);
  await act(async () => {
    await expect(result.current.handleResume()).rejects.toBe(failure);
  });
  expect(result.current.resuming).toBe(false);
  await act(() => result.current.handleResume());
  expect(resume).toHaveBeenCalledTimes(2);
});
