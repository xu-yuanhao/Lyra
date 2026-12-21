import { useEffect, useMemo, useState } from "react";
import { requestSoftwareStoreDetail } from "../software-store/service";
import { createSettingsSurfaceModel } from "./settings-render-model";
import type { SettingsCategoryId } from "./settings-schema";
import type { BrowserSettingsSurfaceProps } from "./settings-surface-types";

export const useSettingsSurface = (props: BrowserSettingsSurfaceProps) => {
  const [activeDestination, setActiveDestination] = useState<SettingsCategoryId | "account">(
    props.focusCategoryRequest?.categoryId ?? "general"
  );
  const [softwareStoreHeading, setSoftwareStoreHeading] = useState<string | null>(null);
  const model = useMemo(() => createSettingsSurfaceModel(props), [props]);

  const handleActivateCategory = (categoryId: SettingsCategoryId): void => {
    setActiveDestination(categoryId);
  };

  const handleRepairLoginManager = (): void => {
    requestSoftwareStoreDetail({
      kind: "component",
      id: "lyra.credentials"
    });
    setActiveDestination("softwareStore");
  };

  useEffect(() => {
    const categoryId = props.focusCategoryRequest?.categoryId;
    if (categoryId === undefined) {
      return;
    }
    setActiveDestination(categoryId);
  }, [props.focusCategoryRequest?.categoryId, props.focusCategoryRequest?.requestId]);

  return { activeDestination, model, softwareStoreHeading, setSoftwareStoreHeading, handleActivateCategory, handleRepairLoginManager, openAccount: () => setActiveDestination("account") };
};
