import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";

import {
  scanWorkbenchDesignContracts,
  scanCssText,
  scanInlineStyleLiterals,
  scanLegacyVisualTokenConsumers,
  scanUiImportBoundaries,
  scanUiServiceLocatorBoundaries,
  validateGlobalPatterns,
  scanWorkbenchShellEntrypointSize,
  scanWorkbenchUiComposition,
  validateDeletedStyleEntrypoints,
  validateSelectorRules
} from "../../../../../../../tools/verify-workbench-style";
import { resolveMaterialThemeVars, resolveThemeVars } from "../service";

const materialStyles = readFileSync(
  resolve(process.cwd(), "src/renderer/styles/material.scss"),
  "utf8"
);
const agentsStyles = readFileSync(
  resolve(process.cwd(), "src/renderer/styles/agents.scss"),
  "utf8"
);

describe("workbench UI guard", () => {
  test("allows approved breakpoint literals in CSS", () => {
    const css = `
      @media (max-width: 980px) {
        .demo { padding: var(--lyra-unit-12); }
      }
      @media (max-width: 720px) {
        .demo { gap: var(--lyra-unit-8); }
      }
    `;
    expect(scanCssText("apps/desktop/src/renderer/styles/surfaces.scss", css)).toEqual([]);
  });

  test("flags raw px literals in CSS", () => {
    const css = `.demo { padding: 12px; }`;
    expect(scanCssText("apps/desktop/src/renderer/styles/surfaces.scss", css)[0]).toContain("raw length literal 12px");
  });

  test("allows raw values only in token and material sources", () => {
    const rawColorCss = `.demo { color: #ffffff; background: rgba(0, 0, 0, 0.2); }`;
    expect(scanCssText("apps/desktop/src/renderer/styles/surfaces.scss", rawColorCss)[0]).toContain("raw color literal #ffffff");
    expect(scanCssText("apps/desktop/src/renderer/styles/tokens.css", rawColorCss)).toEqual([]);
    expect(scanCssText("apps/desktop/src/renderer/styles/material.scss", rawColorCss)).toEqual([]);
  });

  test("flags raw line-height ratios", () => {
    const css = `.demo { line-height: 1.55; }\n.ok { line-height: var(--lyra-text-line-relaxed); }`;
    const violations = scanCssText("apps/desktop/src/renderer/styles/surfaces.scss", css);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("raw line-height 1.55");
  });

  test("flags retired control-height tiers", () => {
    for (const tier of ["22", "26", "30"]) {
      const violations = scanCssText(
        "apps/desktop/src/renderer/styles/surfaces.scss",
        `.demo { height: var(--lyra-control-h-${tier}); }`
      );
      expect(violations[0]).toContain(`retired control-height tier --lyra-control-h-${tier}`);
    }
    expect(scanCssText(
      "apps/desktop/src/renderer/styles/surfaces.scss",
      `.ok { height: var(--lyra-control-h-24); width: var(--lyra-control-h-28); }`
    )).toEqual([]);
  });

  test("flags off-scale and retired text sizes", () => {
    for (const token of [
      "--lyra-text-size-11",
      "--lyra-text-size-13",
      "--lyra-text-size-18",
      "--lyra-text-size-meta",
      "--lyra-text-size-body-strong",
      "--lyra-text-ui-xl"
    ]) {
      const violations = scanCssText(
        "apps/desktop/src/renderer/styles/surfaces.scss",
        `.demo { font-size: var(${token}); }`
      );
      expect(violations[0]).toContain(token);
    }
    const allowed = scanCssText(
      "apps/desktop/src/renderer/styles/surfaces.scss",
      `.a { font-size: var(--lyra-text-size-12); }
       .b { font-size: var(--lyra-text-size-caption); }
       .c { font-size: var(--lyra-text-size-title-md); }`
    );
    expect(allowed).toEqual([]);
  });

  test("flags relative em font sizes but leaves KaTeX metrics compensation alone", () => {
    const violations = scanCssText(
      "apps/desktop/src/renderer/styles/surfaces.scss",
      `.demo { font-size: 0.85em; }\n.katex { font-size: 1.08em; }`
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("relative font-size 0.85em");
  });

  test("flags raw disabled opacity and one-off decorative values stay local", () => {
    const css = `
      .demo:disabled { opacity: 0.45; }
      .glow { opacity: 0.3; }
      .demo:disabled { opacity: var(--lyra-opacity-disabled); }
    `;
    const violations = scanCssText("apps/desktop/src/renderer/styles/surfaces.scss", css);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("disabled opacity 0.45");
  });

  test("flags literal ease keywords and raw bezier curves", () => {
    const css = `
      .a { transition: opacity 120ms ease; }
      .b { transition: opacity 120ms var(--lyra-ease-fast); }
      .c { animation: pulse 1.2s ease-in-out infinite; }
      .d { transition: transform 190ms cubic-bezier(0.2, 0.7, 0.2, 1); }
    `;
    const violations = scanCssText("apps/desktop/src/renderer/styles/surfaces.scss", css);
    expect(violations).toHaveLength(3);
    expect(violations[0]).toContain("literal ease keyword");
    expect(violations[2]).toContain("raw cubic-bezier");
  });

  test("flags outline-thin and accent-colored focus rings", () => {
    const css = `
      .a:focus-visible { outline: thin solid var(--lyra-text-accent); }
      .b:focus-visible { outline: var(--lyra-stroke-strong) solid var(--lyra-app-focus); }
    `;
    const violations = scanCssText("apps/desktop/src/renderer/styles/surfaces.scss", css);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("outline-thin");
  });

  test("flags workhorse decorative opacity literals", () => {
    const css = `
      .icon { opacity: 0.72; }
      .pulse { opacity: 0.82; }
      .glow { opacity: 0.3; }
      .ok-icon { opacity: var(--lyra-opacity-icon-dim); }
    `;
    const violations = scanCssText("apps/desktop/src/renderer/styles/surfaces.scss", css);
    expect(violations).toHaveLength(2);
    expect(violations[0]).toContain("opacity 0.72");
    expect(violations[1]).toContain("opacity 0.82");
  });

  test("keeps AI panels above the composer opaque under native material", () => {
    // Opaque comes from the theme itself: the surface tokens cards and buttons
    // paint with are never made translucent, so no stylesheet needs a patch.
    for (const tone of ["light", "dark"] as const) {
      const materialVars = resolveMaterialThemeVars(resolveThemeVars(`lyra-${tone}`, false), true, tone);
      expect(materialVars["--lyra-app-surface-strong-bg"]).toBe("var(--lyra-material-solid-surface-strong-bg)");
      expect(materialVars["--lyra-app-popover-bg"]).toBe("var(--lyra-material-solid-popover-bg)");
    }
    expect(materialStyles).not.toMatch(/lyra-agents-composer-shell-bg/);
    expect(agentsStyles).toMatch(/--lyra-agents-composer-shell-bg:\s*var\(--lyra-app-surface-strong-bg\)/);
    expect(agentsStyles).not.toMatch(/--lyra-material-solid-/);
  });

  test("keeps deleted workbench CSS entrypoints physically removed", () => {
    expect(validateDeletedStyleEntrypoints()).toEqual([]);
  });

  test("keeps all workbench business TSX on App components and tokenized CSS", () => {
    const source = `export const AgentGitSurface = () => <button type="button">Refresh</button>;`;
    expect(scanUiImportBoundaries(
      "apps/desktop/src/modules/workbench/agent-git/view.tsx",
      source
    )[0]).toContain("Lyra App components");
    expect(scanUiImportBoundaries(
      "apps/desktop/src/modules/workbench/context-menu/view.tsx",
      source
    )[0]).toContain("Workbench business TSX");
    expect(scanUiImportBoundaries(
      "apps/desktop/src/modules/workbench/browser-tabs/page-surface.tsx",
      `export const SearchScope = () => <select aria-label="Scope" />;`
    )[0]).toContain("bare <select>");

    const css = `.lyra-agent-git-empty { max-width: 380px; }`;
    expect(scanCssText(
      "apps/desktop/src/renderer/styles/agents.scss",
      css
    )[0]).toContain("raw length literal 380px");
  });

  test("allows intrinsic controls only inside renderer UI implementation layers and tests", () => {
    expect(scanUiImportBoundaries(
      "apps/desktop/src/renderer/ui/components/app-demo.tsx",
      `export const AppDemo = () => <button type="button">Demo</button>;`
    )).toEqual([]);
    expect(scanUiImportBoundaries(
      "apps/desktop/src/renderer/ui/primitives/input.tsx",
      `export const Input = () => <input aria-label="Demo" />;`
    )).toEqual([]);
    expect(scanUiImportBoundaries(
      "apps/desktop/src/modules/workbench/example/tests/view.test.tsx",
      `test("demo", () => <button type="button">Demo</button>);`
    )).toEqual([]);
  });

  test("keeps shell titlebar surfaces on App components", () => {
    const buttonSource = `export const TitlebarAction = () => <button type="button">Open</button>;`;
    const inputSource = `export const TitlebarInput = () => <input aria-label="Address" />;`;
    expect(scanUiImportBoundaries(
      "apps/desktop/src/modules/workbench/shell/titlebar-ai-launch-pill.tsx",
      buttonSource
    )[0]).toContain("Lyra App components");
    expect(scanUiImportBoundaries(
      "apps/desktop/src/modules/workbench/shell/titlebar-element-picker-button.tsx",
      buttonSource
    )[0]).toContain("Lyra App components");
    expect(scanUiImportBoundaries(
      "apps/desktop/src/modules/workbench/intent-bar/index.tsx",
      buttonSource
    )[0]).toContain("Lyra App components");
    expect(scanUiImportBoundaries(
      "apps/desktop/src/modules/workbench/shell/titlebar-navigation.tsx",
      inputSource
    )[0]).toContain("Lyra App components");
  });

  test("keeps settings AI surfaces on App components", () => {
    const buttonSource = `export const SettingsAiAction = () => <button type="button">Save</button>;`;
    const inputSource = `export const SettingsAiInput = () => <input aria-label="API key" />;`;
    const textareaSource = `export const SettingsAiText = () => <textarea aria-label="Models" />;`;

    expect(scanUiImportBoundaries(
      "apps/desktop/src/modules/workbench/settings-ai/view.tsx",
      buttonSource
    )[0]).toContain("Lyra App components");
    expect(scanUiImportBoundaries(
      "apps/desktop/src/modules/workbench/settings-ai/field-renderer.tsx",
      inputSource
    )[0]).toContain("Lyra App components");
    expect(scanUiImportBoundaries(
      "apps/desktop/src/modules/workbench/settings-ai/model-picker.tsx",
      textareaSource
    )[0]).toContain("Lyra App components");
  });

  test("keeps composer send ready state icon-only", () => {
    const css = `
      .lyra-ai-agent-send-ready {
        border-color: color-mix(in srgb, var(--lyra-text-accent) 68%, transparent);
        background: color-mix(in srgb, var(--lyra-text-accent) 82%, var(--lyra-app-panel-bg) 18%);
        box-shadow: 0 var(--lyra-unit-4) var(--lyra-unit-11) color-mix(in srgb, var(--lyra-app-focus) 34%, transparent);
      }
    `;
    const violations = validateSelectorRules(css);
    expect(violations.some((violation) => violation.includes(".lyra-ai-agent-send-ready"))).toBe(true);
  });

  test("keeps tab hover from changing the tab chrome", () => {
    const css = `
      .lyra-browser-tab-item:hover {
        box-shadow: 0 0 1px currentColor;
      }

      .lyra-browser-tab-item:hover .lyra-chrome-tab-background {
        opacity: 1;
      }

      .lyra-browser-tab-item:hover .lyra-chrome-tab-dividers::before {
        opacity: 0;
      }
    `;
    const violations = validateGlobalPatterns(css);
    expect(violations.some((violation) => violation.includes("tab shape"))).toBe(true);
    expect(violations.some((violation) => violation.includes("tab dividers"))).toBe(true);
    expect(violations.some((violation) => violation.includes("tab shadow"))).toBe(true);
  });

  test("allows controlled AI thread identity icons but blocks direct project logo helpers", () => {
    const allowedSource = `
      import { IdentityIconView } from "../identity";
      export const Tab = () => <IdentityIconView iconUrl={icon.url} fallback={fallback} />;
    `;
    expect(scanWorkbenchDesignContracts(
      "apps/desktop/src/modules/workbench/ai-panel/thread-tabs.tsx",
      allowedSource
    )).toEqual([]);

    const source = `
      import { projectLogoUrlForRoot } from "../project-identity";
      export const Tab = () => <ProjectIdentityIcon projectLogoUrl={projectLogoUrlForRoot(logos, root)} />;
    `;
    expect(scanWorkbenchDesignContracts(
      "apps/desktop/src/modules/workbench/ai-panel/thread-tabs.tsx",
      source
    )[0]).toContain("controlled identity icon");
  });

  test("keeps AI Panel free of old demo paths and local style imports", () => {
    const oldDemoPath = "./agent-chat-" + "demo/AgentChatApp";
    const localTokenPath = "./lyra-agents/styles/" + "tokens.css";
    const source = `
      import { LyraAgentsApp } from "${oldDemoPath}";
      import "${localTokenPath}";
    `;
    expect(scanWorkbenchDesignContracts(
      "apps/desktop/src/modules/workbench/ai-panel/view.tsx",
      source
    )[0]).toContain("old demo paths");
  });

  test("keeps Lyra Agents styles in the global workbench stylesheet", () => {
    const css = `.demo { color: var(--lyra-text-primary); }`;
    const localCssPath = "apps/desktop/src/modules/workbench/ai-panel/lyra-agents/" + "App.css";
    expect(scanCssText(
      localCssPath,
      css
    )[0]).toContain("renderer/styles/agents.scss");
  });

  test("keeps browser search engine accents out of visible result chips", () => {
    const source = `
      export const Row = ({ bucket }) => <span style={{ background: bucket.engine.accentColor }} />;
    `;
    expect(scanWorkbenchDesignContracts(
      "apps/desktop/src/modules/workbench/browser-search/result-engine-overview.tsx",
      source
    )[0]).toContain("per-engine accent colors");
  });

  test("keeps browser search source markers from becoming decorative dots", () => {
    const source = `
      export const Row = () => <span className="lyra-engine-dot" />;
    `;
    expect(scanWorkbenchDesignContracts(
      "apps/desktop/src/modules/workbench/browser-search/result-engine-overview.tsx",
      source
    )[0]).toContain("decorative dot");
  });

  test("keeps element picker appearance away from accent tokens", () => {
    const source = `
      const accent = readVar(styles, "--lyra-app-primary-button", "#7d82e8");
    `;
    expect(scanWorkbenchDesignContracts(
      "apps/desktop/src/modules/workbench/shell/element-picker-appearance.ts",
      source
    )[0]).toContain("neutral workbench tones");
  });

  test("keeps removed visual tokens out of product consumers", () => {
    const css = `.demo { background: var(--lyra-bg-app); border-color: var(--lyra-line-default); }`;
    const violations = scanLegacyVisualTokenConsumers(
      "apps/desktop/src/renderer/styles/surfaces.scss",
      css
    );
    expect(violations).toHaveLength(2);
    expect(violations[0]).toContain("removed visual system");
  });

  test("flags removed visual tokens even in token source files", () => {
    const css = `:root { --lyra-bg-app: var(--lyra-app-bg); }`;
    expect(scanLegacyVisualTokenConsumers(
      "apps/desktop/src/renderer/styles/tokens.css",
      css
    )[0]).toContain("removed visual system");
  });

  test("flags raw inline style literals in TSX", () => {
    const source = `
      export const Demo = () => <div style={{ fontSize: 12, borderRadius: "8px" }} />;
    `;
    const violations = scanInlineStyleLiterals(
      "apps/desktop/src/modules/workbench/demo.tsx",
      source
    );
    expect(violations).toHaveLength(2);
    expect(violations[0]).toContain("fontSize");
    expect(violations[1]).toContain("borderRadius");
  });

  test("keeps presentational surface views free of runtime hooks", () => {
    const source = `
      import { useState } from "react";
      import { useDemoRuntime } from "./use-demo-runtime";

      export const DemoSurfaceView = () => {
        const [open] = useState(false);
        const runtime = useDemoRuntime();
        return <div>{String(open)}{runtime.label}</div>;
      };
    `;
    const violations = scanWorkbenchUiComposition(
      "apps/desktop/src/modules/workbench/demo/surface-view.tsx",
      source
    );
    expect(violations).toHaveLength(2);
    expect(violations[0]).toContain("must not own React state/effect hooks");
    expect(violations[1]).toContain("must not import runtime hooks");
  });

  test("allows presentational views to consume typed runtime contracts", () => {
    const source = `
      import type { DemoRuntime } from "./use-demo-runtime";
      import { EMPTY_DEMO_STATE } from "./surface-model";

      export const DemoSurfaceView = ({ runtime }: { runtime: DemoRuntime }) => (
        <div>{runtime.label || EMPTY_DEMO_STATE.label}</div>
      );
    `;
    expect(scanWorkbenchUiComposition(
      "apps/desktop/src/modules/workbench/demo/surface-view.tsx",
      source
    )).toEqual([]);
  });

  test("keeps model files independent from view components", () => {
    const source = `
      import { DemoView } from "./surface-view";

      export const createDemoModel = () => DemoView;
    `;
    const violations = scanWorkbenchUiComposition(
      "apps/desktop/src/modules/workbench/demo/surface-model.ts",
      source
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("must not import view components");
  });

  test("caps the workbench shell entrypoint size", () => {
    const source = Array.from({ length: 801 }, (_, index) => `export const line${index} = ${index};`).join("\n");
    const violations = scanWorkbenchShellEntrypointSize(
      "apps/desktop/src/modules/workbench/shell/index.tsx",
      source
    );
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("keep WorkbenchShell as a composition layer");
  });

  test("keeps shared renderer/ui modules independent from workbench business modules", () => {
    const aliasViolation = scanUiImportBoundaries(
      "apps/desktop/src/renderer/ui/components/app-status-host.tsx",
      `import { t } from "@workbench/i18n";\nexport const demo = () => t("appStatus.operationFailed");`
    );
    expect(aliasViolation).toHaveLength(1);
    expect(aliasViolation[0]).toContain("must not import from workbench business modules");

    const relativeViolation = scanUiImportBoundaries(
      "apps/desktop/src/renderer/ui/components/app-demo.tsx",
      `import { demo } from "../../../modules/workbench/demo";\nexport const value = demo;`
    );
    expect(relativeViolation).toHaveLength(1);
    expect(relativeViolation[0]).toContain("must not import from workbench business modules");

    const dynamicViolation = scanUiImportBoundaries(
      "apps/desktop/src/renderer/ui/components/app-lazy.tsx",
      `export const load = () => import("@workbench/i18n");`
    );
    expect(dynamicViolation).toHaveLength(1);
    expect(dynamicViolation[0]).toContain("must not import from workbench business modules");
  });

  test("keeps workbench service modules free of JSX and UI imports", () => {
    const iconViolation = scanWorkbenchUiComposition(
      "apps/desktop/src/modules/workbench/demo/service.tsx",
      `import { Store } from "@lyra/icons";\nexport const renderIcon = () => <Store size={15} />;`
    );
    expect(iconViolation).toHaveLength(2);
    expect(iconViolation[0]).toContain("must stay UI-free");
    expect(iconViolation[1]).toContain("must not render JSX");

    const uiImportViolation = scanWorkbenchUiComposition(
      "apps/desktop/src/modules/workbench/demo/service.ts",
      `import { AppButton } from "@renderer/ui/components";\nexport const button = AppButton;`
    );
    expect(uiImportViolation).toHaveLength(1);
    expect(uiImportViolation[0]).toContain("must stay UI-free");

    const registryViolation = scanWorkbenchUiComposition(
      "apps/desktop/src/modules/workbench/workspace-apps/service.ts",
      `import { renderFileEditorAppIcon } from "../file-editor/icon-registry";\nexport const render = renderFileEditorAppIcon;`
    );
    expect(registryViolation).toHaveLength(1);
    expect(registryViolation[0]).toContain("must stay UI-free");
  });

  test("blocks non-shell UI components and transitive dependencies from shell/service, getDesktopApi, and executeWorkspaceAppCommand", () => {
    const violations = scanUiServiceLocatorBoundaries(new Map([
      [
        "apps/desktop/src/modules/workbench/file-editor/surface-view.tsx",
        `const Pane = () => import("../file-preview/preview-pane");\nexport const View = () => <div data-loader={String(Pane)} />;`
      ],
      [
        "apps/desktop/src/modules/workbench/file-preview/preview-pane.tsx",
        `import { useHtmlPreview } from "./use-html-preview";\nexport const PreviewPane = () => <div>{useHtmlPreview()}</div>;`
      ],
      [
        "apps/desktop/src/modules/workbench/file-preview/use-html-preview.ts",
        `import { detect } from "./detect-html-preview";\nexport const useHtmlPreview = () => detect();`
      ],
      [
        "apps/desktop/src/modules/workbench/file-preview/detect-html-preview.ts",
        `import { getDesktopApi } from "../shell/service";\nexport const detect = () => getDesktopApi();`
      ],
      [
        "apps/desktop/src/modules/workbench/software-store/view.tsx",
        `import { useStore } from "./use-store";\nexport const StoreView = () => <div>{useStore()}</div>;`
      ],
      [
        "apps/desktop/src/modules/workbench/software-store/use-store.ts",
        `import { executeWorkspaceAppCommand as runCmd } from "../workspace-apps";\nexport const useStore = () => runCmd("demo", {});`
      ],
      [
        "apps/desktop/src/modules/workbench/workspace-apps/index.ts",
        `export { renderWorkspaceAppIcon } from "./icon-registry";\nexport { executeWorkspaceAppCommand } from "./registry";`
      ],
      [
        "apps/desktop/src/modules/workbench/workspace-apps/icon-registry.tsx",
        `export const renderWorkspaceAppIcon = () => <span />;`
      ],
      [
        "apps/desktop/src/modules/workbench/workspace-apps/registry.ts",
        `export const executeWorkspaceAppCommand = async (_id: string, _input: unknown) => null;`
      ],
      [
        "apps/desktop/src/modules/workbench/browser-tabs/tab-strip-view.tsx",
        `import { renderWorkspaceAppIcon } from "../workspace-apps";\nexport const TabStrip = () => <div>{renderWorkspaceAppIcon()}</div>;`
      ],
      [
        "apps/desktop/src/modules/workbench/shell/workbench-chrome-ui.tsx",
        `import { executeWorkspaceAppCommand } from "../workspace-apps";\nexport const Slot = () => <div onClick={() => void executeWorkspaceAppCommand("bad", {})} />;`
      ],
      [
        "apps/desktop/src/modules/workbench/shell/index.tsx",
        `import { LOGO_URL } from "./service";\nimport { executeWorkspaceAppCommand } from "../workspace-apps";\nexport const Shell = () => <div data-logo={LOGO_URL} onClick={() => void executeWorkspaceAppCommand("ok", {})} />;`
      ],
      [
        "apps/desktop/src/modules/workbench/shell/workbench-shell-stage.tsx",
        `import { executeWorkspaceAppCommand } from "../workspace-apps";\nexport const Stage = () => <div onClick={() => void executeWorkspaceAppCommand("ok", {})} />;`
      ],
      [
        "apps/desktop/src/renderer/main.tsx",
        `export const loadShell = () => import("@workbench/shell");`
      ]
    ]));

    expect(violations.some((v) =>
      v.startsWith("apps/desktop/src/modules/workbench/file-editor/surface-view.tsx:")
      && v.includes("shell/service")
    )).toBe(true);
    expect(violations.some((v) =>
      v.startsWith("apps/desktop/src/modules/workbench/file-editor/surface-view.tsx:")
      && v.includes("getDesktopApi")
    )).toBe(true);
    expect(violations.some((v) =>
      v.startsWith("apps/desktop/src/modules/workbench/file-preview/preview-pane.tsx:")
      && v.includes("shell/service")
    )).toBe(true);
    expect(violations.some((v) =>
      v.startsWith("apps/desktop/src/modules/workbench/software-store/view.tsx:")
      && v.includes("executeWorkspaceAppCommand")
    )).toBe(true);
    expect(violations.some((v) =>
      v.startsWith("apps/desktop/src/modules/workbench/shell/workbench-chrome-ui.tsx:")
      && v.includes("executeWorkspaceAppCommand")
    )).toBe(true);
    expect(violations.some((v) => v.includes("tab-strip-view.tsx"))).toBe(false);
    expect(violations.some((v) => v.includes("shell/index.tsx"))).toBe(false);
    expect(violations.some((v) => v.includes("shell/workbench-shell-stage.tsx"))).toBe(false);
    expect(violations.some((v) => v.includes("renderer/main.tsx"))).toBe(false);
  });
});
