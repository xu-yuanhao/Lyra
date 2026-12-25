import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

import {
  MODULES_WORKBENCH_DIR,
  RENDERER_UI_COMPONENTS_DIR,
  RENDERER_UI_DIR,
  RENDERER_UI_PRIMITIVES_DIR,
  ROOT,
  WORKBENCH_APP_RESTORATION_PATH,
  WORKBENCH_APP_RESTORATION_RELATIVE,
  WORKBENCH_SHELL_ENTRYPOINT,
  WORKBENCH_SHELL_ENTRYPOINT_RELATIVE,
  WORKSPACE_APP_SURFACE_MODELS_PATH,
  WORKSPACE_APP_SURFACE_MODELS_RELATIVE,
  escapeRegex,
  isWithinDir,
  isWorkbenchTestPath,
  moduleSpecifierText,
  normalizePath,
  reportPath
} from "./paths";

const WORKBENCH_SHELL_ENTRYPOINT_MAX_LINES = 800;

const VISUAL_STYLE_KEYS = new Set([
  "fontSize",
  "lineHeight",
  "width",
  "height",
  "minWidth",
  "minHeight",
  "maxWidth",
  "maxHeight",
  "top",
  "right",
  "bottom",
  "left",
  "padding",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "margin",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "gap",
  "columnGap",
  "rowGap",
  "borderRadius"
]);

const TS_INLINE_PX_ALLOWLIST = [
  /apps\/desktop\/src\/modules\/workbench\/shell\/use-panel-layout\.ts$/,
  /apps\/desktop\/src\/modules\/workbench\/global-dialog\/view\.tsx$/,
  /apps\/desktop\/src\/modules\/workbench\/browser-tabs\/tab-strip\.tsx$/
];

const REACT_STATEFUL_VIEW_IMPORTS = new Set([
  "useCallback",
  "useEffect",
  "useLayoutEffect",
  "useMemo",
  "useReducer",
  "useRef",
  "useState"
]);

const STATEFUL_VIEW_HOOK_PATTERN = /\bReact\.use(?:Callback|Effect|LayoutEffect|Memo|Reducer|Ref|State)\b/;
const DISALLOWED_TITLEBAR_CONTEXT_TITLE_CLASS = "lyra-titlebar-context-title";
const DISALLOWED_LOCAL_TITLEBAR_CLASSES = [
  "lyra-file-manager-toolbar",
  "lyra-file-editor-toolbar",
  "lyra-results-topbar",
  "lyra-deep-search-topbar",
  "lyra-deep-search-toolbar",
  "lyra-image-viewer-toolbar",
  "lyra-notification-center-header",
] as const;

const DISALLOWED_WORKBENCH_INTRINSIC_CONTROLS = new Set([
  "button",
  "input",
  "select",
  "textarea"
]);

const APPROVED_DESKTOP_ICON_MODULES = new Set([
  "@lyra/icons",
  "@lyra/icons/file-type",
  "@lyra/icons/brands"
]);

const ICON_PACKAGE_MODULE_PATTERN =
  /^(?:@lyra\/icons(?:\/(?:file-type|brands))?$|lucide-react|@lobehub\/icons(?:\/|$)|@fortawesome(?:\/|$)|@hugeicons(?:\/|$)|hugeicons-react$|react-icons(?:\/|$)|@heroicons(?:\/|$)|@phosphor-icons(?:\/|$)|phosphor-react$|reicon(?:-react|-brands)?$|@tabler\/icons(?:-|\/|$)|@remixicon\/react$|@iconify\/react(?:\/|$)|@iconify-json(?:\/|$)|@radix-ui\/react-icons$|@mui\/icons-material(?:\/|$)|feather-icons(?:\/|$)|material-icons(?:\/|$))/;

const isTsInlinePxAllowlisted = (filePath: string): boolean =>
  TS_INLINE_PX_ALLOWLIST.some((pattern) => pattern.test(filePath));

const isWorkbenchBusinessTsxPath = (filePath: string): boolean => {
  const normalizedPath = normalizePath(filePath);
  return normalizedPath.endsWith(".tsx")
    && /apps\/desktop\/src\/modules\/workbench\//.test(normalizedPath)
    && !/\/tests\/|\.test\./.test(normalizedPath);
};

const basenameOf = (filePath: string): string => path.basename(filePath);

const isPresentationalViewPath = (filePath: string): boolean => {
  const basename = basenameOf(filePath);
  return basename === "surface-view.tsx"
    || basename.endsWith("-surface-view.tsx")
    || basename === "agent-composer-view.tsx"
    || basename === "settings-surface-view.tsx"
    || basename === "tab-strip-view.tsx"
    || basename === "thread-view.tsx"
    || /^view-panels(?:-[^/]+)?\.tsx$/.test(basename);
};

const isPureUiModelPath = (filePath: string): boolean => {
  const basename = basenameOf(filePath);
  if (basename.startsWith("use-") || basename.endsWith("-view-model.ts")) {
    return false;
  }
  return basename === "model.ts"
    || basename === "render-model.ts"
    || basename === "runtime-model.ts"
    || basename === "split-model.ts"
    || basename === "surface-model.ts"
    || basename.endsWith("-model.ts")
    || basename.endsWith("-render-model.ts")
    || basename.endsWith("-runtime-model.ts")
    || basename.endsWith("-surface-model.ts")
    || basename.endsWith("-task.ts");
};

const isRuntimeHookPath = (filePath: string): boolean => {
  const basename = basenameOf(filePath);
  return basename.startsWith("use-")
    && (basename.endsWith("-runtime.ts") || basename.endsWith("-model.ts"));
};

const isWorkbenchServicePath = (filePath: string): boolean => {
  const basename = basenameOf(filePath);
  return basename === "service.ts" || basename === "service.tsx";
};

const moduleBasename = (moduleSpecifier: string): string => {
  const normalized = normalizePath(moduleSpecifier);
  const withoutQuery = normalized.split("?")[0] ?? normalized;
  return withoutQuery.split("/").at(-1) ?? withoutQuery;
};

const isLocalModuleSpecifier = (moduleSpecifier: string): boolean =>
  moduleSpecifier.startsWith(".") || moduleSpecifier.startsWith("/");

const isViewModuleSpecifier = (moduleSpecifier: string): boolean => {
  const basename = moduleBasename(moduleSpecifier).replace(/\.(?:tsx?|jsx?)$/, "");
  return basename === "view"
    || basename === "surface-view"
    || basename === "thread-view"
    || basename === "settings-surface-view"
    || basename === "tab-strip-view"
    || basename === "agent-composer-view"
    || basename.startsWith("view-panels-")
    || basename === "view-panels"
    || basename.endsWith("-view");
};

const isIconRegistryModuleSpecifier = (moduleSpecifier: string): boolean =>
  moduleBasename(moduleSpecifier).replace(/\.(?:tsx?|jsx?)$/, "") === "icon-registry";

const isRuntimeModuleSpecifier = (moduleSpecifier: string): boolean => {
  const basename = moduleBasename(moduleSpecifier).replace(/\.(?:tsx?|jsx?)$/, "");
  return basename === "service"
    || basename.startsWith("use-")
    || basename === "runtime-model"
    || basename.endsWith("-runtime")
    || basename.endsWith("-task");
};

const hasExactClassToken = (text: string, className: string): boolean =>
  new RegExp(`(?<![A-Za-z0-9_-])${escapeRegex(className)}(?![A-Za-z0-9_-])`, "u").test(text);

const collectStyleViolations = (
  filePath: string,
  initializer: ts.Expression,
  propertyName: string,
  sourceFile: ts.SourceFile
): string[] => {
  const violations: string[] = [];
  if (!VISUAL_STYLE_KEYS.has(propertyName)) {
    return violations;
  }
  if (initializer.kind === ts.SyntaxKind.NumericLiteral) {
    const { line } = sourceFile.getLineAndCharacterOfPosition(initializer.getStart());
    violations.push(`${filePath}:${line + 1} uses raw numeric inline style for ${propertyName}`);
    return violations;
  }
  if (
    initializer.kind === ts.SyntaxKind.PrefixUnaryExpression &&
    (initializer as ts.PrefixUnaryExpression).operand.kind === ts.SyntaxKind.NumericLiteral
  ) {
    const { line } = sourceFile.getLineAndCharacterOfPosition(initializer.getStart());
    violations.push(`${filePath}:${line + 1} uses raw numeric inline style for ${propertyName}`);
    return violations;
  }
  if (
    ts.isStringLiteralLike(initializer) &&
    /-?\d+(?:\.\d+)?px\b/.test(initializer.text)
  ) {
    const { line } = sourceFile.getLineAndCharacterOfPosition(initializer.getStart());
    violations.push(`${filePath}:${line + 1} uses raw px inline style for ${propertyName}`);
    return violations;
  }
  if (ts.isObjectLiteralExpression(initializer) && propertyName === "padding") {
    for (const property of initializer.properties) {
      if (!ts.isPropertyAssignment(property)) {
        continue;
      }
      const nestedName = property.name.getText(sourceFile);
      violations.push(...collectStyleViolations(filePath, property.initializer, nestedName, sourceFile));
    }
  }
  return violations;
};

export const scanInlineStyleLiterals = (filePath: string, text: string): string[] => {
  if (isTsInlinePxAllowlisted(filePath)) {
    return [];
  }

  const sourceFile = ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest, true, filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const violations: string[] = [];

  const visit = (node: ts.Node): void => {
    if (
      ts.isJsxAttribute(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "style" &&
      node.initializer &&
      ts.isJsxExpression(node.initializer)
    ) {
      const expression = node.initializer.expression;
      if (expression && ts.isObjectLiteralExpression(expression)) {
        for (const property of expression.properties) {
          if (!ts.isPropertyAssignment(property)) {
            continue;
          }
          const propertyName = property.name.getText(sourceFile).replace(/^["']|["']$/g, "");
          violations.push(...collectStyleViolations(filePath, property.initializer, propertyName, sourceFile));
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return violations;
};

const hasValueImportBinding = (node: ts.ImportDeclaration): boolean => {
  const importClause = node.importClause;
  if (importClause === undefined) {
    return true;
  }
  if (importClause.isTypeOnly) {
    return false;
  }
  if (importClause.name !== undefined) {
    return true;
  }
  const namedBindings = importClause.namedBindings;
  if (namedBindings === undefined) {
    return false;
  }
  if (ts.isNamespaceImport(namedBindings)) {
    return true;
  }
  return namedBindings.elements.some((element) => element.isTypeOnly === false);
};

const valueImportNames = (node: ts.ImportDeclaration): string[] => {
  const importClause = node.importClause;
  if (importClause === undefined || importClause.isTypeOnly || importClause.namedBindings === undefined) {
    return [];
  }
  if (ts.isNamespaceImport(importClause.namedBindings)) {
    return [importClause.namedBindings.name.text];
  }
  return importClause.namedBindings.elements
    .filter((element) => element.isTypeOnly === false)
    .map((element) => element.name.text);
};

const hasValueExportBinding = (node: ts.ExportDeclaration): boolean => {
  if (node.isTypeOnly) {
    return false;
  }
  const exportClause = node.exportClause;
  if (exportClause === undefined || ts.isNamespaceExport(exportClause)) {
    return true;
  }
  return exportClause.elements.some((element) => element.isTypeOnly === false);
};

export const scanWorkbenchUiComposition = (filePath: string, text: string): string[] => {
  if (isWorkbenchTestPath(filePath) || (!filePath.endsWith(".ts") && !filePath.endsWith(".tsx"))) {
    return [];
  }

  const sourceFile = ts.createSourceFile(
    filePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const violations: string[] = [];
  const relativePath = reportPath(filePath);
  const isPresentationalView = isPresentationalViewPath(filePath);
  const isPureModel = isPureUiModelPath(filePath);
  const isRuntimeHook = isRuntimeHookPath(filePath);
  const isService = isWorkbenchServicePath(filePath);

  const pushViolation = (node: ts.Node, message: string): void => {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    violations.push(`${relativePath}:${line + 1} ${message}`);
  };

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement)) {
      const moduleSpecifier = moduleSpecifierText(statement);
      if (moduleSpecifier === null) {
        continue;
      }
      const hasValueBinding = hasValueImportBinding(statement);
      if (
        isPresentationalView
        && moduleSpecifier === "react"
        && valueImportNames(statement).some((name) => REACT_STATEFUL_VIEW_IMPORTS.has(name))
      ) {
        pushViolation(statement, "Presentational workbench views must not own React state/effect hooks. Move runtime behavior into a model or runtime hook.");
      }
      if (
        isPresentationalView
        && hasValueBinding
        && isLocalModuleSpecifier(moduleSpecifier)
        && isRuntimeModuleSpecifier(moduleSpecifier)
      ) {
        pushViolation(statement, "Presentational workbench views must not import runtime hooks, services, or task modules by value. Pass data/actions through props.");
      }
      if (isPureModel && hasValueBinding && moduleSpecifier === "react") {
        pushViolation(statement, "Workbench model/render/task files may import React types only, not React runtime values.");
      }
      if (
        (isPureModel || isRuntimeHook)
        && hasValueBinding
        && isLocalModuleSpecifier(moduleSpecifier)
        && isViewModuleSpecifier(moduleSpecifier)
      ) {
        pushViolation(statement, "Workbench model/runtime files must not import view components by value. Keep view dependencies one-way.");
      }
      if (
        isService
        && hasValueBinding
        && (
          moduleSpecifier === "@lyra/icons"
          || moduleSpecifier.startsWith("@lyra/icons/")
          || moduleSpecifier === "@renderer/ui"
          || moduleSpecifier.startsWith("@renderer/ui/")
          || (
            isLocalModuleSpecifier(moduleSpecifier)
            && (isIconRegistryModuleSpecifier(moduleSpecifier) || isViewModuleSpecifier(moduleSpecifier))
          )
        )
      ) {
        pushViolation(statement, "Workbench service modules must stay UI-free. Move JSX or icon rendering into icon-registry.tsx or view components.");
      }
    }

    if (ts.isExportDeclaration(statement)) {
      const moduleSpecifier = moduleSpecifierText(statement);
      if (moduleSpecifier === null) {
        continue;
      }
      const hasValueBinding = hasValueExportBinding(statement);
      if (
        (isPureModel || isRuntimeHook)
        && hasValueBinding
        && isLocalModuleSpecifier(moduleSpecifier)
        && isViewModuleSpecifier(moduleSpecifier)
      ) {
        pushViolation(statement, "Workbench model/runtime files must not re-export view components by value. Keep view dependencies one-way.");
      }
      if (
        isService
        && hasValueBinding
        && isLocalModuleSpecifier(moduleSpecifier)
        && (isIconRegistryModuleSpecifier(moduleSpecifier) || isViewModuleSpecifier(moduleSpecifier))
      ) {
        pushViolation(statement, "Workbench service modules must not re-export UI or icon-registry modules by value.");
      }
    }
  }

  if (isService) {
    let reportedServiceJsx = false;
    const visitService = (node: ts.Node): void => {
      if (reportedServiceJsx) {
        return;
      }
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) {
        reportedServiceJsx = true;
        pushViolation(node, "Workbench service modules must not render JSX. Move UI rendering into icon-registry.tsx or view components.");
        return;
      }
      ts.forEachChild(node, visitService);
    };
    visitService(sourceFile);
  }

  if (isPresentationalView && STATEFUL_VIEW_HOOK_PATTERN.test(text)) {
    violations.push(`${relativePath}:1 Presentational workbench views must not call React state/effect hooks. Move runtime behavior into a model or runtime hook.`);
  }
  if (isPresentationalView && /\bgetDesktopApi\b|\blyraDesktop\b/.test(text)) {
    violations.push(`${relativePath}:1 Presentational workbench views must not call the desktop bridge directly. Pass bridge-backed actions through props.`);
  }

  return violations;
};

export const scanWorkbenchDesignContracts = (filePath: string, text: string): string[] => {
  const normalizedPath = normalizePath(filePath);
  const relativePath = reportPath(filePath);
  const violations: string[] = [];

  if (/agent-chat-demo|lyra-agents\/(?:App|index)\.css|lyra-agents\/styles\/tokens\.css/.test(text)) {
    violations.push(`${relativePath}:1 AI Panel must use the Lyra Agents module and global agents.scss layer; old demo paths and local CSS/token imports are forbidden.`);
  }

  if (normalizedPath.endsWith(".tsx")) {
    if (hasExactClassToken(text, DISALLOWED_TITLEBAR_CONTEXT_TITLE_CLASS)) {
      violations.push(`${relativePath}:1 Global titlebar contributions must not render visible title blocks; the active tab already carries the surface title.`);
    }
    for (const className of DISALLOWED_LOCAL_TITLEBAR_CLASSES) {
      if (hasExactClassToken(text, className)) {
        violations.push(`${relativePath}:1 Workspace surfaces must move ${className} controls into the global titlebar contribution.`);
      }
    }
  }

  if (
    /apps\/desktop\/src\/modules\/workbench\/ai-panel\/thread-tabs\.tsx$/.test(normalizedPath)
    && (/\bprojectLogoUrlForRoot\b/.test(text) || /projectLogoUrl=\{(?!null\})/u.test(text))
  ) {
    violations.push(`${relativePath}:1 AI thread tabs must use the controlled identity icon projection, not direct project logo helpers.`);
  }

  if (
    /apps\/desktop\/src\/modules\/workbench\/browser-search\/(?:result-engine-overview|deep-search-overview-sections|result-web-section)\.tsx$/.test(normalizedPath)
    && /style=\{\{[^}]*accentColor/u.test(text)
  ) {
    violations.push(`${relativePath}:1 Browser search surfaces must not render per-engine accent colors inline.`);
  }

  if (
    /apps\/desktop\/src\/modules\/workbench\/browser-search\/(?:result-engine-overview|deep-search-overview-sections)\.tsx$/.test(normalizedPath)
    && /engine-dot/.test(text)
  ) {
    violations.push(`${relativePath}:1 Browser search source markers must not use decorative dot indicators.`);
  }

  if (
    /apps\/desktop\/src\/modules\/workbench\/browser-search\/deep-search-canvas\.tsx$/.test(normalizedPath)
    && /#[0-9a-fA-F]{6}/u.test(text)
  ) {
    violations.push(`${relativePath}:1 Deep search minimap nodes must stay neutral, not per-kind accent colors.`);
  }

  if (
    /apps\/desktop\/src\/modules\/workbench\/browser-search\/result-surface-model\.ts$/.test(normalizedPath)
    && /sourceChips:[\s\S]*accentColor/u.test(text)
  ) {
    violations.push(`${relativePath}:1 Browser result source chips must stay neutral and not carry accentColor.`);
  }

  if (
    /apps\/desktop\/src\/modules\/workbench\/shell\/element-picker-appearance\.ts$/.test(normalizedPath)
    && (/--lyra-(?:app-primary-button|app-focus|text-accent)/.test(text) || /#7d82e8|#5c78e2/i.test(text))
  ) {
    violations.push(`${relativePath}:1 Browser element picker appearance must use neutral workbench tones, not accent tokens.`);
  }

  if (
    /apps\/desktop\/src\/modules\/workbench\/ai-panel\/rich-content\.tsx$/.test(normalizedPath)
    && /--lyra-line-focused/.test(text)
  ) {
    violations.push(`${relativePath}:1 AI rich content diagrams must use neutral line tokens, not focused accent tokens.`);
  }

  if (
    /apps\/desktop\/src\/modules\/workbench\/ai-panel\/lyra-agents\/features\/chat\/(?:citation-chip-dom|.*ChipView)\.tsx?$/.test(normalizedPath)
    && /CITATION_CHIP_ICON_SVGS|dangerouslySetInnerHTML|\.innerHTML\s*=/.test(text)
  ) {
    violations.push(`${relativePath}:1 Citation and attachment chips must use the shared composer-chip-icon registry, not inline SVG strings.`);
  }

  return violations;
};

export const scanUiImportBoundaries = (filePath: string, text: string): string[] => {
  const normalizedPath = normalizePath(filePath);
  if (
    (!filePath.endsWith(".ts") && !filePath.endsWith(".tsx")) ||
    /\/tests\/|\.test\./.test(normalizedPath)
  ) {
    return [];
  }

  const sourceFile = ts.createSourceFile(
    filePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const violations: string[] = [];
  const relativePath = reportPath(filePath);
  const isRendererUiLayer = isWithinDir(filePath, RENDERER_UI_DIR);
  const isPrimitiveLayer = isWithinDir(filePath, RENDERER_UI_PRIMITIVES_DIR);
  const isLyraUiLayer = isWithinDir(filePath, RENDERER_UI_COMPONENTS_DIR);
  const enforceAppComponentControls = isWorkbenchBusinessTsxPath(normalizedPath);

  const pushViolation = (node: ts.Node, message: string): void => {
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    violations.push(`${relativePath}:${line + 1} ${message}`);
  };

  const isWorkbenchSpecifier = (moduleSpecifier: string): boolean => {
    if (
      moduleSpecifier === "@workbench"
      || moduleSpecifier.startsWith("@workbench/")
      || /(?:^|\/)modules\/workbench(?:\/|$)/.test(moduleSpecifier)
    ) {
      return true;
    }
    if (!moduleSpecifier.startsWith(".")) {
      return false;
    }
    const absoluteFilePath = path.isAbsolute(filePath) ? filePath : path.join(ROOT, filePath);
    const resolvedTarget = path.resolve(path.dirname(absoluteFilePath), moduleSpecifier);
    return isWithinDir(resolvedTarget, MODULES_WORKBENCH_DIR);
  };

  const checkModuleSpecifier = (
    node: ts.Node,
    moduleSpecifier: string
  ): void => {
    if (isRendererUiLayer && isWorkbenchSpecifier(moduleSpecifier)) {
      pushViolation(node, "Shared renderer/ui modules must not import from workbench business modules.");
    }
    if (
      ICON_PACKAGE_MODULE_PATTERN.test(moduleSpecifier)
      && APPROVED_DESKTOP_ICON_MODULES.has(moduleSpecifier) === false
    ) {
      pushViolation(node, "Desktop icon imports are limited to @lyra/icons.");
    }
    if (moduleSpecifier.startsWith("@radix-ui/") && isPrimitiveLayer === false) {
      pushViolation(node, "Radix primitives must be wrapped inside apps/desktop/src/renderer/ui/primitives before business code consumes them.");
    }
    if (moduleSpecifier.startsWith("@renderer/ui/primitives") && isLyraUiLayer === false) {
      pushViolation(node, "Business code must import Lyra App components/layout/app modules instead of @renderer/ui/primitives.");
    }
  };

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) {
      const moduleSpecifier = moduleSpecifierText(statement);
      if (moduleSpecifier !== null) {
        checkModuleSpecifier(statement, moduleSpecifier);
      }
    }
  }

  if (isRendererUiLayer) {
    const visitDynamicImports = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node)
        && node.expression.kind === ts.SyntaxKind.ImportKeyword
        && node.arguments.length >= 1
        && ts.isStringLiteralLike(node.arguments[0]!)
      ) {
        checkModuleSpecifier(node, node.arguments[0]!.text);
      }
      ts.forEachChild(node, visitDynamicImports);
    };
    visitDynamicImports(sourceFile);
  }

  if (enforceAppComponentControls) {
    const visit = (node: ts.Node): void => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tagName = node.tagName.getText(sourceFile);
        if (DISALLOWED_WORKBENCH_INTRINSIC_CONTROLS.has(tagName)) {
          pushViolation(node, `Workbench business TSX must use Lyra App components instead of bare <${tagName}>.`);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }

  return violations;
};

export const scanWorkbenchShellEntrypointSize = (filePath: string, text: string): string[] => {
  const normalizedPath = normalizePath(filePath);
  if (
    normalizedPath !== normalizePath(WORKBENCH_SHELL_ENTRYPOINT)
    && normalizedPath !== WORKBENCH_SHELL_ENTRYPOINT_RELATIVE
  ) {
    return [];
  }
  const lineCount = text.split(/\r?\n/).length;
  if (lineCount <= WORKBENCH_SHELL_ENTRYPOINT_MAX_LINES) {
    return [];
  }
  return [
    `${reportPath(filePath)}:${WORKBENCH_SHELL_ENTRYPOINT_MAX_LINES + 1} shell/index.tsx is ${String(lineCount)} lines; keep WorkbenchShell as a composition layer and extract new UI/runtime logic into shell hooks, render models, or surface adapters.`
  ];
};

/**
 * Workspace apps whose surface renders `{ kind: "empty" }` when the model
 * lookup misses. Each of these needs a restoration branch in
 * use-workbench-app-restoration.ts, otherwise a persisted tab reopens blank
 * after a restart.
 */
const STATE_BACKED_SURFACE_APP_IDS: ReadonlySet<string> = new Set([
  "file-manager",
  "file-editor",
  "image-viewer",
  "agent-project-tree",
  "agent-plan-board",
  "agent-subagent"
]);

/**
 * Workspace apps that may render an empty fallback but do not need a
 * restoration branch: their surface props come entirely from the persisted
 * tab fields or global context, so they self-heal after a restart.
 */
const SELF_HEALING_SURFACE_APP_IDS: ReadonlySet<string> = new Set([
  "agent-git",
  "agent-session-history",
  "software-store"
]);

/**
 * Fails when a workspace app surface renders an empty fallback for missing
 * in-memory state but use-workbench-app-restoration.ts has no branch for
 * that app id. Every new workspace app must register in one of the sets
 * above, so a persisted tab can never reopen blank by omission.
 */
export const scanWorkspaceAppRestorationContracts = (): string[] => {
  const surfaceText = fs.existsSync(WORKSPACE_APP_SURFACE_MODELS_PATH)
    ? fs.readFileSync(WORKSPACE_APP_SURFACE_MODELS_PATH, "utf8")
    : "";
  const restorationText = fs.existsSync(WORKBENCH_APP_RESTORATION_PATH)
    ? fs.readFileSync(WORKBENCH_APP_RESTORATION_PATH, "utf8")
    : "";
  if (surfaceText.length === 0 || restorationText.length === 0) {
    return [];
  }

  // Map predicate name to app id: isAgentPlanBoardAppId -> agent-plan-board.
  const predicateAppId = (predicateName: string): string =>
    predicateName
      .replace(/^is/u, "")
      .replace(/AppId$/u, "")
      .replace(/([a-z0-9])([A-Z])/gu, "$1-$2")
      .toLowerCase();

  const surfaceFile = ts.createSourceFile(
    WORKSPACE_APP_SURFACE_MODELS_PATH,
    surfaceText,
    ts.ScriptTarget.Latest,
    true
  );
  const appIdsWithEmptyStateFallback = new Set<string>();
  const visitSurface = (node: ts.Node): void => {
    if (ts.isIfStatement(node)) {
      const conditionText = node.expression.getText(surfaceFile);
      const predicateMatch = /is(\w+)AppId\(tab\.appId\)/u.exec(conditionText);
      if (predicateMatch !== null) {
        const appId = predicateAppId(predicateMatch[1] ?? "");
        const isRegistered =
          STATE_BACKED_SURFACE_APP_IDS.has(appId)
          || SELF_HEALING_SURFACE_APP_IDS.has(appId);
        if (isRegistered === false) {
          appIdsWithEmptyStateFallback.add(`!!unregistered:${appId}`);
        } else if (
          STATE_BACKED_SURFACE_APP_IDS.has(appId)
          && node.thenStatement.getText(surfaceFile).includes('kind: "empty"')
        ) {
          appIdsWithEmptyStateFallback.add(appId);
        }
      }
    }
    ts.forEachChild(node, visitSurface);
  };
  visitSurface(surfaceFile);

  const violations: string[] = [];
  for (const appId of appIdsWithEmptyStateFallback) {
    if (appId.startsWith("!!unregistered:")) {
      const realAppId = appId.slice("!!unregistered:".length);
      violations.push(
        `${WORKSPACE_APP_SURFACE_MODELS_RELATIVE}:1 workspace app "${realAppId}" renders an empty fallback but is not registered in tools/ui-guard STATE_BACKED_SURFACE_APP_IDS or SELF_HEALING_SURFACE_APP_IDS. Register it (or stop rendering empty on missing state) so the restoration contract cannot be skipped.`
      );
      continue;
    }
    const constantName = `${appId.replace(/-/gu, "_").toUpperCase()}_APP_ID`;
    const literalPattern = new RegExp(`tab\\.appId === "${appId}"`, "u");
    const constantPattern = new RegExp(`tab\\.appId === ${constantName}`, "u");
    if (
      literalPattern.test(restorationText) === false
      && constantPattern.test(restorationText) === false
    ) {
      violations.push(
        `${WORKBENCH_APP_RESTORATION_RELATIVE}:1 workspace app "${appId}" renders an empty fallback in workspace-app-surface-models.ts but has no restoration branch in use-workbench-app-restoration.ts. Add a restore branch (or stop rendering empty on missing state) so persisted tabs do not reopen blank after a restart.`
      );
    }
  }

  return violations;
};
