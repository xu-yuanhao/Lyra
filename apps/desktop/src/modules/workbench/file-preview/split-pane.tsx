import type { ReactNode } from "react";

import { PanelResizer } from "../ui-primitives";
import type { FilePreviewLayout } from "./kinds";
import { usePreviewSplitResize } from "./use-preview-split-resize";

export const FilePreviewSplit = ({
  layout,
  source,
  preview,
  resizerLabel
}: {
  readonly layout: FilePreviewLayout;
  readonly source: ReactNode;
  readonly preview: ReactNode;
  readonly resizerLabel: string;
}) => {
  const { hostRef, ratio, split, orientation, onResizeMouseDown } = usePreviewSplitResize(layout);
  const showSource = layout !== "preview";
  const showPreview = layout !== "source";

  // ponytail: VS Code markdown preview is a separate webview editor; Zed
  // OpenPreview is a separate pane item. Neither unmounts the source editor
  // widget. Hide the source pane instead of returning a different tree.
  const first = `${Math.round(ratio * 1000) / 10}%`;
  const second = `${Math.round((1 - ratio) * 1000) / 10}%`;
  const style = split
    ? orientation === "vertical"
      ? { gridTemplateColumns: `${first} auto ${second}` }
      : { gridTemplateRows: `${first} auto ${second}` }
    : undefined;

  return (
    <div
      ref={hostRef}
      className={
        split
          ? orientation === "vertical"
            ? "lyra-file-preview-split lyra-file-preview-split-vertical"
            : "lyra-file-preview-split lyra-file-preview-split-horizontal"
          : "lyra-file-preview-fill"
      }
      style={style}
    >
      <div className="lyra-file-preview-pane" hidden={showSource === false}>
        {source}
      </div>
      {split ? (
        <PanelResizer
          orientation={orientation}
          ariaLabel={resizerLabel}
          onMouseDown={onResizeMouseDown}
        />
      ) : null}
      {showPreview ? (
        <div className="lyra-file-preview-pane">{preview}</div>
      ) : null}
    </div>
  );
};
