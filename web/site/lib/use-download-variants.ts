import { useEffect, useState } from "react";
import { detectDesktop, recommendedVariant, variantsFor, type DownloadPlatform, type DownloadVariant } from "./downloads";

export function useDownloadVariants() {
  const [detected, setDetected] = useState<Awaited<ReturnType<typeof detectDesktop>>>(null);
  const [selections, setSelections] = useState<Partial<Record<DownloadPlatform, DownloadVariant>>>({});

  useEffect(() => {
    let active = true;
    void detectDesktop(navigator).then((value) => {
      if (active) setDetected(value);
    });
    return () => { active = false; };
  }, []);

  return {
    getPlatform: (platform: DownloadPlatform) => {
      const recommended = recommendedVariant(detected, platform);
      const selected = selections[platform] ?? recommended;
      return {
        selected,
        variants: variantsFor(platform).map((variant) => ({
          ...variant,
          isRecommended: recommended?.href === variant.href,
          isSelected: selected?.href === variant.href,
          select: () => setSelections((current) => ({ ...current, [platform]: variant }))
        }))
      };
    }
  };
}
