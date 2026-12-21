import { describe, expect, test } from "vitest";

import type { ModelOption } from "../../../core/types";
import {
  composerModelTriggerLabel,
  groupComposerModelsByProvider
} from "../composer-model";

const modelOption = (overrides: Partial<ModelOption>): ModelOption => ({
  id: "test:model",
  label: "test/model",
  model: "model",
  available: true,
  enabled: true,
  ...overrides
});

describe("composer-model", () => {
  describe("composerModelTriggerLabel", () => {
    test("strips provider, providerId, providerKey, or qualified model prefix", () => {
      expect(
        composerModelTriggerLabel(modelOption({
          model: "gpt-4o",
          label: "OpenAI/gpt-4o",
          provider: "OpenAI"
        }))
      ).toBe("gpt-4o");

      expect(
        composerModelTriggerLabel(modelOption({
          model: "beam-free",
          label: "route-a/beam-free",
          providerKey: "route-a"
        }))
      ).toBe("beam-free");

      expect(
        composerModelTriggerLabel(modelOption({
          model: "opencode-zen-free/beam-free",
          label: "opencode-zen-free/beam-free",
          providerId: "opencode"
        }))
      ).toBe("beam-free");
    });

    test("falls back to bare model suffix or keeps full label", () => {
      expect(
        composerModelTriggerLabel(modelOption({
          model: "claude-sonnet-4",
          label: "custom-display/claude-sonnet-4",
          providerId: "anthropic"
        }))
      ).toBe("claude-sonnet-4");

      expect(
        composerModelTriggerLabel(modelOption({
          model: "gpt-4o",
          label: "GPT 4o/mini",
          providerId: "openai"
        }))
      ).toBe("GPT 4o/mini");
    });
  });

  describe("groupComposerModelsByProvider", () => {
    test("groups models by providerKey > providerId > provider > id preserving insertion order", () => {
      const models: ModelOption[] = [
        modelOption({ id: "m1", model: "gpt-4o", providerKey: "acct-1", providerId: "openai", provider: "OpenAI" }),
        modelOption({ id: "m2", model: "claude-sonnet", providerId: "anthropic", provider: "Anthropic" }),
        modelOption({ id: "m3", model: "o3", providerKey: "acct-1", providerId: "openai", provider: "OpenAI" }),
        modelOption({ id: "m4", model: "gpt-4o-mini", providerKey: "acct-2", providerId: "openai" }),
        modelOption({ id: "m5", model: "local-only" })
      ];
      const options = models.map((m) => m.id);

      expect(groupComposerModelsByProvider(models, options)).toEqual([
        { label: "OpenAI", options: ["m1", "m3"] },
        { label: "Anthropic", options: ["m2"] },
        { label: "openai", options: ["m4"] },
        { label: "m5", options: ["m5"] }
      ]);
    });

    test("skips models without a matching option and handles empty input", () => {
      const models: ModelOption[] = [
        modelOption({ id: "m1", provider: "OpenAI" }),
        modelOption({ id: "m2", provider: "Anthropic" })
      ];

      expect(groupComposerModelsByProvider(models, ["m1"])).toEqual([
        { label: "OpenAI", options: ["m1"] }
      ]);
      expect(groupComposerModelsByProvider([], [])).toEqual([]);
    });
  });
});
