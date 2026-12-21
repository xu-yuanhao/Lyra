import { describe, expect, test } from "vitest";

import {
  getProviderInitials,
  isCustomProvider,
  resolveAgentProviderBrandId,
  resolveBrandLuma,
  resolveSpecialBrand
} from "./agent-provider-brand-icon-model";

describe("agent-provider-brand-icon-model", () => {
  describe("resolveAgentProviderBrandId", () => {
    test("matches English and normalized punctuation aliases", () => {
      expect(resolveAgentProviderBrandId({ modelId: "gpt-4o-mini" })).toBe("openai");
      expect(resolveAgentProviderBrandId({ provider: "LM-Studio" })).toBe("lmstudio");
      expect(resolveAgentProviderBrandId({ routeId: "deep_seek_v3" })).toBe("deepseek");
      expect(resolveAgentProviderBrandId({ modelId: "grok-3" })).toBe("xai");
    });

    test("matches Chinese provider names and preserves matcher priority", () => {
      expect(resolveAgentProviderBrandId({ label: "阿里云百炼" })).toBe("alibaba");
      expect(resolveAgentProviderBrandId({ label: "月之暗面 Kimi" })).toBe("moonshot");
      expect(resolveAgentProviderBrandId({ label: "火山引擎豆包" })).toBe("doubao");
      expect(resolveAgentProviderBrandId({ label: "智谱 GLM" })).toBe("zhipu");
    });

    test("requires short keywords like yi to match as whole tokens", () => {
      expect(resolveAgentProviderBrandId({ provider: "yi" })).toBe("yi");
      expect(resolveAgentProviderBrandId({ label: "01.ai" })).toBe("yi");
      expect(resolveAgentProviderBrandId({ label: "bai-custom" })).toBeNull();
      expect(resolveAgentProviderBrandId({ label: "Local Tools", modelId: "private-model" })).toBeNull();
    });
  });

  describe("resolveSpecialBrand", () => {
    test("identifies opencode and Xiaomi MiMo routes", () => {
      expect(resolveSpecialBrand({ providerId: "opencode_zen" })).toBe("opencode");
      expect(resolveSpecialBrand({ label: "小米 MiMo" })).toBe("mimo");
      expect(resolveSpecialBrand({ provider: "openai" })).toBeNull();
    });
  });

  describe("isCustomProvider", () => {
    test("checks provider, providerId, and routeId case-insensitively", () => {
      expect(isCustomProvider({ providerId: "custom_endpoint" })).toBe(true);
      expect(isCustomProvider({ routeId: "My-Custom-Route" })).toBe(true);
      expect(isCustomProvider({ provider: "openai", providerId: "openai" })).toBe(false);
    });
  });

  describe("getProviderInitials", () => {
    test("formats ASCII words, CJK labels, and empty fallback", () => {
      expect(getProviderInitials("Local Tools")).toBe("LT");
      expect(getProviderInitials("Custom")).toBe("C");
      expect(getProviderInitials("零一万物")).toBe("零一");
      expect(getProviderInitials("   ")).toBe("AI");
      expect(getProviderInitials(undefined)).toBe("AI");
    });
  });

  describe("resolveBrandLuma", () => {
    test("classifies 3-digit and 6-digit hex colors and rejects invalid values", () => {
      expect(resolveBrandLuma("#000")).toBe("dark");
      expect(resolveBrandLuma("#fff")).toBe("light");
      expect(resolveBrandLuma("#1a2b3c")).toBe("dark");
      expect(resolveBrandLuma("#f0f4f8")).toBe("light");
      expect(resolveBrandLuma("rgb(0, 0, 0)")).toBe("unknown");
      expect(resolveBrandLuma(undefined)).toBe("unknown");
    });
  });
});
