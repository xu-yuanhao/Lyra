import { Check } from "@lyra/icons";

import { AppButton } from "@renderer/ui/components";
import type { FileManagerSurfaceRenderModel } from "./surface-model";

export const FileManagerChooserBar = ({
  chooserBar,
  onConfirm
}: {
  readonly chooserBar: FileManagerSurfaceRenderModel["chooserBar"];
  readonly onConfirm: () => void;
}) => {
  if (chooserBar === null) {
    return null;
  }
  return (
    <footer className="lyra-file-manager-chooser-bar">
      <div className="lyra-file-manager-chooser-copy">
        <span className="lyra-file-manager-chooser-label">
          {chooserBar.promptLabel}
        </span>
        <span className="lyra-file-manager-chooser-path">
          {chooserBar.selectionLabel}
        </span>
      </div>
      <AppButton
        variant="ghost"
        size="sm"
        className="lyra-file-manager-chooser-confirm"
        disabled={!chooserBar.canConfirm}
        onClick={onConfirm}
      >
        <Check size={14} aria-hidden="true" />
        <span>{chooserBar.confirmLabel}</span>
      </AppButton>
    </footer>
  );
};
