import { useEffect, useMemo, useRef, useState } from "react";
import type { AgentProjectSettings } from "../../../shared/agent-projects";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { t } from "../i18n";
import { useProjects } from "./use-projects";

export const useProjectSettings = (desktopApi: LyraDesktopApi | null) => {
  const { projects, loading, error: listError } = useProjects(desktopApi);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AgentProjectSettings | null>(null);
  const [tab, setTab] = useState<"mcp" | "skill">("mcp");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const generation = useRef(0);
  const activeProject = useRef(projectId);
  activeProject.current = projectId;
  const agent = desktopApi?.agent;
  useEffect(() => {
    setDetail(null);
    setError(null);
    setPending(false);
    setQuery("");
    if (!projectId || !agent) return;
    let disposed = false;
    const refresh = async () => {
      const current = ++generation.current;
      try {
        const result = await agent.getProjectSettings({ projectId });
        if (!disposed && current === generation.current) setDetail(result);
      } catch (reason) {
        if (!disposed && current === generation.current) setError(String(reason));
      }
    };
    void refresh();
    const unsubscribe = agent.onEvent((event) => {
      if (event.kind === "projectCapabilitiesChanged") void refresh();
    });
    return () => { disposed = true; generation.current++; unsubscribe(); };
  }, [agent, projectId]);

  const update = async (itemId: string, enabled: boolean | null) => {
    if (!agent || !projectId || pending) return;
    const current = ++generation.current;
    setPending(true);
    setError(null);
    try {
      const result = await agent.setProjectOverride({ projectId, kind: tab, itemId, enabled });
      if (current === generation.current) setDetail(result);
    } catch (reason) {
      if (activeProject.current !== projectId) return;
      setError(String(reason));
      // The switch stays at the server value, including after a failed write.
      const result = await agent.getProjectSettings({ projectId }).catch(() => null);
      if (result && current === generation.current) setDetail(result);
    } finally { if (activeProject.current === projectId) setPending(false); }
  };

  const projectRows = useMemo(() => projects.map((project) => ({
    id: project.id,
    name: project.name,
    description: `${project.path}${project.available ? "" : ` · ${t("settings.projectsUnavailable")}`}`,
    onOpen: () => { setProjectId(project.id); setTab("mcp"); }
  })), [projects]);

  const detailHeader = detail === null ? null : {
    name: detail.project.name,
    description: `${detail.project.path}${detail.project.available ? "" : ` · ${t("settings.projectsUnavailable")}`}`
  };

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const items = (tab === "mcp" ? detail?.mcp : detail?.skills) ?? [];
  const capabilityRows = items
    .filter((item) => `${item.name} ${item.description} ${item.id}`.toLocaleLowerCase().includes(normalizedQuery))
    .map((item) => ({
      id: item.id,
      name: item.name,
      summary: `${item.description}${item.sourceLabel ? ` · ${item.sourceLabel}` : ""}`,
      status: `${t(item.globalEnabled ? "settings.projectsGlobalOn" : "settings.projectsGlobalOff")} · ${t(item.override === null ? "settings.projectsFollowGlobal" : "settings.projectsOverride")}`,
      enabled: item.enabled,
      resetDisabled: pending || item.override === null,
      toggleDisabled: pending,
      onReset: () => { void update(item.id, null); },
      onToggle: (enabled: boolean) => { void update(item.id, enabled); }
    }));

  return {
    projectRows,
    emptyListLabel: t(loading ? "settings.projectsLoading" : "settings.projectsEmpty"),
    projectId,
    detailHeader,
    tab,
    setTab,
    tabSectionLabel: tab === "mcp" ? "MCP" : "Skill",
    query,
    setQuery,
    capabilityRows,
    emptyCapabilitiesLabel: t(detail ? "settings.projectsNoCapabilities" : "settings.projectsLoading"),
    failure: error ?? listError,
    onBack: () => setProjectId(null)
  };
};
