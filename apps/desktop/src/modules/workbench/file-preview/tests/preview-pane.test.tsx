import { act, render, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { fileExists } from "../detect-html-preview";
import { FilePreviewPane } from "../preview-pane";

vi.mock("../detect-html-preview", async (importOriginal) => ({
  ...await importOriginal<typeof import("../detect-html-preview")>(),
  fileExists: vi.fn()
}));

describe("FilePreviewPane", () => {
  test("does not display the previous paper's PDF while resolving a new paper", async () => {
    let finishLookup!: (exists: boolean) => void;
    vi.mocked(fileExists).mockResolvedValueOnce(true).mockReturnValueOnce(
      new Promise((resolve) => { finishLookup = resolve; })
    );
    const { container, rerender } = render(
      <FilePreviewPane kind="paper" filePath="/project/first.tex" content="First" />
    );
    await waitFor(() => expect(container.querySelector("iframe"))
      .toHaveAttribute("src", "lyra-file://preview?path=%2Fproject%2Ffirst.pdf"));

    rerender(<FilePreviewPane kind="paper" filePath="/project/second.tex" content="Second" />);
    expect(container.querySelector("iframe")).toBeNull();
    await act(async () => finishLookup(false));
    expect(container.querySelector(".lyra-file-preview-markdown")).toHaveTextContent("Second");
  });

  test("zooms svg previews from the wheel without unmounting the image", () => {
    const { container } = render(
      <FilePreviewPane kind="svg" filePath="/project/logo.svg" content="" />
    );
    const stage = container.querySelector(".lyra-file-preview-image-stage");
    const image = container.querySelector(".lyra-file-preview-image");
    expect(stage).toBeInstanceOf(HTMLDivElement);
    expect(image).toBeInstanceOf(HTMLImageElement);
    expect(image).toHaveStyle({ transform: "translate(0px, 0px) scale(1)" });

    act(() => {
      stage?.dispatchEvent(new WheelEvent("wheel", {
        deltaY: -120,
        bubbles: true,
        cancelable: true
      }));
    });

    expect(image).toHaveStyle({
      transform: `translate(0px, 0px) scale(${Math.exp(0.24)})`
    });
  });

  test("renders markdown through the shared document renderer", () => {
    const { container } = render(
      <FilePreviewPane
        kind="markdown"
        filePath="/project/readme.md"
        content={"# Title\n\n![square](https://example.com/square.png)"}
      />
    );

    expect(container.querySelector(".lyra-agents-streamdown")).not.toBeNull();
    expect(container.querySelector(".lyra-file-preview-markdown")).not.toBeNull();
    expect(container.querySelector(".lyra-agents-side-flow")).toBeNull();
    expect(container.querySelector("img")).not.toBeNull();
  });
});
