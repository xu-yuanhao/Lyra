import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import night from "shiki/themes/github-dark.mjs";
import day from "shiki/themes/github-light.mjs";

export function editorTheme(dark: boolean) {
  const panel = {
    backgroundColor: "var(--popover)",
    color: "var(--popover-foreground)",
    borderColor: "var(--border)",
  };
  return [
    EditorView.theme(
      {
        "&": {
          backgroundColor: "var(--background)",
          color: "var(--foreground)",
          fontSize: "var(--text-sm)",
        },
        "&.cm-focused": { outline: "none" },
        ".cm-scroller": {
          fontFamily: "var(--font-mono)",
          lineHeight: "1.5",
          overflow: "visible",
        },
        ".cm-content": { caretColor: "var(--foreground)", minWidth: "0" },
        ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--foreground)" },
        ".cm-gutters": {
          backgroundColor: "var(--background)",
          color: "var(--muted-foreground)",
          border: "none",
        },
        ".cm-activeLine, .cm-activeLineGutter": {
          backgroundColor: "var(--muted)",
        },
        ".cm-activeLineGutter": { color: "var(--foreground)" },
        "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
          {
            backgroundColor:
              "color-mix(in oklab, var(--primary) 30%, transparent)",
          },
        ".cm-selectionMatch, .cm-searchMatch, .cm-matchingBracket": {
          backgroundColor: "var(--accent)",
          color: "var(--accent-foreground)",
        },
        ".cm-panels, .cm-tooltip, .cm-foldPlaceholder": panel,
        ".cm-button, .cm-textfield": {
          ...panel,
          backgroundImage: "none",
          borderRadius: "var(--radius)",
        },
        ".cm-tooltip-autocomplete ul li[aria-selected]": {
          backgroundColor: "var(--primary)",
          color: "var(--primary-foreground)",
        },
      },
      { dark },
    ),
    syntaxHighlighting(sourceTheme(dark)),
  ];
}

function makeTheme(dark:boolean){
  const palette = dark ? night : day;
  const color = (scope: string) =>
    (palette.tokenColors ?? palette.settings)?.find((rule) =>
      [rule.scope].flat().includes(scope),
    )?.settings.foreground ?? "var(--foreground)";
  return HighlightStyle.define([
        { tag: t.comment, color: color("comment") },
        { tag: [t.keyword, t.operator, t.modifier], color: color("keyword") },
        {
          tag: [t.string, t.regexp, t.character, t.link],
          color: color("string"),
        },
        {
          tag: [
            t.number,
            t.bool,
            t.null,
            t.constant(t.name),
            t.propertyName,
            t.atom,
          ],
          color: color("constant"),
        },
        {
          tag: [
            t.className,
            t.typeName,
            t.function(t.variableName),
            t.function(t.propertyName),
          ],
          color: color("entity"),
        },
        { tag: t.tagName, color: color("entity.name.tag") },
        { tag: t.heading, fontWeight: "bold" },
        { tag: t.emphasis, fontStyle: "italic" },
        { tag: t.strong, fontWeight: "bold" },
        { tag: t.invalid, color: "var(--destructive)" },
      ]);
}
const themes=[makeTheme(false),makeTheme(true)];
export function sourceTheme(dark:boolean){return themes[Number(dark)]}
