import { AppButton, AppEmptyState, AppErrorState } from "@renderer/ui/components";

import { DynamicWorkspaceAppSurface } from "../shell/dynamic-workspace-app-surface";
import { useLoginManagerInstance } from "./use-login-manager-instance";

export type LoginManagerSettingsSlotProps = {
  readonly title: string;
  readonly repairLabel: string;
  readonly description: string;
  readonly startFailedDescription: string;
  readonly onRepair: () => void;
};

export const LoginManagerSettingsSlot = ({
  title,
  repairLabel,
  description,
  startFailedDescription,
  onRepair
}: LoginManagerSettingsSlotProps) => {
  const { instanceId, ready, instanceReady, error } = useLoginManagerInstance();
  return <LoginManagerSettingsSlotView {...{ title, repairLabel, description, startFailedDescription, onRepair, instanceId, ready, instanceReady, error }} />;
};

const LoginManagerSettingsSlotView = ({
  title, repairLabel, description, startFailedDescription, onRepair, instanceId, ready, instanceReady, error
}: LoginManagerSettingsSlotProps & ReturnType<typeof useLoginManagerInstance>) => {

  if (!ready) {
    return (
      <AppEmptyState
        title={title}
        description={description}
        actions={(
          <AppButton variant="secondary" size="sm" onClick={onRepair}>
            {repairLabel}
          </AppButton>
        )}
      />
    );
  }
  if (error !== null) {
    return (
      <AppErrorState
        title={title}
        description={`${startFailedDescription} ${error}`}
        actions={(
          <AppButton variant="secondary" size="sm" onClick={onRepair}>
            {repairLabel}
          </AppButton>
        )}
      />
    );
  }
  if (!instanceReady) {
    return null;
  }

  return (
    <DynamicWorkspaceAppSurface
      instanceId={instanceId}
      title={title}
      repairLabel={repairLabel}
      startFailedDescription={startFailedDescription}
      onRepair={onRepair}
    />
  );
};
