import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { FilePreviewSplit } from "../split-pane";

describe("FilePreviewSplit", () => {
  test("stops resizing when the layout changes mid-drag", () => {
    const props = { source: "Source", preview: "Preview", resizerLabel: "Resize preview" };
    const { rerender } = render(<FilePreviewSplit {...props} layout="split-vertical" />);
    const separator = screen.getByRole("separator", { name: props.resizerLabel });
    const host = separator.parentElement!;
    fireEvent.mouseDown(separator, { clientX: 0 });
    fireEvent.mouseMove(window, { clientX: 100 });
    expect(host.style.gridTemplateColumns).toBe("82% auto 18%");

    rerender(<FilePreviewSplit {...props} layout="preview" />);
    fireEvent.mouseMove(window, { clientX: -100 });
    rerender(<FilePreviewSplit {...props} layout="split-vertical" />);
    expect(host.style.gridTemplateColumns).toBe("82% auto 18%");
  });

  test("keeps the source node mounted when switching layout to preview-only", () => {
    const source = <div data-testid="source-host" />;
    const preview = <div data-testid="preview-host" />;
    const { rerender } = render(
      <FilePreviewSplit
        layout="source"
        source={source}
        preview={preview}
        resizerLabel="View mode"
      />
    );
    const host = screen.getByTestId("source-host");

    rerender(
      <FilePreviewSplit
        layout="preview"
        source={source}
        preview={preview}
        resizerLabel="View mode"
      />
    );

    expect(screen.getByTestId("source-host")).toBe(host);
    expect(screen.getByTestId("preview-host")).toBeTruthy();
  });
});
