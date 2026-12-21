import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { AppStatusProvider, reportWorkbenchError } from "./app-status-host";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AppStatusProvider", () => {
  test("uses injected defaultErrorTitle when reportWorkbenchError omits a title", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    render(
      <AppStatusProvider defaultErrorTitle={() => "Localized failure"}>
        <div>content</div>
      </AppStatusProvider>
    );

    act(() => {
      reportWorkbenchError(new Error("disk full"));
    });

    await waitFor(() => {
      expect(screen.getByText("Localized failure")).toBeInTheDocument();
      expect(screen.getByText("disk full")).toBeInTheDocument();
    });
  });

  test("does not capture window errors unless captureWindowErrors is enabled", () => {
    const addListener = vi.spyOn(window, "addEventListener");
    render(
      <AppStatusProvider unexpectedErrorTitle="Unexpected failure">
        <div>content</div>
      </AppStatusProvider>
    );

    expect(addListener).not.toHaveBeenCalledWith("error", expect.any(Function));
    expect(addListener).not.toHaveBeenCalledWith("unhandledrejection", expect.any(Function));
  });

  test("applies injected error filter and unexpectedErrorTitle when captureWindowErrors is enabled", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const suppressJsdomError = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener("error", suppressJsdomError);
    try {
      render(
        <AppStatusProvider
          captureWindowErrors
          defaultErrorTitle="Fallback failure"
          unexpectedErrorTitle="Injected interface error"
          shouldIgnoreWindowError={(event) => event.message.includes("ignore-me")}
        >
          <div>content</div>
        </AppStatusProvider>
      );

      act(() => {
        window.dispatchEvent(new ErrorEvent("error", {
          cancelable: true,
          message: "ignore-me noise",
          error: new Error("ignore-me noise")
        }));
      });

      await Promise.resolve();
      expect(screen.queryByText("Injected interface error")).not.toBeInTheDocument();

      act(() => {
        window.dispatchEvent(new ErrorEvent("error", {
          cancelable: true,
          message: "real failure",
          error: new Error("real failure")
        }));
      });

      await waitFor(() => {
        expect(screen.getByText("Injected interface error")).toBeInTheDocument();
        expect(screen.getByText("real failure")).toBeInTheDocument();
      });
    } finally {
      window.removeEventListener("error", suppressJsdomError);
    }
  });
});
