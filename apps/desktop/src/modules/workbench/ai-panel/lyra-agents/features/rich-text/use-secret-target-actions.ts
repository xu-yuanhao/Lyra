import { useState } from "react";
import type { DataProviderValue } from "../../data/DataProvider";

type Reveal = DataProviderValue["revealSensitiveValueToUser"];

export const useSecretTargetActions = (ref: Parameters<Reveal>[0] | undefined, revealSensitiveValueToUser: Reveal) => {
  const [revealedValue, setRevealedValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const reveal = () => {
    if (ref === undefined) return;
    setBusy(true);
    void revealSensitiveValueToUser(ref)
      .then((value) => setRevealedValue(value))
      .finally(() => setBusy(false));
  };

  const copy = () => {
    if (revealedValue === null) {
      return;
    }
    void navigator.clipboard.writeText(revealedValue).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    });
  };

  return { revealedValue, busy, copied, reveal, copy };
};
