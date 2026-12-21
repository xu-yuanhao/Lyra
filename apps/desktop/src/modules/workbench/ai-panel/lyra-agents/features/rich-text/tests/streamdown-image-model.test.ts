import { describe, expect, test } from "vitest";

import {
  isLocalFilePath,
  isSafeMarkdownImageSrc,
  rewriteLocalImagePath
} from "../streamdown-image-model";

describe("streamdown-image-model", () => {
  describe("isSafeMarkdownImageSrc", () => {
    test("allows safe protocols, relative paths, Unix paths, and base64 image data URLs", () => {
      expect(isSafeMarkdownImageSrc("https://example.com/a.png")).toBe(true);
      expect(isSafeMarkdownImageSrc("HTTP://example.com/a.png")).toBe(true);
      expect(isSafeMarkdownImageSrc("file:///tmp/shot.png")).toBe(true);
      expect(isSafeMarkdownImageSrc("lyra-file://preview?path=%2Ftmp%2Fa.png")).toBe(true);
      expect(isSafeMarkdownImageSrc("blob:https://example.com/123")).toBe(true);
      expect(isSafeMarkdownImageSrc("./assets/a.png")).toBe(true);
      expect(isSafeMarkdownImageSrc("/tmp/shot.png")).toBe(true);
      expect(isSafeMarkdownImageSrc("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
      expect(isSafeMarkdownImageSrc("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBe(true);
    });

    test("blocks empty, protocol-relative, executable, and non-image data URLs", () => {
      expect(isSafeMarkdownImageSrc("")).toBe(false);
      expect(isSafeMarkdownImageSrc("   ")).toBe(false);
      expect(isSafeMarkdownImageSrc("//evil.example/a.png")).toBe(false);
      expect(isSafeMarkdownImageSrc("javascript:alert(1)")).toBe(false);
      expect(isSafeMarkdownImageSrc("vbscript:msgbox(1)")).toBe(false);
      expect(isSafeMarkdownImageSrc("ftp://example.com/a.png")).toBe(false);
      expect(isSafeMarkdownImageSrc("data:text/html;base64,PHNjcmlwdD4=")).toBe(false);
      expect(isSafeMarkdownImageSrc("data:image/svg+xml,<svg/>")).toBe(false);
    });
  });

  describe("isLocalFilePath", () => {
    test("detects Unix absolute paths, Windows drive paths, and file URLs", () => {
      expect(isLocalFilePath("/tmp/shot.png")).toBe(true);
      expect(isLocalFilePath("C:\\Users\\alice\\shot.png")).toBe(true);
      expect(isLocalFilePath("D:/images/shot.png")).toBe(true);
      expect(isLocalFilePath("file:///Users/alice/shot.png")).toBe(true);
    });

    test("returns false for protocol-relative, relative, and web URLs", () => {
      expect(isLocalFilePath("//cdn.example.com/a.png")).toBe(false);
      expect(isLocalFilePath("images/shot.png")).toBe(false);
      expect(isLocalFilePath("https://example.com/a.png")).toBe(false);
    });
  });

  describe("rewriteLocalImagePath", () => {
    test("rewrites Unix, Windows, and file:// URLs to lyra-file://preview", () => {
      expect(rewriteLocalImagePath("/tmp/shot.png")).toBe(
        "lyra-file://preview?path=%2Ftmp%2Fshot.png"
      );
      expect(rewriteLocalImagePath("C:\\Users\\alice\\shot.png")).toBe(
        `lyra-file://preview?path=${encodeURIComponent("C:\\Users\\alice\\shot.png")}`
      );
      expect(rewriteLocalImagePath("file:///Users/alice/my%20shot.png")).toBe(
        `lyra-file://preview?path=${encodeURIComponent("/Users/alice/my shot.png")}`
      );
    });

    test("leaves remote URLs, relative paths, and malformed file URLs untouched", () => {
      expect(rewriteLocalImagePath("https://example.com/a.png")).toBe("https://example.com/a.png");
      expect(rewriteLocalImagePath("./a.png")).toBe("./a.png");
      expect(rewriteLocalImagePath("file://%zz")).toBe("file://%zz");
    });
  });
});
