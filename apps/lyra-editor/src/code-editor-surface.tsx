import type { CSSProperties, ReactNode } from "react";

import {
  useCodeDiffRuntime,
  useCodeEditorRuntime,
  type UseCodeDiffRuntimeInput,
  type UseCodeEditorRuntimeInput
} from "./use-code-editor-runtime";

export type EditorCodeSurfaceProps = UseCodeEditorRuntimeInput & {
  readonly style: CSSProperties;
};

export const EditorCodeSurface = ({ style, ...runtimeInput }: EditorCodeSurfaceProps) => {
  const runtime = useCodeEditorRuntime(runtimeInput);
  return (
    <EditorCodeSurfaceView
      value={runtimeInput.value}
      readOnly={runtimeInput.readOnly}
      style={style}
      onChange={runtimeInput.onChange}
      onFocusChange={runtimeInput.onFocusChange}
      {...runtime}
    />
  );
};

const EditorCodeSurfaceView = ({
  containerRef,
  textareaRef,
  runtimeState,
  value,
  readOnly,
  style,
  onChange,
  onFocusChange,
  onFallbackKeyDown,
  updateFallbackSelection
}: Pick<EditorCodeSurfaceProps, "value" | "readOnly" | "style" | "onChange" | "onFocusChange"> &
  ReturnType<typeof useCodeEditorRuntime>) => (
  <>
    <div
      ref={containerRef}
      aria-label="editor-monaco-surface"
      data-lyra-editor-runtime={runtimeState}
      style={{ ...style, display: runtimeState === "fallback" ? "none" : "block" }}
    />
    {runtimeState === "fallback" ? (
      <textarea
        ref={textareaRef}
        aria-label="editor-text-surface"
        value={value}
        readOnly={readOnly}
        spellCheck={false}
        onFocus={() => onFocusChange(true)}
        onBlur={() => onFocusChange(false)}
        onKeyDown={onFallbackKeyDown}
        onSelect={updateFallbackSelection}
        onChange={(event) => onChange(event.target.value)}
        style={style}
      />
    ) : null}
  </>
);

export type EditorDiffSurfaceProps = UseCodeDiffRuntimeInput & {
  readonly style: CSSProperties;
  readonly fallback: ReactNode;
};

export const EditorDiffSurface = ({ style, fallback, ...runtimeInput }: EditorDiffSurfaceProps) => {
  const { containerRef, runtimeState } = useCodeDiffRuntime(runtimeInput);
  if (runtimeState === "fallback") return fallback;
  return (
    <div
      ref={containerRef}
      aria-label="editor-monaco-diff-surface"
      data-lyra-editor-diff-runtime={runtimeState}
      style={style}
    />
  );
};
