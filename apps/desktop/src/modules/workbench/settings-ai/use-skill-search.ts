import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentInstalledSkill, AgentSkillStoreEntry } from "../../../shared/desktop-bridge";
import type { SettingsAiModel } from "./types";
import { fuzzyScore } from "./use-settings-ai-mcp-view-model";

const SKILL_PAGE_SIZE = 24;

const skillSearchText = (skill: AgentInstalledSkill | AgentSkillStoreEntry): string =>
  [
    skill.id,
    skill.name,
    skill.version ?? "",
    skill.description ?? "",
    "sourceRegistry" in skill ? skill.sourceRegistry ?? "" : "",
    ...(skill.permissions ?? []),
    ...(skill.toolPaths ?? []),
  ].join(" ").toLocaleLowerCase();

const compareSkillName = (
  left: AgentInstalledSkill | AgentSkillStoreEntry,
  right: AgentInstalledSkill | AgentSkillStoreEntry,
): number => left.name.localeCompare(right.name);

const filterAndSortSkills = <T extends AgentInstalledSkill | AgentSkillStoreEntry>(
  skills: readonly T[],
  query: string,
): T[] => {
  if (query.length === 0) return [...skills];
  return skills
    .map((skill) => ({ skill, score: fuzzyScore(skillSearchText(skill), query) }))
    .filter((entry) => entry.score > Number.NEGATIVE_INFINITY)
    .sort((left, right) => right.score - left.score || compareSkillName(left.skill, right.skill))
    .map((entry) => entry.skill);
};

const installedStoreSkillIds = (skills: readonly AgentInstalledSkill[]): ReadonlySet<string> =>
  new Set(skills.flatMap((skill) => {
    if (skill.source.kind === "store") {
      return [skill.id, skill.source.skillId];
    }
    return [skill.id];
  }));

const shouldRefreshSkillSearch = (query: string): boolean => {
  const input = query.trim();
  if (input.length === 0) return true;
  if (input.length < 2) return false;
  return !(
    input.startsWith("/") ||
    input.startsWith("./") ||
    input.startsWith("../") ||
    input.startsWith("file:") ||
    input.startsWith("git@") ||
    /^https?:\/\//iu.test(input)
  );
};

export const useSkillSearch = (model: SettingsAiModel, query: string) => {
  const [visibleSkillLimit, setVisibleSkillLimit] = useState(SKILL_PAGE_SIZE);
  const [isSearchingSkills, setIsSearchingSkills] = useState(false);
  const [isLoadingMoreSkills, setIsLoadingMoreSkills] = useState(false);

  const searchSequenceRef = useRef(0);
  const catalog = model.agentSkillCatalog ?? null;
  const skills = catalog?.skills ?? [];
  const store = catalog?.store ?? null;
  const installedSkillIds = useMemo(() => installedStoreSkillIds(skills), [skills]);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const refreshSkillStore = model.refreshAgentSkillStore;
  useEffect(() => {
    setVisibleSkillLimit(SKILL_PAGE_SIZE);
    if (!shouldRefreshSkillSearch(query) || refreshSkillStore === undefined) {
      setIsSearchingSkills(false);
      return;
    }
    const sequence = searchSequenceRef.current + 1;
    searchSequenceRef.current = sequence;
    setIsSearchingSkills(true);
    const timer = window.setTimeout(() => {
      void refreshSkillStore({ query: query.trim(), offset: 0, append: false })
        .finally(() => {
          if (searchSequenceRef.current === sequence) {
            setIsSearchingSkills(false);
          }
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, refreshSkillStore]);

  const filteredSkills = filterAndSortSkills(skills, normalizedQuery);
  const storeSkills = store?.index?.skills ?? [];
  const filteredStoreSkills = filterAndSortSkills(storeSkills, normalizedQuery);
  const allVisibleStoreSkills = filteredStoreSkills.filter((entry) => !installedSkillIds.has(entry.id));
  const visibleStoreSkills = allVisibleStoreSkills.slice(0, visibleSkillLimit);
  const hasVisibleSkills = filteredSkills.length > 0 || visibleStoreSkills.length > 0;
  const hasMoreLocalStoreSkills = allVisibleStoreSkills.length > visibleStoreSkills.length;
  const hasMoreRemoteStoreSkills = store?.index?.hasMore === true;

  const loadMoreSkills = useCallback(async (): Promise<void> => {
    if (isLoadingMoreSkills) return;
    if (hasMoreLocalStoreSkills) {
      setVisibleSkillLimit((current) => current + SKILL_PAGE_SIZE);
      return;
    }
    if (!hasMoreRemoteStoreSkills || refreshSkillStore === undefined || !shouldRefreshSkillSearch(query)) {
      return;
    }
    setIsLoadingMoreSkills(true);
    try {
      await refreshSkillStore({
        query: query.trim(),
        offset: storeSkills.length,
        append: true,
      });
    } finally {
      setIsLoadingMoreSkills(false);
    }
  }, [
    hasMoreLocalStoreSkills,
    hasMoreRemoteStoreSkills,
    isLoadingMoreSkills,
    query,
    refreshSkillStore,
    storeSkills.length,
  ]);

  const loadMoreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = loadMoreRef.current;
    if (target === null || !hasVisibleSkills || (!hasMoreLocalStoreSkills && !hasMoreRemoteStoreSkills)) {
      return;
    }
    if (typeof window.IntersectionObserver !== "function") {
      return;
    }
    const observer = new window.IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        void loadMoreSkills();
      }
    }, { rootMargin: "160px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMoreLocalStoreSkills, hasMoreRemoteStoreSkills, hasVisibleSkills, loadMoreSkills]);

  return { loadMoreRef, store, filteredSkills, visibleStoreSkills, hasVisibleSkills, hasMoreLocalStoreSkills, hasMoreRemoteStoreSkills, isSearchingSkills, isLoadingMoreSkills };
};
