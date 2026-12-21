import { useEffect, useMemo, useState } from "react";
import type { AgentImportDetection, AgentImportPreferences, AgentImportSource, AgentImportSourceId } from "../../../shared/agent";
import type { BrowserImportProfile, BrowserImportResult } from "../../../shared/browser-import";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";

type ImportSummaryLabels = Readonly<Record<
  "needsAttention" | "noContent" | "skills" | "mcp" | "detect" | "sync" | "synced" | "loading", string
>>;
type BrowserSummaryLabels = Readonly<Record<
  "cookies" | "sites" | "browserIssueKeyring" | "browserIssueAppBound" | "browserIssueGeneric", string
>>;

const browserImportSummary = (result: BrowserImportResult | undefined, labels: BrowserSummaryLabels): string | undefined => {
  if (result === undefined) return undefined;
  const counts = `${result.cookies.imported} ${labels.cookies} · ${result.localStorage.originsImported} ${labels.sites}`;
  if (result.issue === "system_keyring_unavailable") return `${counts} · ${labels.browserIssueKeyring}`;
  if (result.issue === "windows_app_bound_unsupported") return `${counts} · ${labels.browserIssueAppBound}`;
  if (result.issue === undefined) return counts;
  return `${counts} · ${labels.browserIssueGeneric}`;
};

const sourceDescription = (detection: AgentImportDetection | undefined, labels: ImportSummaryLabels): string | undefined => {
  if (detection === undefined) return undefined;
  if (detection.candidates.length === 0) {
    return detection.diagnostics.length > 0 ? labels.needsAttention : labels.noContent;
  }
  const pending = (detection.counts.pending ?? 0) + (detection.counts.update ?? 0);
  if ((detection.counts.conflict ?? 0) > 0 && pending === 0) return labels.needsAttention;
  const skills = detection.candidates.filter((item) => item.kind === "skill").length;
  const mcp = detection.candidates.filter((item) => item.kind === "mcp").length;
  return `${skills} ${labels.skills} · ${mcp} ${labels.mcp}`;
};

const emptyPreferences = (): AgentImportPreferences => ({
  sources: {
    claude: { skills: true, mcp: true },
    cursor: { skills: true, mcp: true },
    codex: { skills: true, mcp: true },
    opencode: { skills: true, mcp: true },
    zed: { skills: true, mcp: true }
  }
});

export const actionState = (
  detection: AgentImportDetection | undefined
): "detect" | "sync" | "synced" | "attention" | "empty" => {
  if (detection === undefined) return "detect";
  if (detection.candidates.length === 0 && detection.diagnostics.length > 0) return "attention";
  if (detection.candidates.length === 0) return "empty";
  if ((detection.counts.pending ?? 0) + (detection.counts.update ?? 0) > 0) return "sync";
  if ((detection.counts.conflict ?? 0) > 0 || detection.diagnostics.length > 0) return "attention";
  return "synced";
};

export const useBrowserImport = (browserImport: LyraDesktopApi["browserImport"] | undefined, labels: BrowserSummaryLabels) => {
  const [profiles, setProfiles] = useState<readonly BrowserImportProfile[] | null>(null);
  const [pendingProfileId, setPendingProfileId] = useState<string | null>(null);
  const [results, setResults] = useState<Readonly<Record<string, BrowserImportResult>>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!browserImport) return;
    let cancelled = false;
    void browserImport.listProfiles()
      .then((response) => {
        if (!cancelled) setProfiles(response.profiles);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setProfiles([]);
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      });
    return () => { cancelled = true; };
  }, [browserImport]);

  const handleImport = async (profile: BrowserImportProfile): Promise<void> => {
    if (!browserImport || pendingProfileId !== null) return;
    setPendingProfileId(profile.id);
    setError(null);
    try {
      const result = await browserImport.run({ profileId: profile.id });
      setResults((value) => ({ ...value, [profile.id]: result }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setPendingProfileId(null);
    }
  };

  return browserImport ? {
    rows: profiles?.map((profile) => ({
      profile,
      description: browserImportSummary(results[profile.id], labels),
      pending: pendingProfileId === profile.id,
      disabled: pendingProfileId !== null,
      onImport: () => void handleImport(profile)
    })) ?? null,
    error
  } : null;
};

export const useAgentImport = (agent: LyraDesktopApi["agent"] | undefined, labels: ImportSummaryLabels) => {
  const [sources, setSources] = useState<readonly AgentImportSource[]>([]);
  const [preferences, setPreferences] = useState<AgentImportPreferences>(emptyPreferences);
  const [detections, setDetections] = useState<Partial<Record<AgentImportSourceId, AgentImportDetection>>>({});
  const [selectedSourceId, setSelectedSourceId] = useState<AgentImportSourceId | null>(null);
  const [pendingSourceId, setPendingSourceId] = useState<AgentImportSourceId | null>(null);
  const [error, setError] = useState<string | null>(null);
  const selectedSource = useMemo(
    () => sources.find((source) => source.id === selectedSourceId) ?? null,
    [selectedSourceId, sources]
  );

  useEffect(() => {
    if (agent === undefined) return;
    let cancelled = false;
    void Promise.all([agent.listImportSources(), agent.getImportPreferences()])
      .then(([sourceResponse, preferenceResponse]) => {
        if (cancelled) return;
        setSources(sourceResponse.sources);
        setPreferences(preferenceResponse);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => { cancelled = true; };
  }, [agent]);

  const updatePreferences = async (request: Parameters<NonNullable<typeof agent>["setImportPreferences"]>[0]) => {
    if (agent === undefined) return;
    const next = await agent.setImportPreferences(request);
    setPreferences(next);
    setDetections({});
  };

  const handleAction = async (source: AgentImportSource): Promise<void> => {
    if (agent === undefined || pendingSourceId !== null) return;
    setPendingSourceId(source.id);
    setError(null);
    try {
      const current = detections[source.id];
      if (actionState(current) === "sync" && current !== undefined) {
        const result = await agent.syncImport({ detectionId: current.detectionId });
        const failures = result.results.filter((item) => item.status === "failed");
        if (failures.length > 0) {
          setError(failures.map((item) => `${item.targetId}: ${item.message ?? labels.needsAttention}`).join("\n"));
        }
      }
      const detection = await agent.detectImport({
        sourceId: source.id
      });
      setDetections((value) => ({ ...value, [source.id]: detection }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setPendingSourceId(null);
    }
  };

  const selectedPreferences = selectedSource === null ? null : {
    skills: preferences.sources[selectedSource.id]?.skills ?? true,
    mcp: preferences.sources[selectedSource.id]?.mcp ?? true,
    setSkills: (skills: boolean) => updatePreferences({ sourceId: selectedSource.id, skills }),
    setMcp: (mcp: boolean) => updatePreferences({ sourceId: selectedSource.id, mcp })
  };

  const selectedDetection = selectedSource === null ? undefined : detections[selectedSource.id];
  const describeCandidates = (kind: "skill" | "mcp") => selectedDetection?.candidates
    .filter((item) => item.kind === kind)
    .map((item) => `${item.sourceItemId} · ${item.projectRoot ?? item.sourcePath} · ${item.status}`)
    .join("\n");

  return agent ? {
    sources: sources.map((source) => {
      const detection = detections[source.id];
      const state = actionState(detection);
      return {
        source,
        onSelect: () => setSelectedSourceId(source.id),
        description: sourceDescription(detection, labels),
        action: state === "empty" ? null : {
          label: pendingSourceId === source.id ? labels.loading : labels[state === "attention" ? "needsAttention" : state],
          primary: state === "sync",
          disabled: pendingSourceId !== null || state === "synced" || state === "attention",
          onClick: () => void handleAction(source)
        }
      };
    }),
    detail: selectedSource === null || selectedPreferences === null ? null : {
      title: selectedSource.label,
      skillsDescription: describeCandidates("skill"),
      mcpDescription: describeCandidates("mcp"),
      preferences: selectedPreferences,
      onBack: () => setSelectedSourceId(null)
    },
    error
  } : null;
};

export const useImportSettings = (desktopApi: LyraDesktopApi | null, labels: ImportSummaryLabels & BrowserSummaryLabels) => ({
  model: useAgentImport(desktopApi?.agent, labels),
  browser: useBrowserImport(desktopApi?.browserImport, labels)
});
