import { AppButton, AppEmptyState, AppErrorState } from "@renderer/ui/components";

import { DynamicWorkspaceAppSurface } from "../shell/dynamic-workspace-app-surface";
import {
  downloadsInstanceIdForFileManager,
  useDownloadsSlotInstance
} from "./use-downloads-slot-instance";

export { downloadsInstanceIdForFileManager };

export type FileManagerDownloadsSlotProps = {
  readonly fileManagerInstanceId: string;
  readonly title: string;
  readonly repairLabel: string;
  readonly description: string;
  readonly startFailedDescription: string;
  readonly onRepair: () => void;
};

export const FileManagerDownloadsSlot = (props: FileManagerDownloadsSlotProps) => {
  const instance = useDownloadsSlotInstance(props.fileManagerInstanceId);
  return <FileManagerDownloadsSlotView {...props} {...instance} />;
};

const FileManagerDownloadsSlotView = ({
  instanceId,
  ready,
  instanceReady,
  error,
  title,
  repairLabel,
  description,
  startFailedDescription,
  onRepair
}: Omit<FileManagerDownloadsSlotProps, "fileManagerInstanceId"> &
  ReturnType<typeof useDownloadsSlotInstance>) => {

  if (!ready) {
    return (
      <AppEmptyState
        className="lyra-file-manager-empty-state"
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
        className="lyra-file-manager-empty-state"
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
