import { AppButton, AppErrorState } from "@renderer/ui/components";
import { useDynamicWorkspaceApp } from "./use-dynamic-workspace-app";

export type DynamicWorkspaceAppSurfaceProps = {
  readonly instanceId: string;
  readonly title: string;
  readonly repairLabel: string;
  readonly startFailedDescription: string;
  readonly onRepair: () => void;
};

export const DynamicWorkspaceAppSurface = ({
  instanceId,
  title,
  repairLabel,
  startFailedDescription,
  onRepair
}: DynamicWorkspaceAppSurfaceProps) => {
  const mount = useDynamicWorkspaceApp(instanceId);
  return <DynamicWorkspaceAppView {...{ title, repairLabel, startFailedDescription, onRepair }} {...mount} />;
};

const DynamicWorkspaceAppView = ({ title, repairLabel, startFailedDescription, onRepair, containerRef, error }: Omit<DynamicWorkspaceAppSurfaceProps, "instanceId"> & ReturnType<typeof useDynamicWorkspaceApp>) => {
  if (error !== null) {
    return (
      <AppErrorState
        title={title}
        description={`${startFailedDescription} ${error}`}
        actions={<AppButton variant="secondary" size="sm" onClick={onRepair}>{repairLabel}</AppButton>}
      />
    );
  }
  return (
    <div
      ref={containerRef}
      className="lyra-dynamic-app-surface"
      role="region"
      aria-label={title}
    />
  );
};
