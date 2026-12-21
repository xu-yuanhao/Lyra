import type { CSSProperties } from "react";
import { createFirstPartyAppModule, LyraAppState, type FirstPartySurfaceProps } from "@lyra/first-party-app-kit";
import { EditorCodeSurface, EditorDiffSurface } from "./code-editor-surface";
import { editorCommandHandlers, useEditor } from "./use-editor";

export { parseEditorModuleState, parseEditorCompletionItems, type EditorModuleState } from "./use-editor";

const codeStyle: CSSProperties = {
  margin: 0,
  padding: 14,
  minWidth: 0,
  minHeight: 0,
  overflow: "auto",
  whiteSpace: "pre",
  tabSize: 2,
  color: "var(--lyra-text-primary)",
  background: "var(--lyra-app-panel-bg)",
  fontFamily: "var(--lyra-font-mono)",
  fontSize: 13,
  lineHeight: "20px"
};

const EditorSurface = (props: FirstPartySurfaceProps) => {
  const model = useEditor(props);
  return <EditorView {...model} />;
};

const EditorView = ({ bodyState, labels, showDiff, toolbar, footer, content, presentation, instanceId, restoredSelection, updateContent, updateSelection, save, provideCompletions, onFocusChange }: ReturnType<typeof useEditor>) => {
  const body = () => {
    if (bodyState.kind === "error") {
      return (
        <LyraAppState
          kind="error"
          title={bodyState.message}
          actionLabel={labels.retry}
          onAction={() => void bodyState.retry()}
        />
      );
    }
    if (bodyState.kind === "loading") {
      return <LyraAppState kind="loading" title={labels.loading} />;
    }
    const { originalContent, languageId, readOnly } = bodyState;
    if (showDiff) {
      const fallback = (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", minWidth: 0, minHeight: 0 }}>
          <section style={{ display: "grid", gridTemplateRows: "auto minmax(0, 1fr)", minWidth: 0, minHeight: 0, borderRight: "var(--lyra-stroke-thin) solid var(--lyra-app-border)" }}>
            <strong style={{ padding: "7px 12px", fontSize: 12 }}>{labels.original}</strong>
            <pre style={codeStyle}>{originalContent}</pre>
          </section>
          <section style={{ display: "grid", gridTemplateRows: "auto minmax(0, 1fr)", minWidth: 0, minHeight: 0 }}>
            <strong style={{ padding: "7px 12px", fontSize: 12 }}>{labels.current}</strong>
            <pre style={codeStyle}>{content}</pre>
          </section>
        </div>
      );
      return (
        <EditorDiffSurface
          resourceId={`lyra.editor@${__LYRA_APP_VERSION__}:${instanceId}:diff`}
          original={originalContent}
          modified={content}
          languageId={languageId}
          presentation={presentation}
          fallback={fallback}
          style={{ width: "100%", height: "100%", minWidth: 0, minHeight: 0 }}
        />
      );
    }
    return (
      <EditorCodeSurface
        resourceId={`lyra.editor@${__LYRA_APP_VERSION__}:${instanceId}`}
        value={content}
        readOnly={readOnly}
        languageId={languageId}
        selection={restoredSelection}
        presentation={presentation}
        onChange={updateContent}
        onSelectionChange={updateSelection}
        onSave={save}
        onFocusChange={onFocusChange}
        provideCompletions={provideCompletions}
        style={{
          ...codeStyle,
          width: "100%",
          height: "100%",
          border: 0,
          resize: "none",
          outline: "none",
          boxSizing: "border-box"
        }}
      />
    );
  };

  return (
    <section
      className="lyra-app-module"
      data-lyra-component="lyra.editor"
      aria-label="file-editor-surface"
      style={{ display: "grid", gridTemplateRows: "auto minmax(0, 1fr) auto" }}
    >
      <header className="lyra-app-module-toolbar">
        <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {toolbar.title}
        </strong>
        <small className="lyra-app-module-muted">{toolbar.statusMessage}</small>
        <span style={{ flex: 1 }} />
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" disabled={toolbar.diffDisabled} onClick={toolbar.toggleDiff}>
          {toolbar.diffLabel}
        </button>
        <button
          className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
          disabled={toolbar.saveDisabled}
          onClick={() => void save()}
        >
          {labels.save}
        </button>
      </header>
      {body()}
      <footer className="lyra-app-module-footer">
        <span>{footer.filePath}</span>
        <span>{footer.details}</span>
      </footer>
    </section>
  );
};

export const lyraAppModule = createFirstPartyAppModule({
  componentId: "lyra.editor",
  version: __LYRA_APP_VERSION__,
  contributions: {
    commands: [
      { id: "lyra.editor.save", title: "Save active editor" },
      { id: "lyra.editor.reload", title: "Reload active editor" }
    ],
    status: [
      { id: "lyra.editor.status", title: "Editor" }
    ]
  },
  commandHandlers: editorCommandHandlers,
  surfaces: {
    "file-editor": {
      title: "Editor",
      description: "Edit workspace files with persisted dirty state and change review.",
      component: EditorSurface
    }
  }
});

export default lyraAppModule;
