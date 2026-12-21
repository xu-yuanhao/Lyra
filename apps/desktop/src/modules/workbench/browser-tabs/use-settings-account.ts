import { useCallback, useEffect, useMemo, useState } from "react";
import type { AgentUsageDailyBucket, AgentUsageStats, LyraDesktopApi } from "../../../shared/desktop-bridge";
import type { SettingsAccount, SettingsAccountLabels } from "./settings-surface-types";

export type TokenActivityView = "daily" | "weekly" | "cumulative";

const formatCompactNumber = (value: number): string => new Intl.NumberFormat(undefined, {
  notation: "compact",
  maximumFractionDigits: 1
}).format(value);

const formatDuration = (seconds: number, labels: SettingsAccountLabels): string => {
  if (seconds < 60) {
    return `${seconds}${labels.secondUnit}`;
  }
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  if (hours === 0) {
    return `${minutes}${labels.minuteUnit}`;
  }
  return minutes === 0
    ? `${hours}${labels.hourUnit}`
    : `${hours}${labels.hourUnit} ${minutes}${labels.minuteUnit}`;
};

const tokenLevel = (value: number, maximum: number): number => {
  if (value <= 0 || maximum <= 0) {
    return 0;
  }
  return Math.max(1, Math.min(5, Math.ceil((value / maximum) * 5)));
};

const weekGroups = (buckets: readonly AgentUsageDailyBucket[]) => {
  const groups: AgentUsageDailyBucket[][] = [];
  let current: AgentUsageDailyBucket[] = [];
  for (const bucket of buckets) {
    const day = new Date(`${bucket.date}T00:00:00Z`).getUTCDay();
    const mondayIndex = (day + 6) % 7;
    if (mondayIndex === 0 && current.length > 0) {
      groups.push(current);
      current = [];
    }
    current.push(bucket);
  }
  if (current.length > 0) {
    groups.push(current);
  }
  return groups.slice(-52);
};

const toBars = (values: readonly number[]) => {
  const maximum = Math.max(0, ...values);
  return values.map((value, index) => ({
    index,
    heightPercent: maximum === 0 ? 2 : Math.max(2, (value / maximum) * 100),
    title: formatCompactNumber(value)
  }));
};

const buildTokenActivityModel = (stats: AgentUsageStats, labels: SettingsAccountLabels) => {
  const weeks = weekGroups(stats.dailyBuckets);
  const monthFormatter = new Intl.DateTimeFormat(undefined, { month: "short", timeZone: "UTC" });
  const dayFormatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  const monthMarkers: Array<{ readonly key: string; readonly leftPercent: number; readonly label: string }> = [];
  let previousMonth = -1;
  for (const [weekIndex, week] of weeks.entries()) {
    const bucket = week[0];
    if (bucket === undefined) continue;
    const date = new Date(`${bucket.date}T00:00:00Z`);
    const month = date.getUTCMonth();
    if (month !== previousMonth) {
      const label = monthFormatter.format(date);
      monthMarkers.push({
        key: `${weekIndex}-${label}`,
        leftPercent: weeks.length <= 1 ? 0 : (weekIndex / (weeks.length - 1)) * 100,
        label
      });
      previousMonth = month;
    }
  }
  const dailyMaximum = Math.max(0, ...stats.dailyBuckets.map((bucket) => bucket.reportedTokens));
  const leadingBlanks = weeks[0]?.[0] === undefined
    ? 0
    : (new Date(`${weeks[0][0].date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const heatmapCells = weeks.flatMap((week) => week.map((bucket) => {
    const formattedTokens = formatCompactNumber(bucket.reportedTokens);
    const formattedDate = dayFormatter.format(new Date(`${bucket.date}T00:00:00Z`));
    return {
      date: bucket.date,
      level: tokenLevel(bucket.reportedTokens, dailyMaximum),
      ariaLabel: `${bucket.date}: ${formattedTokens} ${labels.reportedTokens}`,
      tooltipText: `${formattedDate} · ${formattedTokens} ${labels.reportedTokens}`
    };
  }));
  const weeklyValues = weeks.map((week) => week.reduce((total, bucket) => total + bucket.reportedTokens, 0));
  const cumulativeValues = weeklyValues.reduce<number[]>((values, value) => {
    values.push(value + (values.at(-1) ?? 0));
    return values;
  }, []);
  return {
    monthMarkers,
    leadingBlanks,
    heatmapCells,
    barsByView: {
      weekly: toBars(weeklyValues),
      cumulative: toBars(cumulativeValues)
    } as const
  };
};

const buildStatsView = (stats: AgentUsageStats, labels: SettingsAccountLabels) => {
  const coveragePercent = stats.coverage.eligibleTurns === 0
    ? 0
    : Math.round((stats.coverage.reportedTurns / stats.coverage.eligibleTurns) * 100);
  const coverageNote = `${labels.coverageDetail
    .replace("{reported}", String(stats.coverage.reportedTurns))
    .replace("{eligible}", String(stats.coverage.eligibleTurns))}${
    stats.coverage.incompleteTurns === 0
      ? ""
      : ` ${labels.incompleteCoverageDetail.replace("{count}", String(stats.coverage.incompleteTurns))}`
  }`;
  return {
    hasActivity: stats.totals.sessions > 0,
    summaryItems: [
      { label: labels.reportedTokens, value: formatCompactNumber(stats.totals.reportedTokens) },
      { label: labels.peakDailyTokens, value: formatCompactNumber(stats.peakDailyTokens) },
      { label: labels.longestTask, value: formatDuration(stats.longestTurnSeconds, labels) },
      { label: labels.currentStreak, value: `${stats.currentStreakDays} ${labels.dayUnit}` },
      { label: labels.longestStreak, value: `${stats.longestStreakDays} ${labels.dayUnit}` }
    ] as const,
    overviewItems: [
      { label: labels.sessions, value: stats.totals.sessions },
      { label: labels.messages, value: stats.totals.messages },
      { label: labels.turns, value: stats.totals.turns },
      { label: labels.activeDays, value: stats.totals.activeDays },
      { label: labels.tokenCoverage, value: `${coveragePercent}%` }
    ] as const,
    coverageNote,
    topModels: stats.topModels,
    activityChart: buildTokenActivityModel(stats, labels)
  };
};

export const useSettingsAccount = (account: SettingsAccount, desktopApi: LyraDesktopApi | null, labels: SettingsAccountLabels) => {
  const [stats, setStats] = useState<AgentUsageStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(account.displayName);
  const [avatarUrl, setAvatarUrl] = useState(account.avatarUrl ?? "");
  const [editError, setEditError] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);

  useEffect(() => {
    setDisplayName(account.displayName);
    setAvatarUrl(account.avatarUrl ?? "");
  }, [account.avatarUrl, account.displayName]);

  const loadStats = useCallback(() => {
    const readUsageStats = desktopApi?.agent?.readUsageStats;
    if (readUsageStats === undefined) {
      setStats(null);
      setStatsError(labels.usageUnavailable);
      setStatsLoading(false);
      return;
    }
    setStatsLoading(true);
    setStatsError(null);
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    void readUsageStats({ timeZone, rangeDays: 365 })
      .then((value) => {
        setStats(value);
        setStatsLoading(false);
      })
      .catch(() => {
        setStats(null);
        setStatsError(labels.usageUnavailable);
        setStatsLoading(false);
      });
  }, [desktopApi?.agent, labels.usageUnavailable]);

  useEffect(() => {
    loadStats();
    const handleVisibility = (): void => {
      if (document.visibilityState === "visible") {
        loadStats();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [loadStats]);

  const handleSaveProfile = async (): Promise<void> => {
    const normalizedName = displayName.trim();
    const normalizedAvatarUrl = avatarUrl.trim();
    if (normalizedName.length < 1 || normalizedName.length > 80) {
      setEditError(labels.invalidName);
      return;
    }
    if (normalizedAvatarUrl.length > 0) {
      try {
        if (new URL(normalizedAvatarUrl).protocol !== "https:") {
          setEditError(labels.invalidAvatarUrl);
          return;
        }
      } catch {
        setEditError(labels.invalidAvatarUrl);
        return;
      }
    }
    if (account.onUpdateProfile === undefined) {
      return;
    }
    setProfileSaving(true);
    setEditError(null);
    try {
      await account.onUpdateProfile({
        displayName: normalizedName,
        avatarUrl: normalizedAvatarUrl
      });
      setEditing(false);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : labels.profileUpdateFailed);
    } finally {
      setProfileSaving(false);
    }
  };

  const handleCancelEdit = useCallback(() => {
    setEditing(false);
    setEditError(null);
    setDisplayName(account.displayName);
    setAvatarUrl(account.avatarUrl ?? "");
  }, [account.avatarUrl, account.displayName]);

  const statsView = useMemo(
    () => (stats === null ? null : buildStatsView(stats, labels)),
    [labels, stats]
  );

  return {
    statsView,
    statsError,
    statsLoading,
    loadStats,
    editing,
    beginEdit: () => setEditing(true),
    displayName,
    setDisplayName,
    avatarUrl,
    setAvatarUrl,
    editError,
    profileSaving,
    handleCancelEdit,
    handleSaveProfile: () => { void handleSaveProfile(); }
  };
};
