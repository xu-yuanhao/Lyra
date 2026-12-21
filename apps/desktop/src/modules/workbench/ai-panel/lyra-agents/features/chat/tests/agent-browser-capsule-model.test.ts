import { describe, expect, test } from "vitest";

import {
  browserCapsuleSiteName,
  isErrorPageTitle,
  siteLabelFromHttpUrl
} from "../agent-browser-capsule-model";

describe("agent-browser-capsule-model", () => {
  describe("isErrorPageTitle", () => {
    test("recognizes English and Chinese error titles regardless of case or whitespace", () => {
      expect(isErrorPageTitle("  404   Not Found ")).toBe(true);
      expect(isErrorPageTitle("500 Internal Server Error")).toBe(true);
      expect(isErrorPageTitle("页面不存在")).toBe(true);
      expect(isErrorPageTitle("服务器错误")).toBe(true);
    });

    test("recognizes status-prefixed titles with punctuation separators", () => {
      expect(isErrorPageTitle("404 - Page Not Found")).toBe(true);
      expect(isErrorPageTitle("502: Bad Gateway")).toBe(true);
      expect(isErrorPageTitle("504 — Gateway Time-out")).toBe(true);
      expect(isErrorPageTitle("401 | Unauthorized")).toBe(true);
    });

    test("does not flag normal page titles", () => {
      expect(isErrorPageTitle("GitHub")).toBe(false);
      expect(isErrorPageTitle("HTTP 404 guide")).toBe(false);
      expect(isErrorPageTitle("")).toBe(false);
    });
  });

  describe("siteLabelFromHttpUrl", () => {
    test("extracts domain label before standard TLDs and strips www, port, path, and query", () => {
      expect(siteLabelFromHttpUrl("https://www.GitHub.com:443/org/repo?tab=1#top")).toBe("github");
      expect(siteLabelFromHttpUrl("https://docs.openai.com/api")).toBe("openai");
    });

    test("recognizes known multi-part public suffixes", () => {
      expect(siteLabelFromHttpUrl("https://www.bbc.co.uk/news")).toBe("bbc");
      expect(siteLabelFromHttpUrl("https://shop.example.com.cn/items")).toBe("example");
      expect(siteLabelFromHttpUrl("https://sub.service.co.jp")).toBe("service");
    });

    test("handles single-label hosts and rejects non-http URLs", () => {
      expect(siteLabelFromHttpUrl("http://localhost:5173/app")).toBe("localhost");
      expect(siteLabelFromHttpUrl("about:blank")).toBeUndefined();
      expect(siteLabelFromHttpUrl("file:///tmp/index.html")).toBeUndefined();
      expect(siteLabelFromHttpUrl("")).toBeUndefined();
    });
  });

  describe("browserCapsuleSiteName", () => {
    test("returns trimmed title when valid", () => {
      expect(
        browserCapsuleSiteName({ title: "  Lyra Docs  ", url: "https://lyra.ltd/docs" })
      ).toBe("Lyra Docs");
    });

    test("falls back to URL site label for blank, placeholder, or error titles", () => {
      expect(
        browserCapsuleSiteName({ title: "about:blank", url: "https://news.ycombinator.com" })
      ).toBe("ycombinator");
      expect(
        browserCapsuleSiteName({ title: "Lyra Lumen", url: "https://example.co.uk/home" })
      ).toBe("example");
      expect(
        browserCapsuleSiteName({ title: "404 - Not Found", url: "https://docs.python.org/missing" })
      ).toBe("python");
      expect(
        browserCapsuleSiteName({ title: "   ", url: "http://localhost:3000" })
      ).toBe("localhost");
    });

    test("falls back to Browser when neither title nor URL yields a name", () => {
      expect(browserCapsuleSiteName(undefined)).toBe("Browser");
      expect(browserCapsuleSiteName({ title: "500", url: "about:blank" })).toBe("Browser");
    });
  });
});
