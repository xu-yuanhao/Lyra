import { useEffect, useState } from "react";
import type { DownloadManagerSettings, DownloadManagerUpdateSettingsRequest } from "../../../shared/download-manager";
import type { LyraDesktopApi } from "../../../shared/desktop-bridge";

const parseNonNegativeInt = (value: string, fallback: number): number => {
  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

export const useDownloadSettings = (desktopApi: LyraDesktopApi | null, onChooseDirectory: () => Promise<string | null>) => {
  const downloads = desktopApi?.downloads;
  const [settings, setSettings] = useState<DownloadManagerSettings | null>(null);
  const [proxyUrlDraft, setProxyUrlDraft] = useState("");
  const [seedTimeDraft, setSeedTimeDraft] = useState("0");
  const [trackersDraft, setTrackersDraft] = useState("");

  useEffect(() => {
    if (downloads === undefined) {
      return;
    }
    let cancelled = false;
    downloads.readSettings()
      .then((next) => {
        if (cancelled) {
          return;
        }
        setSettings(next);
        setProxyUrlDraft(next.proxy.url ?? "");
        setSeedTimeDraft(String(next.bt.seedTimeMinutes));
        setTrackersDraft(next.bt.trackerUrls.join("\n"));
      })
      .catch(() => {
        if (!cancelled) {
          setSettings(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [downloads]);

  if (downloads === undefined) return null;

  const update = async (request: DownloadManagerUpdateSettingsRequest): Promise<void> => {
    const next = await downloads.updateSettings(request);
    setSettings(next);
    setProxyUrlDraft(next.proxy.url ?? "");
    setSeedTimeDraft(String(next.bt.seedTimeMinutes));
    setTrackersDraft(next.bt.trackerUrls.join("\n"));
  };

  if (settings === null) return null;

  const chooseDefaultDirectory = (): void => {
    void onChooseDirectory()
      .then((path) => {
        if (path !== null && path !== (settings.defaultDirectory ?? "")) {
          void update({ defaultDirectory: path });
        }
      })
      .catch(() => undefined);
  };

  const commitProxyUrl = (): void => {
    const trimmed = proxyUrlDraft.trim();
    if (trimmed !== (settings.proxy.url ?? "")) {
      void update({ proxy: { ...settings.proxy, url: trimmed.length === 0 ? undefined : trimmed } });
    }
  };

  const commitSeedTime = (): void => {
    const next = parseNonNegativeInt(seedTimeDraft, settings.bt.seedTimeMinutes);
    if (next !== settings.bt.seedTimeMinutes) {
      void update({ bt: { ...settings.bt, seedTimeMinutes: next } });
    }
  };

  const commitTrackers = (): void => {
    const urls = trackersDraft
      .split(/\r?\n/u)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (urls.join("\n") !== settings.bt.trackerUrls.join("\n")) {
      void update({ bt: { ...settings.bt, trackerUrls: urls } });
    }
  };

  const changeProxyMode = (mode: DownloadManagerSettings["proxy"]["mode"]): void => {
    if (mode !== settings.proxy.mode) void update({ proxy: { mode, url: settings.proxy.url } });
  };
  const changeDht = (dhtEnabled: boolean) => void update({ bt: { ...settings.bt, dhtEnabled } });
  const changePeerExchange = (peerExchangeEnabled: boolean) => void update({ bt: { ...settings.bt, peerExchangeEnabled } });
  const changeLocalPeerDiscovery = (localPeerDiscoveryEnabled: boolean) => void update({ bt: { ...settings.bt, localPeerDiscoveryEnabled } });

  return {
    defaultDirectory: settings.defaultDirectory,
    proxyMode: settings.proxy.mode,
    showProxyUrl: settings.proxy.mode === "http" || settings.proxy.mode === "socks5",
    dhtEnabled: settings.bt.dhtEnabled,
    peerExchangeEnabled: settings.bt.peerExchangeEnabled,
    localPeerDiscoveryEnabled: settings.bt.localPeerDiscoveryEnabled,
    proxyUrlDraft, setProxyUrlDraft, seedTimeDraft, setSeedTimeDraft, trackersDraft, setTrackersDraft,
    chooseDefaultDirectory, commitProxyUrl, commitSeedTime, commitTrackers, changeProxyMode, changeDht,
    changePeerExchange, changeLocalPeerDiscovery
  };
};
