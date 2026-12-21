import { BookOpen, Check, Eye, FileCode, SplitSquareHorizontal, SplitSquareVertical } from "@lyra/icons";
import {
  AppMenu,
  AppMenuContent,
  AppMenuItem,
  AppMenuTrigger,
  AppToolbarButton
} from "@renderer/ui/components";
import { t } from "@workbench/i18n";

import type { FilePreviewLayout } from "./kinds";
import { useFilePreviewMode } from "./layout-store";

const OPTIONS: ReadonlyArray<{
  readonly value: FilePreviewLayout;
  readonly icon: typeof FileCode;
  readonly labelKey:
    | "editor.viewSource"
    | "editor.viewSplitHorizontal"
    | "editor.viewSplitVertical"
    | "editor.viewPreview";
}> = [
  { value: "source", icon: FileCode, labelKey: "editor.viewSource" },
  { value: "split-horizontal", icon: SplitSquareHorizontal, labelKey: "editor.viewSplitHorizontal" },
  { value: "split-vertical", icon: SplitSquareVertical, labelKey: "editor.viewSplitVertical" },
  { value: "preview", icon: Eye, labelKey: "editor.viewPreview" }
];

export const FilePreviewModeButton = ({
  filePath
}: {
  readonly filePath: string | null;
}) => {
  const mode = useFilePreviewMode(filePath);
  return mode === null ? null : <FilePreviewModeMenu {...mode} />;
};

const FilePreviewModeMenu = ({
  isPaper,
  layout,
  onSelectLayout
}: {
  readonly isPaper: boolean;
  readonly layout: FilePreviewLayout;
  readonly onSelectLayout: (layout: FilePreviewLayout) => void;
}) => {
  const TriggerIcon = isPaper ? BookOpen : Eye;
  return (
    <AppMenu>
      <AppMenuTrigger asChild>
        <AppToolbarButton
          type="button"
          className="lyra-titlebar-context-icon-button"
          aria-label={t("editor.viewMode")}
          title={t("editor.viewMode")}
        >
          <TriggerIcon size={14} />
        </AppToolbarButton>
      </AppMenuTrigger>
      <AppMenuContent align="end" className="lyra-file-preview-mode-menu">
        {OPTIONS.map((option) => {
          const Icon = option.icon;
          return (
            <AppMenuItem
              key={option.value}
              className="lyra-app-menu-item-with-icon"
              onSelect={() => onSelectLayout(option.value)}
            >
              <Icon size={14} aria-hidden="true" />
              <span className="lyra-app-menu-item-label">{t(option.labelKey)}</span>
              {layout === option.value ? <Check size={14} aria-hidden="true" /> : null}
            </AppMenuItem>
          );
        })}
      </AppMenuContent>
    </AppMenu>
  );
};
