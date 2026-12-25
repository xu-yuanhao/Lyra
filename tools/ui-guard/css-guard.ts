import fs from "node:fs";

import {
  UNIT_VALUES,
  WORKBENCH_FOUNDATION_TOKENS
} from "../../apps/desktop/src/modules/workbench/theme/foundation";
import { WORKBENCH_RESOLVED_THEMES } from "../../apps/desktop/src/modules/workbench/theme/config";
import {
  DELETED_LEGACY_CSS_PATH,
  DELETED_RENDERER_WORKBENCH_STYLES_DIR,
  RENDERER_STYLES_ENTRYPOINT,
  escapeRegex,
  isWorkbenchTestPath,
  normalizePath,
  reportPath
} from "./paths";

type SelectorRule = {
  readonly selector: string;
  readonly required: readonly RegExp[];
  readonly forbidden?: readonly RegExp[];
  readonly optional?: boolean;
};

type IconOnlyHoverRule = {
  readonly selector: string;
  readonly requireTransparentBackground?: boolean;
  readonly optional?: boolean;
};

type CssSelectorBlock = {
  readonly selectors: readonly string[];
  readonly body: string;
};

// Four layout steps plus one micro-container. Adding a step means auditing every
// surface at that width first; 1080px and 1200px were folded into 980px/1180px.
const APPROVED_BREAKPOINTS = new Set(["360px", "720px", "860px", "980px", "1180px"]);
const FOUNDATION_TOKEN_NAMES = new Set(Object.keys(WORKBENCH_FOUNDATION_TOKENS));

const MIGRATED_PAGE_TOKEN_SOURCE_FILES = [
  /apps\/desktop\/src\/renderer\/styles\/shell\.scss$/,
  /apps\/desktop\/src\/renderer\/styles\/surfaces\.scss$/,
  /apps\/desktop\/src\/renderer\/styles\/agents\.scss$/,
  /apps\/desktop\/src\/renderer\/styles\/effects\.scss$/
];

const PAGE_VISUAL_TOKEN_NAMES = new Set([
  "--lyra-settings-bg",
  "--lyra-settings-shell-bg",
  "--lyra-settings-sidebar-bg",
  "--lyra-settings-panel-bg",
  "--lyra-settings-card-bg",
  "--lyra-settings-card-strong-bg",
  "--lyra-settings-row-bg",
  "--lyra-settings-row-hover-bg",
  "--lyra-settings-row-active-bg",
  "--lyra-settings-row-active-border",
  "--lyra-settings-input-bg",
  "--lyra-settings-input-hover-bg",
  "--lyra-settings-input-focus-bg",
  "--lyra-settings-input-border",
  "--lyra-settings-input-focus-border",
  "--lyra-settings-input-placeholder",
  "--lyra-settings-muted-bg",
  "--lyra-settings-border",
  "--lyra-settings-border-strong",
  "--lyra-settings-focus",
  "--lyra-settings-switch-on",
  "--lyra-settings-primary-button",
  "--lyra-settings-primary-button-fg"
]);

const LEGACY_VISUAL_TOKEN_REFERENCE_PATTERN = /var\(--(?:lyra-bg|lyra-line|material)-[A-Za-z0-9-]+/g;
const LEGACY_VISUAL_TOKEN_PATTERN =
  /--(?:lyra-(?:bg|line)-[A-Za-z0-9-]+|lyra-browser-tabs-bg|lyra-browser-tab-bg|lyra-browser-tab-top-border|lyra-tab-inactive|lyra-tab-active(?![A-Za-z0-9_-])|material-[A-Za-z0-9-]+)/g;

const MATERIAL_TOKEN_SOURCE_FILES = [
  /apps\/desktop\/src\/renderer\/styles\/material\.scss$/,
  /apps\/desktop\/src\/renderer\/styles\/app-ui\.scss$/
];

const RAW_VALUE_SOURCE_FILES = [
  /apps\/desktop\/src\/renderer\/styles\/tokens\.css$/,
  /apps\/desktop\/src\/renderer\/styles\/material\.scss$/
];

const selectorRules: readonly SelectorRule[] = [
  {
    selector: ".lyra-settings-nav-item:hover",
    required: [/background:\s*var\(--lyra-settings-row-hover-bg\)\s*;/]
  },
  {
    selector: ".lyra-settings-nav-item-active",
    required: [/background:\s*var\(--lyra-settings-row-active-bg\)\s*;/],
    forbidden: [/border-color\s*:/]
  },
  {
    selector: ".lyra-settings-nav-item-active::before",
    required: [/display:\s*none\s*;/]
  },
  {
    selector: ".lyra-settings-group",
    required: [/border:\s*var\(--lyra-stroke-thin\)\s+solid\s+var\(--lyra-settings-border\)\s*;/, /background:\s*/, /box-shadow\s*:/]
  },
  {
    selector: ".lyra-settings-choice",
    required: [/border:\s*var\(--lyra-stroke-thin\)\s+solid\s+transparent\s*;/, /background:\s*var\(--lyra-settings-row-bg\)\s*;/, /border-radius:\s*var\(--lyra-settings-radius-control\)\s*;/]
  },
  {
    selector: ".lyra-settings-choice:hover",
    required: [/background:\s*var\(--lyra-settings-row-hover-bg\)\s*;/, /border-color:\s*transparent\s*;/]
  },
  {
    selector: ".lyra-settings-choice-active",
    required: [/background:\s*var\(--lyra-settings-row-active-bg\)\s*;/, /border-color:\s*transparent\s*;/, /box-shadow:\s*none\s*;/]
  },
  {
    selector: ".lyra-context-menu-item",
    required: [/border-radius:\s*var\(--lyra-radius-6\)\s*;/, /background:\s*transparent\s*;/]
  },
  {
    selector: ".lyra-context-menu-item:hover:enabled",
    required: [/background:\s*var\(--lyra-app-row-hover-bg\)\s*;/]
  },
  {
    selector: ".lyra-logo-toggle-active",
    required: [/color:\s*var\(--lyra-text-primary\)\s*;/],
    forbidden: [/#f8c55d/i, /var\(--lyra-(?:text-accent|line-focused|accent-primary)\)/, /radial-gradient\(/, /box-shadow\s*:/]
  },
  {
    selector: ".lyra-browser-mode-chip",
    required: [/background:\s*color-mix\(/],
    forbidden: [/#f8c55d/i, /rgba\(248/i, /linear-gradient\(/, /var\(--lyra-(?:text-accent|line-focused|accent-primary)\)/]
  },
  {
    selector: ".lyra-deep-search-filter-chip-active",
    required: [/color:\s*var\(--lyra-text-primary\)\s*;/],
    forbidden: [/#f8c55d/i, /rgba\(109/i, /linear-gradient\(/, /var\(--lyra-(?:text-accent|line-focused|accent-primary)\)/]
  },
  {
    selector: ".lyra-deep-search-node-selected",
    required: [/border-color:\s*color-mix\(/],
    forbidden: [/#f8c55d/i, /var\(--lyra-(?:text-accent|line-focused|accent-primary)\)/]
  },
  {
    selector: ".lyra-engine-marker",
    required: [/background:\s*color-mix\(in srgb,\s*var\(--lyra-text-muted\)/],
    forbidden: [/var\(--lyra-(?:text-accent|line-focused|accent-primary)\)/]
  },
  {
    selector: ".lyra-notification-topbar-preview",
    required: [/background:\s*var\(--lyra-app-input-bg\)\s*;/, /backdrop-filter:\s*none\s*;/],
    forbidden: [/var\(--lyra-(?:text-accent|line-focused|accent-primary)\)/, /linear-gradient\(/]
  },
  {
    selector: ".lyra-notification-topbar-preview-marquee",
    required: [/animation:\s*none\s*;/]
  },
  {
    selector: ".lyra-file-manager-disk-kind-system",
    required: [/color:\s*var\(--lyra-text-secondary\)\s*;/],
    forbidden: [/var\(--lyra-terminal-green/]
  },
  {
    selector: ".lyra-file-manager-disk-meter-fill-healthy",
    // Neutral fill since 0ac3a3f4; terminal-green must never leak into product UI.
    required: [/background:\s*var\(--lyra-app-primary-button\)\s*;/],
    forbidden: [/var\(--lyra-terminal-green/]
  },
  {
    selector: ".lyra-file-manager-disk-vector-system",
    required: [/color:\s*var\(--lyra-text-secondary\)\s*;/],
    forbidden: [/var\(--lyra-terminal-green/]
  },
  {
    selector: ".lyra-file-manager-chooser-confirm",
    required: [/background:\s*transparent\s*;/, /color:\s*var\(--lyra-text-secondary\)\s*;/],
    forbidden: [/var\(--lyra-(?:text-accent|line-focused|accent-primary)\)/]
  },
  {
    selector: ".lyra-global-dialog-action-primary",
    required: [/color:\s*var\(--lyra-app-primary-button-fg\)\s*;/],
    forbidden: [/var\(--lyra-(?:text-accent|line-focused|accent-primary)\)/]
  },
  {
    selector: ".lyra-workspace",
    required: [/grid-template-rows:\s*minmax\(0,\s*1fr\)\s*var\(--lyra-size-browser-tab-h\)\s*;/]
  },
  {
    selector: ".lyra-workspace > .lyra-browser-tabs",
    required: [/grid-row:\s*2\s*;/]
  },
  {
    selector: ".lyra-workspace-surface-single",
    required: [/grid-row:\s*1\s*;/]
  },
  {
    selector: ".lyra-workspace-surface-split",
    required: [/grid-row:\s*1\s*;/]
  },
  {
    selector: ".lyra-browser-tabs::before",
    required: [/top:\s*0\s*;/],
    forbidden: [/bottom:\s*0\s*;/]
  },
  {
    // Current design: borderless neutral tab. The Chrome-style curved tab shape
    // (chrome-tab-background geometry) was removed in c5355aa5; do not restore it.
    selector: ".lyra-browser-tab-item",
    required: [/border:\s*0\s*;/, /background:\s*transparent\s*;/],
    forbidden: [/lyra-chrome-tab-background/]
  },
  {
    selector: ".lyra-browser-tabs .lyra-browser-tab-item",
    required: [
      /margin-bottom:\s*var\(--lyra-browser-tab-control-y\)\s*;/,
      /margin-top:\s*var\(--lyra-browser-tab-control-y\)\s*;/
    ]
  },
  {
    selector: ".lyra-tab-strip .lyra-tab-item-active",
    required: [/background:\s*var\(--lyra-tabstrip-active-bg\)\s*;/]
  },
  {
    // Every tab model carries both hooks; the active fill must cover both.
    selector: ".lyra-tab-strip .lyra-browser-tab-item-active",
    required: [/background:\s*var\(--lyra-tabstrip-active-bg\)\s*;/]
  },
  // Tab layout is declared once on the shared tab item. A per-surface copy
  // silently drops whatever the shared rule adds next (the close cell gap was
  // lost that way, which made terminal labels sit left of centre).
  {
    selector: ".lyra-tab-item",
    required: [/grid-template-columns:\s*minmax\(0,\s*1fr\)\s*;/]
  },
  {
    selector: ".lyra-tab-item:hover",
    required: [/grid-template-columns:\s*minmax\(0,\s*1fr\)\s*var\(--lyra-tab-close-size\)\s*;/]
  },
  {
    selector: ".lyra-browser-tab-item",
    required: [],
    forbidden: [/grid-template-columns/]
  },
  {
    selector: ".lyra-agents-session-tab-item",
    required: [],
    forbidden: [/grid-template-columns/]
  },
  {
    selector: ".lyra-terminal-tab",
    required: [],
    forbidden: [/grid-template-columns/]
  },
  // xterm's own box carries the padding so its fit addon subtracts it from the
  // row and column count; text must never start flush against the pane edge.
  {
    selector: ".lyra-terminal-host .xterm",
    required: [/box-sizing:\s*border-box\s*;/, /padding:\s*var\(--lyra-shell-panel-pad-y\)\s+var\(--lyra-shell-panel-pad-x\)\s*;/]
  },
  {
    selector: ".lyra-browser-tab-item:hover .lyra-browser-tab-title",
    required: [/color:\s*var\(--lyra-text-primary\)\s*;/]
  },
  {
    selector: ".lyra-ai-agent-send-ready",
    required: [],
    forbidden: [/border-color\s*:/, /background\s*:/, /box-shadow\s*:/],
    optional: true
  }
];

const iconOnlyHoverRules: readonly IconOnlyHoverRule[] = [
  { selector: ".lyra-titlebar-navigation-action:hover" },
  { selector: ".lyra-titlebar-context-icon-button:hover:enabled" },
  { selector: ".lyra-titlebar-context-text-button:hover:enabled" },
  { selector: ".lyra-app-window-button:hover:not(:disabled)" },
  { selector: ".lyra-app-window-button[data-window-action=\"close\"]:hover:not(:disabled)" },
  { selector: ".lyra-browser-nav-button:hover" },
  { selector: ".lyra-browser-tab-add:hover" },
  { selector: ".lyra-tab-close.lyra-app-icon-button:hover:not(:disabled)" },
  { selector: ".lyra-ai-panel-shell-icon-button:hover", optional: true }
];

const transparentMenuSelectionSelectors: readonly string[] = [];

const globalForbiddenPatterns: readonly { readonly pattern: RegExp; readonly message: string }[] = [
  {
    pattern: /\.lyra-browser-tab-item:hover\s+\.lyra-chrome-tab-background\s*\{/gs,
    message: "Tab hover must not reveal or alter the tab shape; only text brightness may change."
  },
  {
    pattern: /\.lyra-browser-tab-item:hover\s+\.lyra-chrome-tab-dividers/gs,
    message: "Tab hover must not alter tab dividers; only text brightness may change."
  },
  {
    pattern: /\.lyra-browser-tab-item:hover\s*\{[^}]*box-shadow\s*:/gs,
    message: "Tab hover must not add a tab shadow."
  }
];

const splitSelectorList = (selectorText: string): string[] =>
  selectorText
    .split(",")
    .map((selector) => selector.trim())
    .filter((selector) => selector.length > 0 && !selector.startsWith("@"));

const collectSelectorBlocks = (css: string): CssSelectorBlock[] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map((match) => ({
      selectors: splitSelectorList(match[1] ?? ""),
      body: match[2] ?? ""
    }))
    .filter((block) => block.selectors.length > 0);

const findSelectorBlock = (css: string, selector: string): string | null => {
  const blocks = collectSelectorBlocks(css);
  const matchingBlock =
    blocks.find((block) => block.selectors.length === 1 && block.selectors[0] === selector)
    ?? blocks.find((block) => block.selectors.includes(selector));
  return matchingBlock?.body ?? null;
};

const findSelectorBlocks = (css: string, selector: string): CssSelectorBlock[] =>
  collectSelectorBlocks(css).filter((block) => block.selectors.includes(selector));

const isMigratedPageTokenSourceFile = (filePath: string): boolean =>
  MIGRATED_PAGE_TOKEN_SOURCE_FILES.some((pattern) => pattern.test(filePath));

const isMaterialTokenSourceFile = (filePath: string): boolean =>
  MATERIAL_TOKEN_SOURCE_FILES.some((pattern) => pattern.test(filePath));

const isRawValueSourceFile = (filePath: string): boolean =>
  RAW_VALUE_SOURCE_FILES.some((pattern) => pattern.test(normalizePath(filePath)));

const isBreakpointLine = (line: string, literal: string): boolean =>
  (line.includes("@media") || line.includes("@container")) && APPROVED_BREAKPOINTS.has(literal);

const lineNumberAt = (text: string, index: number): number =>
  text.slice(0, index).split("\n").length;

export const validateDeletedStyleEntrypoints = (): string[] => {
  const violations: string[] = [];
  if (fs.existsSync(DELETED_RENDERER_WORKBENCH_STYLES_DIR)) {
    violations.push("apps/desktop/src/renderer/styles/workbench must not exist; use shell.scss, surfaces.scss, agents.scss, and effects.scss.");
  }
  if (fs.existsSync(DELETED_LEGACY_CSS_PATH)) {
    violations.push("apps/desktop/src/renderer/styles/workbench.css must not exist; styles/index.scss is the only renderer style entrypoint.");
  }
  if (fs.existsSync(RENDERER_STYLES_ENTRYPOINT)) {
    const entrypoint = fs.readFileSync(RENDERER_STYLES_ENTRYPOINT, "utf8");
    if (/workbench\//.test(entrypoint) || /workbench\.css/.test(entrypoint)) {
      violations.push("apps/desktop/src/renderer/styles/index.scss must not import deleted workbench CSS entrypoints.");
    }
  }
  return violations;
};

export const validateSelectorRules = (css: string): string[] => {
  const violations: string[] = [];
  for (const rule of selectorRules) {
    const block = findSelectorBlock(css, rule.selector);
    if (block === null) {
      if (rule.optional === true) {
        continue;
      }
      violations.push(`Missing selector block: ${rule.selector}`);
      continue;
    }

    for (const requiredPattern of rule.required) {
      if (!requiredPattern.test(block)) {
        violations.push(`${rule.selector} missing required style: ${requiredPattern}`);
      }
    }

    for (const forbiddenPattern of rule.forbidden ?? []) {
      if (forbiddenPattern.test(block)) {
        violations.push(`${rule.selector} contains forbidden style: ${forbiddenPattern}`);
      }
    }
  }
  return violations;
};

export const validateGlobalPatterns = (css: string): string[] => {
  const violations: string[] = [];
  for (const rule of globalForbiddenPatterns) {
    if (rule.pattern.test(css)) {
      violations.push(rule.message);
    }
  }
  return violations;
};

const hasDeclaration = (body: string, property: string): boolean =>
  new RegExp(`(?:^|;)\\s*${escapeRegex(property)}\\s*:`, "m").test(body);

const declarationValues = (body: string, propertyPattern: string): string[] =>
  [...body.matchAll(new RegExp(`(?:^|;)\\s*${propertyPattern}\\s*:\\s*([^;]+)\\s*;`, "gm"))]
    .map((match) => match[1]?.trim() ?? "");

const hasTransparentBackgroundDeclaration = (body: string): boolean =>
  declarationValues(body, "background(?:-color)?").some((value) => value === "transparent");

const hasNonTransparentBackgroundDeclaration = (body: string): boolean =>
  declarationValues(body, "background(?:-color)?").some((value) => value !== "transparent");

const hasNonNoneBoxShadowDeclaration = (body: string): boolean =>
  declarationValues(body, "box-shadow").some((value) => value !== "none");

export const validateIconOnlyHoverRules = (css: string): string[] => {
  const violations: string[] = [];
  for (const rule of iconOnlyHoverRules) {
    const blocks = findSelectorBlocks(css, rule.selector);
    if (blocks.length === 0) {
      if (rule.optional === true) {
        continue;
      }
      violations.push(`Missing icon-only hover selector block: ${rule.selector}`);
      continue;
    }

    const requireTransparentBackground = rule.requireTransparentBackground ?? true;
    for (const block of blocks) {
      if (requireTransparentBackground && !hasTransparentBackgroundDeclaration(block.body)) {
        violations.push(`${rule.selector} hover must declare background: transparent.`);
      }
      if (hasNonTransparentBackgroundDeclaration(block.body)) {
        violations.push(`${rule.selector} hover must not add a container background.`);
      }
      for (const property of ["border-color", "box-shadow", "transform"]) {
        if (hasDeclaration(block.body, property)) {
          violations.push(`${rule.selector} hover must not change ${property}.`);
        }
      }
    }
  }
  return violations;
};

export const validateTransparentMenuSelections = (css: string): string[] => {
  const violations: string[] = [];
  for (const selector of transparentMenuSelectionSelectors) {
    const blocks = findSelectorBlocks(css, selector);
    if (blocks.length === 0) {
      violations.push(`Missing transparent menu selection selector block: ${selector}`);
      continue;
    }
    for (const block of blocks) {
      if (hasNonTransparentBackgroundDeclaration(block.body)) {
        violations.push(`${selector} selected state must not use a row background.`);
      }
      if (hasNonNoneBoxShadowDeclaration(block.body)) {
        violations.push(`${selector} selected state must not use a row shadow.`);
      }
      if (hasDeclaration(block.body, "border-color")) {
        violations.push(`${selector} selected state must not use a row border.`);
      }
    }
  }
  return violations;
};

export const scanPageVisualTokenSources = (filePath: string, text: string): string[] => {
  const violations: string[] = [];
  if (!isMigratedPageTokenSourceFile(filePath)) {
    return violations;
  }

  for (const match of text.matchAll(LEGACY_VISUAL_TOKEN_REFERENCE_PATTERN)) {
    const lineNumber = lineNumberAt(text, match.index ?? 0);
    violations.push(`${filePath}:${lineNumber} migrated surfaces must use --lyra-app-* or App component tokens, not legacy ${match[0].slice("var(".length)}.`);
  }

  for (const match of text.matchAll(/(--lyra-[A-Za-z0-9-]+)\s*:\s*([^;]+);/g)) {
    const tokenName = match[1] ?? "";
    const value = (match[2] ?? "").trim();
    if (!PAGE_VISUAL_TOKEN_NAMES.has(tokenName)) {
      continue;
    }
    if (value === "transparent" || /var\(--lyra-app-/.test(value)) {
      continue;
    }
    const lineNumber = lineNumberAt(text, match.index ?? 0);
    violations.push(`${filePath}:${lineNumber} ${tokenName} must alias --lyra-app-* instead of defining page-local visual values.`);
  }

  return violations;
};

export const scanLegacyVisualTokenConsumers = (filePath: string, text: string): string[] => {
  if (isWorkbenchTestPath(filePath)) {
    return [];
  }

  const normalizedPath = normalizePath(filePath);
  const violations: string[] = [];
  for (const match of text.matchAll(LEGACY_VISUAL_TOKEN_PATTERN)) {
    const tokenName = match[0] ?? "";
    if (tokenName.startsWith("--material-")) {
      if (isMaterialTokenSourceFile(normalizedPath)) {
        continue;
      }
      const lineNumber = lineNumberAt(text, match.index ?? 0);
      violations.push(`${reportPath(filePath)}:${lineNumber} --material-* is reserved for the global material shell layer; migrated/product UI must use --lyra-app-* or App components.`);
      continue;
    }

    const lineNumber = lineNumberAt(text, match.index ?? 0);
    violations.push(`${reportPath(filePath)}:${lineNumber} ${tokenName} belongs to the removed visual system. Use --lyra-app-* as the product visual source.`);
  }

  return violations;
};

/**
 * Resolvable `--lyra-*` properties: stylesheet declarations, foundation/theme
 * tokens, the injected unit scale, and custom properties set from TSX inline styles.
 */
export const collectResolvableLyraProperties = (cssTexts: readonly string[], tsxTexts: readonly string[]): Set<string> => {
  const names = new Set<string>();
  for (const text of [...cssTexts, ...tsxTexts]) {
    for (const match of text.matchAll(/(?<=[\s;{{])(--lyra-[A-Za-z0-9-]+)\s*:/g)) names.add(match[1] ?? "");
    for (const match of text.matchAll(/["'](--lyra-[A-Za-z0-9-]+)["']\s*:/g)) names.add(match[1] ?? "");
  }
  for (const value of UNIT_VALUES) names.add(`--lyra-unit-${value.replaceAll(".", "-")}`);
  const themeTokens = [...Object.keys(WORKBENCH_FOUNDATION_TOKENS), ...Object.values(WORKBENCH_RESOLVED_THEMES).flatMap((theme) => Object.keys(theme.vars))];
  for (const name of themeTokens) {
    if (name.startsWith("--lyra-app-")) names.add(`--lyra-material-solid-${name.slice(10)}`);
  }
  return names;
};

/** A bare `var(--lyra-*)` whose token is unresolvable makes the whole declaration invalid. */
export const scanUndeclaredTokenReferences = (filePath: string, text: string, resolvable: ReadonlySet<string>): string[] => {
  if (isWorkbenchTestPath(filePath)) return [];
  const violations: string[] = [];
  for (const match of text.matchAll(/var\(\s*(--lyra-[A-Za-z0-9-]+)/g)) {
    const tokenName = match[1] ?? "";
    if (resolvable.has(tokenName) || /^\s*,/.test(text.slice((match.index ?? 0) + match[0].length))) continue;
    violations.push(`${reportPath(filePath)}:${lineNumberAt(text, match.index ?? 0)} references undeclared token ${tokenName}; the declaration is dropped at runtime.`);
  }
  return violations;
};

/** Raw line-height ratios, sub-tier control heights and off-scale text sizes are the three scales that drift silently. */
const TEXT_SIZE_TIERS = new Set([
  "12",
  "14",
  "16",
  "20",
  "24",
  "caption",
  "body",
  "title-sm",
  "title-md"
]);

const validateTypographicScale = (filePath: string, text: string, violations: string[]): void => {
  for (const match of text.matchAll(/line-height:\s*([0-9]*\.?[0-9]+)\s*;/g)) {
    violations.push(`${filePath}:${lineNumberAt(text, match.index ?? 0)} uses raw line-height ${match[1]}; use a --lyra-text-line-* ratio token.`);
  }
  for (const match of text.matchAll(/--lyra-control-h-(22|26|30)\b/g)) {
    violations.push(`${filePath}:${lineNumberAt(text, match.index ?? 0)} uses the retired control-height tier ${match[0]}; 24px is the click-target floor and 28/32 are the only compact/default steps.`);
  }
  for (const match of text.matchAll(/--lyra-text-size-([A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)/g)) {
    if (TEXT_SIZE_TIERS.has(match[1] ?? "")) continue;
    violations.push(`${filePath}:${lineNumberAt(text, match.index ?? 0)} uses ${match[0]}; the type scale is 12/14/16/20/24 only (caption/body/title-sm/title-md).`);
  }
  for (const match of text.matchAll(/--lyra-text-ui-xl\b/g)) {
    violations.push(`${filePath}:${lineNumberAt(text, match.index ?? 0)} uses retired token ${match[0]}; the type scale has no ui-xl tier.`);
  }
  for (const match of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = (match[1] ?? "").trim().split("\n").pop() ?? "";
    if (/\.katex\b/.test(selector)) continue;
    const relative = /font-size:\s*([0-9]*\.?[0-9]+)em\s*;/.exec(match[2] ?? "");
    if (relative === null) continue;
    const offset = (match.index ?? 0) + (match[1] ?? "").length + (match[2] ?? "").indexOf(relative[0]);
    violations.push(`${filePath}:${lineNumberAt(text, offset)} sets a relative font-size ${relative[1]}em; use a --lyra-text-size-* tier so text follows the user's font-size setting.`);
  }
};

const DISABLED_SELECTOR = /:(?:disabled|disabled\))|\[(?:aria-)?disabled/;

/** Disabled controls must dim by the one token; anything else is drift. */
const validateDisabledOpacity = (filePath: string, text: string, violations: string[]): void => {
  for (const match of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = (match[1] ?? "").trim().split("\n").pop() ?? "";
    if (!DISABLED_SELECTOR.test(selector)) continue;
    const body = match[2] ?? "";
    const opacity = /opacity:\s*([0-9]*\.?[0-9]+)\s*;/.exec(body);
    if (opacity === null || opacity[1] === "1") continue;
    const offset = (match.index ?? 0) + (match[1] ?? "").length + body.indexOf(opacity[0]);
    violations.push(`${filePath}:${lineNumberAt(text, offset)} sets disabled opacity ${opacity[1]}; use var(--lyra-opacity-disabled).`);
  }
};

/** Literal `ease` keywords and hand-copied bezier curves drift silently while
    identical-looking. Every easing must name a token. */
const validateEasingTokens = (filePath: string, text: string, violations: string[]): void => {
  for (const match of text.matchAll(/(?:transition|animation)[^;]*;/g)) {
    const declaration = match[0];
    if (/(?:^|[\s,])ease(?:-in|-out|-in-out)?(?=[\s,;])/u.test(declaration) === false) continue;
    if (declaration.includes("var(--lyra-ease-")) continue;
    const lineNumber = lineNumberAt(text, match.index ?? 0);
    violations.push(`${filePath}:${lineNumber} uses a literal ease keyword; name it with a var(--lyra-ease-*) token.`);
  }
  for (const match of text.matchAll(/(?:transition|animation)[^;]*cubic-bezier\(/g)) {
    const declaration = text.slice(match.index ?? 0, (match.index ?? 0) + 120);
    if (declaration.includes("var(--lyra-ease-")) continue;
    const lineNumber = lineNumberAt(text, match.index ?? 0);
    violations.push(`${filePath}:${lineNumber} uses a raw cubic-bezier; use a var(--lyra-ease-*) token.`);
  }
};

/** `outline: thin` is a non-token width; focus rings read --lyra-app-focus. */
const validateOutlineLiterals = (filePath: string, text: string, violations: string[]): void => {
  for (const match of text.matchAll(/outline[^;:]*:\s*thin\b/g)) {
    const lineNumber = lineNumberAt(text, match.index ?? 0);
    violations.push(`${filePath}:${lineNumber} uses the outline-thin keyword; use --lyra-stroke-* width tokens.`);
  }
  for (const match of text.matchAll(/outline[^;:]*:\s*(?:--lyra-space-[0-9]+|[0-9]+px)\s+solid\s+var\(--lyra-text-accent\)/g)) {
    const lineNumber = lineNumberAt(text, match.index ?? 0);
    violations.push(`${filePath}:${lineNumber} draws the focus ring with --lyra-text-accent; focus rings use --lyra-app-focus.`);
  }
};

/** Workhorse decorative dimming values (0.72 icon-dim, 0.82 lifted) have tokens;
    re-adding the raw literal is drift. One-off decorative values stay local. */
const WORKHORSE_OPACITY_LITERALS = new Set(["0.72", "0.82"]);
const validateDecorativeOpacityTokens = (filePath: string, text: string, violations: string[]): void => {
  for (const match of text.matchAll(/opacity:\s*(0\.[0-9]+)\s*;/g)) {
    if (!WORKHORSE_OPACITY_LITERALS.has(match[1] ?? "")) continue;
    const lineNumber = lineNumberAt(text, match.index ?? 0);
    violations.push(`${filePath}:${lineNumber} sets opacity ${match[1]}; use var(--lyra-opacity-icon-dim) or var(--lyra-opacity-lifted).`);
  }
};

/** Replace CSS comments with same-length blanks so literal scans skip them
    while line numbers still match the original file. */
const blankCssComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));

export const scanCssText = (filePath: string, text: string): string[] => {
  const violations: string[] = [];
  if (/apps\/desktop\/src\/modules\/workbench\/ai-panel\/lyra-agents\/.*\.css$/.test(normalizePath(filePath))) {
    violations.push(`${filePath}:1 Lyra Agents styles must live in apps/desktop/src/renderer/styles/agents.scss, not inside the module directory.`);
  }
  const rawValueSource = isRawValueSourceFile(filePath);
  // Literal scans (px, colors, em, opacity) run on comment-free text; the
  // typographic/disabled validators read the original so selectors they rely
  // on keep their shape.
  const scanned = blankCssComments(text);
  validateTypographicScale(filePath, scanned, violations);
  validateDisabledOpacity(filePath, scanned, violations);
  validateEasingTokens(filePath, scanned, violations);
  validateOutlineLiterals(filePath, scanned, violations);
  validateDecorativeOpacityTokens(filePath, scanned, violations);

  for (const match of scanned.matchAll(/var\((--lyra-unit-[A-Za-z0-9-]+)/g)) {
    const tokenName = match[1] ?? "";
    if (FOUNDATION_TOKEN_NAMES.has(tokenName)) {
      continue;
    }
    const index = match.index ?? 0;
    const lineNumber = lineNumberAt(scanned, index);
    violations.push(`${filePath}:${lineNumber} references unknown foundation token ${tokenName}`);
  }

  if (!rawValueSource) {
    for (const match of scanned.matchAll(/-?\d+(?:\.\d+)?px\b/g)) {
      const literal = match[0];
      const index = match.index ?? 0;
      const lineNumber = lineNumberAt(scanned, index);
      const line = scanned.split("\n")[lineNumber - 1] ?? "";
      if (isBreakpointLine(line, literal.replace(/^-/, ""))) {
        continue;
      }
      violations.push(`${filePath}:${lineNumber} contains raw length literal ${literal}`);
    }
  }

  if (!rawValueSource) {
    for (const match of scanned.matchAll(/#[0-9A-Fa-f]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)|oklch\([^)]*\)/g)) {
      const index = match.index ?? 0;
      const lineNumber = lineNumberAt(scanned, index);
      violations.push(`${filePath}:${lineNumber} contains raw color literal ${match[0]}`);
    }
  }

  return violations;
};
