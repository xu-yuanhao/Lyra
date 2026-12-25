import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const GUARD_DIR = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(GUARD_DIR, "../..");
export const DESKTOP_SRC_DIR = path.join(ROOT, "apps/desktop/src");
export const RENDERER_UI_DIR = path.join(DESKTOP_SRC_DIR, "renderer/ui");
export const RENDERER_UI_COMPONENTS_DIR = path.join(RENDERER_UI_DIR, "components");
export const RENDERER_UI_PRIMITIVES_DIR = path.join(RENDERER_UI_DIR, "primitives");
export const RENDERER_STYLES_DIR = path.join(DESKTOP_SRC_DIR, "renderer/styles");
export const DELETED_RENDERER_WORKBENCH_STYLES_DIR = path.join(RENDERER_STYLES_DIR, "workbench");
export const RENDERER_STYLES_ENTRYPOINT = path.join(RENDERER_STYLES_DIR, "index.scss");
export const MODULES_WORKBENCH_DIR = path.join(ROOT, "apps/desktop/src/modules/workbench");
export const WORKSPACE_APP_SURFACE_MODELS_PATH = path.join(
  MODULES_WORKBENCH_DIR,
  "shell/workspace-app-surface-models.ts"
);
export const WORKSPACE_APP_SURFACE_MODELS_RELATIVE = "apps/desktop/src/modules/workbench/shell/workspace-app-surface-models.ts";
export const WORKBENCH_APP_RESTORATION_PATH = path.join(
  MODULES_WORKBENCH_DIR,
  "shell/use-workbench-app-restoration.ts"
);
export const WORKBENCH_APP_RESTORATION_RELATIVE = "apps/desktop/src/modules/workbench/shell/use-workbench-app-restoration.ts";
export const WORKBENCH_SHELL_ENTRYPOINT = path.join(MODULES_WORKBENCH_DIR, "shell/index.tsx");
export const WORKBENCH_SHELL_ENTRYPOINT_RELATIVE = "apps/desktop/src/modules/workbench/shell/index.tsx";
export const DELETED_LEGACY_CSS_PATH = path.join(RENDERER_STYLES_DIR, "workbench.css");

export const escapeRegex = (input: string): string =>
  input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const normalizePath = (filePath: string): string => filePath.split(path.sep).join("/");

export const relativeToRoot = (filePath: string): string => normalizePath(path.relative(ROOT, filePath));

export const reportPath = (filePath: string): string =>
  path.isAbsolute(filePath) ? relativeToRoot(filePath) : normalizePath(filePath);

export const isWorkbenchTestPath = (filePath: string): boolean => /\/tests\//.test(normalizePath(filePath));

export const isWithinDir = (filePath: string, dir: string): boolean => {
  const absoluteFilePath = path.isAbsolute(filePath) ? filePath : path.join(ROOT, filePath);
  const relative = path.relative(dir, absoluteFilePath);
  return relative.length === 0 || (relative.startsWith("..") === false && path.isAbsolute(relative) === false);
};

export const moduleSpecifierText = (
  node: ts.ImportDeclaration | ts.ExportDeclaration
): string | null => {
  const moduleSpecifier = node.moduleSpecifier;
  if (moduleSpecifier === undefined || !ts.isStringLiteralLike(moduleSpecifier)) {
    return null;
  }
  return moduleSpecifier.text;
};

export const collectFiles = (rootDir: string, predicate: (filePath: string) => boolean): string[] => {
  if (!fs.existsSync(rootDir)) {
    return [];
  }

  const results: string[] = [];
  const walk = (current: string): void => {
    const stats = fs.statSync(current);
    if (stats.isDirectory()) {
      for (const name of fs.readdirSync(current)) {
        walk(path.join(current, name));
      }
      return;
    }
    if (predicate(current)) {
      results.push(current);
    }
  };

  walk(rootDir);
  return results.sort();
};
