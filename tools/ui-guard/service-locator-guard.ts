import path from "node:path";
import ts from "typescript";

import { moduleSpecifierText, reportPath } from "./paths";

const WORKBENCH_SHELL_SERVICE_RELATIVE = "apps/desktop/src/modules/workbench/shell/service.ts";
const COMPOSITION_ROOT_TSX_FILES = new Set([
  "apps/desktop/src/renderer/main.tsx",
  "apps/desktop/src/modules/workbench/shell/index.tsx",
  "apps/desktop/src/modules/workbench/shell/workbench-shell-stage.tsx"
]);
const WORKSPACE_APPS_COMMAND_OWNER_FILES = new Set([
  "apps/desktop/src/modules/workbench/workspace-apps/registry.ts",
  "apps/desktop/src/modules/workbench/workspace-apps/index.ts"
]);

type ServiceLocatorKind = "shell/service" | "getDesktopApi" | "executeWorkspaceAppCommand";

type ServiceLocatorSignal = {
  readonly kind: ServiceLocatorKind;
  readonly line: number;
};

type ModuleImportEdge = {
  readonly target: string;
  readonly names: ReadonlySet<string> | "all";
  readonly line: number;
};

type ModuleReexportEdge = {
  readonly target: string;
  readonly exportedToSource: ReadonlyMap<string, string> | "all";
  readonly line: number;
};

type AnalyzedModule = {
  readonly importEdges: readonly ModuleImportEdge[];
  readonly reexportEdges: readonly ModuleReexportEdge[];
  readonly signals: readonly ServiceLocatorSignal[];
};

const isGuardIgnoredSourcePath = (relativePath: string): boolean =>
  /\/tests\/|\.test\.|\.spec\.|\.d\.ts$/.test(relativePath);

const isUiComponentRoot = (relativePath: string): boolean => {
  if (!relativePath.endsWith(".tsx") || isGuardIgnoredSourcePath(relativePath)) {
    return false;
  }
  if (COMPOSITION_ROOT_TSX_FILES.has(relativePath)) {
    return false;
  }
  return relativePath.startsWith("apps/desktop/src/modules/workbench/")
    || relativePath.startsWith("apps/desktop/src/renderer/");
};

const resolveDesktopModuleTarget = (
  fromRelativePath: string,
  moduleSpecifier: string,
  knownFiles: ReadonlySet<string>
): { readonly base: string | null; readonly resolved: string | null } => {
  const cleanSpecifier = moduleSpecifier.split("?")[0] ?? moduleSpecifier;
  let base: string | null = null;
  if (cleanSpecifier.startsWith(".")) {
    base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRelativePath), cleanSpecifier));
  } else if (cleanSpecifier === "@workbench" || cleanSpecifier.startsWith("@workbench/")) {
    const suffix = cleanSpecifier.slice("@workbench".length).replace(/^\/+/, "");
    base = path.posix.normalize(path.posix.join("apps/desktop/src/modules/workbench", suffix));
  } else if (cleanSpecifier === "@renderer" || cleanSpecifier.startsWith("@renderer/")) {
    const suffix = cleanSpecifier.slice("@renderer".length).replace(/^\/+/, "");
    base = path.posix.normalize(path.posix.join("apps/desktop/src/renderer", suffix));
  } else {
    return { base: null, resolved: null };
  }

  const stem = base.replace(/\.(?:tsx?|jsx?)$/, "");
  const candidates = [
    base,
    `${stem}.ts`,
    `${stem}.tsx`,
    path.posix.join(base, "index.ts"),
    path.posix.join(base, "index.tsx")
  ];
  const resolved = candidates.find((candidate) => knownFiles.has(candidate)) ?? null;
  return { base, resolved };
};

const isShellServiceResolution = (base: string | null, resolved: string | null): boolean =>
  resolved === WORKBENCH_SHELL_SERVICE_RELATIVE
  || resolved === "apps/desktop/src/modules/workbench/shell/service.tsx"
  || base === "apps/desktop/src/modules/workbench/shell/service"
  || base === WORKBENCH_SHELL_SERVICE_RELATIVE
  || base === "apps/desktop/src/modules/workbench/shell/service.tsx";

const isInsideTypeOnlyNode = (node: ts.Node): boolean => {
  let current: ts.Node | undefined = node.parent;
  while (current !== undefined) {
    if (
      ts.isTypeNode(current)
      || ts.isTypeAliasDeclaration(current)
      || ts.isInterfaceDeclaration(current)
      || ts.isImportTypeNode(current)
      || ts.isImportClause(current)
      || ts.isImportSpecifier(current)
      || ts.isExportSpecifier(current)
      || ts.isPropertySignature(current)
      || ts.isMethodSignature(current)
    ) {
      return true;
    }
    current = current.parent;
  }
  return false;
};

const analyzeModuleForServiceLocators = (
  relativePath: string,
  text: string,
  knownFiles: ReadonlySet<string>
): AnalyzedModule => {
  const sourceFile = ts.createSourceFile(
    relativePath,
    text,
    ts.ScriptTarget.Latest,
    true,
    relativePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const importEdges: ModuleImportEdge[] = [];
  const reexportEdges: ModuleReexportEdge[] = [];
  const signals: ServiceLocatorSignal[] = [];
  const seenKinds = new Set<ServiceLocatorKind>();
  const isCommandOwner = WORKSPACE_APPS_COMMAND_OWNER_FILES.has(relativePath);

  const recordSignal = (kind: ServiceLocatorKind, node: ts.Node): void => {
    if (seenKinds.has(kind)) {
      return;
    }
    seenKinds.add(kind);
    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    signals.push({ kind, line: line + 1 });
  };

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement)) {
      const moduleSpecifier = moduleSpecifierText(statement);
      if (moduleSpecifier === null) {
        continue;
      }
      const clause = statement.importClause;
      if (clause?.isTypeOnly === true) {
        continue;
      }
      let importedNames: Set<string> | "all" = "all";
      if (clause !== undefined) {
        if (clause.namedBindings !== undefined && ts.isNamespaceImport(clause.namedBindings)) {
          importedNames = "all";
        } else {
          const names = new Set<string>();
          if (clause.name !== undefined) {
            names.add("default");
          }
          if (clause.namedBindings !== undefined && ts.isNamedImports(clause.namedBindings)) {
            for (const element of clause.namedBindings.elements) {
              if (!element.isTypeOnly) {
                names.add((element.propertyName ?? element.name).text);
              }
            }
          }
          if (names.size === 0) {
            continue;
          }
          importedNames = names;
        }
      }

      const { base, resolved } = resolveDesktopModuleTarget(relativePath, moduleSpecifier, knownFiles);
      const { line } = sourceFile.getLineAndCharacterOfPosition(statement.getStart(sourceFile));
      if (isShellServiceResolution(base, resolved)) {
        recordSignal("shell/service", statement);
      }
      if (importedNames !== "all" && importedNames.has("getDesktopApi")) {
        recordSignal("getDesktopApi", statement);
      }
      if (!isCommandOwner && importedNames !== "all" && importedNames.has("executeWorkspaceAppCommand")) {
        recordSignal("executeWorkspaceAppCommand", statement);
      }
      if (resolved !== null) {
        importEdges.push({ target: resolved, names: importedNames, line: line + 1 });
      }
    }

    if (ts.isExportDeclaration(statement) && !statement.isTypeOnly) {
      const moduleSpecifier = moduleSpecifierText(statement);
      if (moduleSpecifier === null) {
        continue;
      }
      let exportedToSource: Map<string, string> | "all" = "all";
      const sourceNames = new Set<string>();
      if (statement.exportClause !== undefined && ts.isNamedExports(statement.exportClause)) {
        const mapping = new Map<string, string>();
        for (const element of statement.exportClause.elements) {
          if (!element.isTypeOnly) {
            const sourceName = (element.propertyName ?? element.name).text;
            mapping.set(element.name.text, sourceName);
            sourceNames.add(sourceName);
          }
        }
        if (mapping.size === 0) {
          continue;
        }
        exportedToSource = mapping;
      }

      const { base, resolved } = resolveDesktopModuleTarget(relativePath, moduleSpecifier, knownFiles);
      const { line } = sourceFile.getLineAndCharacterOfPosition(statement.getStart(sourceFile));
      if (isShellServiceResolution(base, resolved)) {
        recordSignal("shell/service", statement);
      }
      if (sourceNames.has("getDesktopApi")) {
        recordSignal("getDesktopApi", statement);
      }
      if (!isCommandOwner && sourceNames.has("executeWorkspaceAppCommand")) {
        recordSignal("executeWorkspaceAppCommand", statement);
      }
      if (resolved !== null) {
        reexportEdges.push({ target: resolved, exportedToSource, line: line + 1 });
      }
    }
  }

  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node)
      && node.expression.kind === ts.SyntaxKind.ImportKeyword
      && node.arguments.length >= 1
      && ts.isStringLiteralLike(node.arguments[0]!)
    ) {
      const { base, resolved } = resolveDesktopModuleTarget(relativePath, node.arguments[0]!.text, knownFiles);
      const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
      if (isShellServiceResolution(base, resolved)) {
        recordSignal("shell/service", node);
      }
      if (resolved !== null) {
        importEdges.push({ target: resolved, names: "all", line: line + 1 });
      }
    } else if (ts.isIdentifier(node) && !isInsideTypeOnlyNode(node)) {
      if (node.text === "getDesktopApi") {
        recordSignal("getDesktopApi", node);
      } else if (!isCommandOwner && node.text === "executeWorkspaceAppCommand") {
        recordSignal("executeWorkspaceAppCommand", node);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);

  return { importEdges, reexportEdges, signals };
};

export const scanUiServiceLocatorBoundaries = (
  filesByPath: ReadonlyMap<string, string>
): string[] => {
  const normalizedFiles = new Map<string, string>();
  for (const [filePath, text] of filesByPath) {
    const relativePath = reportPath(filePath);
    if (
      (relativePath.endsWith(".ts") || relativePath.endsWith(".tsx"))
      && !isGuardIgnoredSourcePath(relativePath)
    ) {
      normalizedFiles.set(relativePath, text);
    }
  }

  const knownFiles = new Set(normalizedFiles.keys());
  const analyzed = new Map<string, AnalyzedModule>();
  const getModule = (relativePath: string): AnalyzedModule | null => {
    const cached = analyzed.get(relativePath);
    if (cached !== undefined) {
      return cached;
    }
    const text = normalizedFiles.get(relativePath);
    if (text === undefined) {
      return null;
    }
    const result = analyzeModuleForServiceLocators(relativePath, text, knownFiles);
    analyzed.set(relativePath, result);
    return result;
  };

  const violations: string[] = [];
  const roots = [...knownFiles].filter(isUiComponentRoot).sort();

  for (const root of roots) {
    const reportedKinds = new Set<ServiceLocatorKind>();
    const visited = new Map<string, Set<string> | "all">([[root, "all"]]);
    const queue: {
      readonly file: string;
      readonly names: ReadonlySet<string> | "all";
      readonly trail: readonly string[];
    }[] = [{ file: root, names: "all", trail: [root] }];

    const enqueue = (
      target: string,
      requestedNames: ReadonlySet<string> | "all",
      nextTrail: readonly string[]
    ): void => {
      const previous = visited.get(target);
      if (previous === "all") {
        return;
      }
      if (requestedNames === "all") {
        visited.set(target, "all");
        queue.push({ file: target, names: "all", trail: nextTrail });
        return;
      }
      const nextSet = previous ?? new Set<string>();
      const unseen = new Set<string>();
      for (const name of requestedNames) {
        if (!nextSet.has(name)) {
          nextSet.add(name);
          unseen.add(name);
        }
      }
      if (unseen.size === 0) {
        return;
      }
      visited.set(target, nextSet);
      queue.push({ file: target, names: unseen, trail: nextTrail });
    };

    const report = (kind: ServiceLocatorKind, trail: readonly string[], line: number): void => {
      if (reportedKinds.has(kind)) {
        return;
      }
      reportedKinds.add(kind);
      if (trail.length === 1) {
        violations.push(
          `${root}:${line} UI components outside composition roots must not depend on ${kind}. Inject data or command actions from the shell composition root instead.`
        );
      } else {
        violations.push(
          `${root}:1 UI components outside composition roots must not transitively depend on ${kind} (${trail.join(" -> ")}:${line}). Inject data or command actions from the shell composition root instead.`
        );
      }
    };

    while (queue.length > 0) {
      const current = queue.shift()!;
      const moduleInfo = getModule(current.file);
      if (moduleInfo === null) {
        continue;
      }

      if (
        current.trail.length > 1
        && current.names === "all"
        && WORKSPACE_APPS_COMMAND_OWNER_FILES.has(current.file)
      ) {
        report("executeWorkspaceAppCommand", current.trail, 1);
      }

      for (const signal of moduleInfo.signals) {
        report(signal.kind, current.trail, signal.line);
      }

      for (const edge of moduleInfo.importEdges) {
        enqueue(edge.target, edge.names, [...current.trail, edge.target]);
      }

      for (const edge of moduleInfo.reexportEdges) {
        if (current.names === "all" || edge.exportedToSource === "all") {
          enqueue(edge.target, "all", [...current.trail, edge.target]);
          continue;
        }
        const forwardedNames = new Set<string>();
        for (const requestedName of current.names) {
          const sourceName = edge.exportedToSource.get(requestedName);
          if (sourceName !== undefined) {
            forwardedNames.add(sourceName);
          }
        }
        if (forwardedNames.size > 0) {
          enqueue(edge.target, forwardedNames, [...current.trail, edge.target]);
        }
      }
    }
  }

  return violations;
};
