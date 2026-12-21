import { useCallback, useState } from "react";
import type { AgentInstalledSkill, AgentSkillStoreEntry } from "../../../shared/desktop-bridge";
import { installSkill, parseSkillInstallInput, resolveDroppedSkillInput } from "./skill-install";
import type { SettingsAiModel } from "./types";

export const useSkillActions = (model: SettingsAiModel, setQuery: (value: string) => void) => {
  const [pendingSkillIds, setPendingSkillIds] = useState<ReadonlySet<string>>(() => new Set());
  const runSkillOperation = useCallback(async (
    pendingId: string,
    operation: () => Promise<void> | void,
  ): Promise<void> => {
    setPendingSkillIds((current) => new Set(current).add(pendingId));
    try {
      await operation();
    } finally {
      setPendingSkillIds((current) => {
        const next = new Set(current);
        next.delete(pendingId);
        return next;
      });
    }
  }, []);

  const installSkillValue = useCallback(async (value: string): Promise<void> => {
    const parsed = parseSkillInstallInput(value);
    if (parsed === null) return;
    setQuery(value);
    await runSkillOperation("input", async () => {
      await installSkill(model, parsed);
      setQuery("");
    });
  }, [
    model,
    runSkillOperation,
  ]);

  const toggleInstalledSkill = useCallback((skill: AgentInstalledSkill, active: boolean): void => {
    void runSkillOperation(`skill:${skill.id}`, async () => {
      if (active) {
        await model.activateAgentSkill?.({ skillId: skill.id });
      } else {
        await model.deactivateAgentSkill?.({ skillId: skill.id });
      }
    });
  }, [model.activateAgentSkill, model.deactivateAgentSkill, runSkillOperation]);

  const uninstallInstalledSkill = useCallback((skill: AgentInstalledSkill): void => {
    void runSkillOperation(`skill:${skill.id}`, async () => {
      await model.uninstallAgentSkill?.({ skillId: skill.id });
    });
  }, [model.uninstallAgentSkill, runSkillOperation]);

  const installStoreSkill = useCallback((entry: AgentSkillStoreEntry): void => {
    void runSkillOperation(`store:${entry.id}`, async () => {
      await model.installAgentSkillFromStore?.({ skillId: entry.id });
    });
  }, [model.installAgentSkillFromStore, runSkillOperation]);

  const installDroppedSkill = (data: DataTransfer): void => {
    const input = resolveDroppedSkillInput(data);
    if (input !== null) void installSkillValue(input);
  };

  return { pendingSkillIds, installSkillValue, installDroppedSkill, toggleInstalledSkill, uninstallInstalledSkill, installStoreSkill };
};
