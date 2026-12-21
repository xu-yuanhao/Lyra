import { describe, expect, test, vi } from "vitest";

import {
  detectHtmlPreviewPlan,
  htmlPreviewPlanFromPackageJson,
  startHtmlPreviewCommand
} from "../detect-html-preview";

describe("htmlPreviewPlanFromPackageJson", () => {
  test("uses the package dev script for vite apps", () => {
    expect(htmlPreviewPlanFromPackageJson("/app", JSON.stringify({
      scripts: { dev: "vite" },
      devDependencies: { vite: "7.0.0" }
    }), true)).toEqual({
      kind: "command",
      cwd: "/app",
      command: "pnpm run dev",
      url: "http://127.0.0.1:5173"
    });
  });

  test("falls back to next when no dev script exists", () => {
    expect(htmlPreviewPlanFromPackageJson("/app", JSON.stringify({
      dependencies: { next: "15.0.0" }
    }), false)).toEqual({
      kind: "command",
      cwd: "/app",
      command: "pnpm exec next dev",
      url: "http://127.0.0.1:3000"
    });
  });

  test("returns null for packages without a preview command", () => {
    expect(htmlPreviewPlanFromPackageJson("/app", JSON.stringify({
      name: "lib"
    }), false)).toBeNull();
  });

  test("resolves and starts preview commands purely through injected FilePreviewHost", async () => {
    const startPreviewCommand = vi.fn(async () => undefined);
    const host = {
      readTextFile: vi.fn(async (filePath: string) =>
        filePath === "/app/package.json"
          ? JSON.stringify({ scripts: { dev: "vite" }, devDependencies: { vite: "7.0.0" } })
          : null
      ),
      fileExists: vi.fn(async (filePath: string) => filePath === "/app/vite.config.ts"),
      startPreviewCommand
    };

    const plan = await detectHtmlPreviewPlan("/app/src/index.html", host);
    expect(plan).toEqual({
      kind: "command",
      cwd: "/app",
      command: "pnpm run dev",
      url: "http://127.0.0.1:5173"
    });
    if (plan.kind === "command") {
      await startHtmlPreviewCommand(plan, host);
    }
    expect(startPreviewCommand).toHaveBeenCalledTimes(1);
    expect(await detectHtmlPreviewPlan("/app/src/index.html")).toEqual({ kind: "static" });
  });
});
