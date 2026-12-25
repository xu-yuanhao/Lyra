import fs from "node:fs";
import { pathToFileURL } from "node:url";

import {
  DESKTOP_SRC_DIR,
  MODULES_WORKBENCH_DIR,
  RENDERER_STYLES_DIR,
  collectFiles,
  escapeRegex
} from "./ui-guard/paths";
import {
  collectResolvableLyraProperties,
  scanCssText,
  scanLegacyVisualTokenConsumers,
  scanPageVisualTokenSources,
  scanUndeclaredTokenReferences,
  validateDeletedStyleEntrypoints,
  validateGlobalPatterns,
  validateIconOnlyHoverRules,
  validateSelectorRules,
  validateTransparentMenuSelections
} from "./ui-guard/css-guard";
import {
  scanInlineStyleLiterals,
  scanUiImportBoundaries,
  scanWorkbenchDesignContracts,
  scanWorkbenchShellEntrypointSize,
  scanWorkbenchUiComposition,
  scanWorkspaceAppRestorationContracts
} from "./ui-guard/ts-guard";
import { scanUiServiceLocatorBoundaries } from "./ui-guard/service-locator-guard";

export {
  collectFiles,
  collectResolvableLyraProperties,
  escapeRegex,
  scanCssText,
  scanInlineStyleLiterals,
  scanLegacyVisualTokenConsumers,
  scanPageVisualTokenSources,
  scanUiImportBoundaries,
  scanUiServiceLocatorBoundaries,
  scanUndeclaredTokenReferences,
  scanWorkbenchDesignContracts,
  scanWorkbenchShellEntrypointSize,
  scanWorkbenchUiComposition,
  scanWorkspaceAppRestorationContracts,
  validateDeletedStyleEntrypoints,
  validateGlobalPatterns,
  validateIconOnlyHoverRules,
  validateSelectorRules,
  validateTransparentMenuSelections
};

const collectCssPaths = (): string[] => {
  const cssPaths = [
    ...collectFiles(RENDERER_STYLES_DIR, (filePath) => filePath.endsWith(".css") || filePath.endsWith(".scss")),
    ...collectFiles(MODULES_WORKBENCH_DIR, (filePath) => filePath.endsWith(".css"))
  ];

  if (cssPaths.length === 0) {
    throw new Error("No renderer or workbench style files found.");
  }

  return cssPaths;
};

const collectWorkbenchTsPaths = (): string[] =>
  collectFiles(MODULES_WORKBENCH_DIR, (filePath) => filePath.endsWith(".ts") || filePath.endsWith(".tsx"));

const collectDesktopTsPaths = (): string[] =>
  collectFiles(DESKTOP_SRC_DIR, (filePath) => filePath.endsWith(".ts") || filePath.endsWith(".tsx"));

const collectRendererStylePaths = (): string[] =>
  collectFiles(RENDERER_STYLES_DIR, (filePath) => filePath.endsWith(".css") || filePath.endsWith(".scss"));

export const runUiStyleGuard = (): string[] => {
  const violations: string[] = [];

  violations.push(...validateDeletedStyleEntrypoints());
  violations.push(...scanWorkspaceAppRestorationContracts());

  const cssPaths = collectCssPaths();
  const cssByPath = new Map(cssPaths.map((cssPath) => [cssPath, fs.readFileSync(cssPath, "utf8")]));
  const combinedCss = [...cssByPath.values()].join("\n\n");
  violations.push(...validateSelectorRules(combinedCss));
  violations.push(...validateGlobalPatterns(combinedCss));
  violations.push(...validateIconOnlyHoverRules(combinedCss));
  violations.push(...validateTransparentMenuSelections(combinedCss));

  const desktopTsPaths = collectDesktopTsPaths();
  const desktopTextByPath = new Map(
    desktopTsPaths.map((filePath) => [filePath, fs.readFileSync(filePath, "utf8")])
  );

  const resolvableTokens = collectResolvableLyraProperties(
    [...cssByPath.values()],
    desktopTsPaths
      .filter((filePath) => filePath.endsWith(".tsx"))
      .map((filePath) => desktopTextByPath.get(filePath) ?? "")
  );

  for (const [cssPath, cssText] of cssByPath) {
    violations.push(...scanCssText(cssPath, cssText));
    violations.push(...scanPageVisualTokenSources(cssPath, cssText));
    violations.push(...scanUndeclaredTokenReferences(cssPath, cssText, resolvableTokens));
  }

  for (const filePath of collectWorkbenchTsPaths()) {
    const text = desktopTextByPath.get(filePath) ?? fs.readFileSync(filePath, "utf8");
    violations.push(...scanInlineStyleLiterals(filePath, text));
    violations.push(...scanWorkbenchUiComposition(filePath, text));
    violations.push(...scanWorkbenchDesignContracts(filePath, text));
    violations.push(...scanWorkbenchShellEntrypointSize(filePath, text));
  }

  for (const [filePath, text] of desktopTextByPath) {
    violations.push(...scanUiImportBoundaries(filePath, text));
  }

  violations.push(...scanUiServiceLocatorBoundaries(desktopTextByPath));

  const legacyConsumerPaths = new Set([
    ...collectRendererStylePaths(),
    ...desktopTsPaths
  ]);
  for (const filePath of legacyConsumerPaths) {
    const text = desktopTextByPath.get(filePath) ?? cssByPath.get(filePath) ?? fs.readFileSync(filePath, "utf8");
    violations.push(...scanLegacyVisualTokenConsumers(filePath, text));
  }

  return violations;
};

export const main = (): void => {
  try {
    const violations = runUiStyleGuard();
    if (violations.length > 0) {
      console.error("\n[Lyra UI Guard] Violations found:\n");
      for (const violation of violations) {
        console.error(`- ${violation}`);
      }
      process.exit(1);
    }
    console.log("[Lyra UI Guard] OK");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[Lyra UI Guard] ${message}`);
    process.exit(1);
  }
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main();
}
