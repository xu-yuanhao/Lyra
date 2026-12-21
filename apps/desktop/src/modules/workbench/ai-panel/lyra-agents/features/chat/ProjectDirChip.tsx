import { useProjectDirActions } from "./use-project-dir-actions";
import { ChevronDown, Folder } from "@lyra/icons";
import { useState } from "react";
import {
  AppButton,
  AppMenu,
  AppMenuContent,
  AppMenuItem,
  AppMenuSeparator,
  AppMenuSub,
  AppMenuSubContent,
  AppMenuSubTrigger,
  AppMenuTrigger
} from "@renderer/ui/components";
import { LyraLogo } from "@renderer/ui/app";
import type { LyraDesktopApi } from "../../../../../../shared/desktop-bridge";
import { IdentityIconView } from "../../../../identity";
import { formatMessage, t } from "@workbench/i18n";

const ICON_SIZE = 13;
const ICON_STROKE_WIDTH = 2;

type ProjectDirChipProps = {
  desktopApi?: LyraDesktopApi | null;
  sessionId?: string | null | undefined;
  projectName: string | null;
  workingDir: string | null;
  isHome: boolean;
  canOpenProjectTree: boolean;
  onChooseProject: () => Promise<void> | void;
  onSelectProject?: (path: string) => Promise<void> | void;
  onOpenProjectTree: () => Promise<void> | void;
  onOpenInFileManager: (path: string) => Promise<void> | void;
};

export function ProjectDirChip({ desktopApi, sessionId: _sessionId, ...props }: ProjectDirChipProps) {
  const actions = useProjectDirActions(desktopApi ?? null, props.workingDir, props.canOpenProjectTree);
  return <ProjectDirChipView {...props} {...actions} />;
}

function ProjectDirChipView({
  projectName, workingDir, isHome, canOpenProjectTree,
  onChooseProject, onSelectProject, onOpenProjectTree, onOpenInFileManager,
  icon, editors, knownProjects, reveal, openEditor
}: Omit<ProjectDirChipProps, "desktopApi" | "sessionId"> & ReturnType<typeof useProjectDirActions>) {
  const label = isHome || projectName === null || projectName.trim().length === 0
    ? t("lyra-agents-composer.workingDirHome")
    : projectName.trim();
  const [chooseOpen, setChooseOpen] = useState(false);

  const chipContent = (
    <>
      <IdentityIconView
        className="lyra-agents-project-dir-chip-icon"
        imageClassName="lyra-agents-project-dir-chip-image"
        iconUrl={icon.url}
        label={icon.label}
        fallback={
          icon.renderHint === "lyra-logo"
            ? <LyraLogo className="lyra-agents-project-dir-chip-lyra-logo" alt="" />
            : <Folder size={ICON_SIZE} strokeWidth={ICON_STROKE_WIDTH} aria-hidden="true" />
        }
      />
      <span className="lyra-agents-project-dir-chip-label">{label}</span>
      <ChevronDown size={12} strokeWidth={1.8} className="lyra-agents-project-dir-chip-chevron" aria-hidden="true" />
    </>
  );

  const chipTrigger = (
    <AppButton
      variant="ghost"
      size="sm"
      type="button"
      className="lyra-agents-project-dir-chip"
      aria-label={label}
      title={
        canOpenProjectTree
          ? t("header.openProjectTree")
          : knownProjects.length > 0
            ? t("lyra-agents-composer.chooseProject")
            : t("lyra-agents-composer.newProject")
      }
    >
      {chipContent}
    </AppButton>
  );

  if (!canOpenProjectTree) {
    return (
      <AppMenu
        onOpenChange={(open) => {
          if (!open) {
            setChooseOpen(false);
          }
        }}
      >
        <AppMenuTrigger asChild>
          {chipTrigger}
        </AppMenuTrigger>
        <AppMenuContent align="start" sideOffset={4}>
          {knownProjects.length > 0 ? (
            <AppMenuSub
              open={chooseOpen}
              onOpenChange={setChooseOpen}
            >
              <AppMenuSubTrigger
                onFocus={() => setChooseOpen(true)}
                onMouseEnter={() => setChooseOpen(true)}
                onPointerMove={() => setChooseOpen(true)}
              >
                {t("lyra-agents-composer.chooseProject")}
              </AppMenuSubTrigger>
              <AppMenuSubContent sideOffset={4} alignOffset={-4}>
                {knownProjects.map((project) => (
                  <AppMenuItem
                    key={project.path}
                    disabled={!project.available}
                    title={project.path}
                    onClick={() => {
                      void onSelectProject?.(project.path);
                    }}
                  >
                    {project.name} · {project.path}{project.available ? "" : ` · ${t("settings.projectsUnavailable")}`}
                  </AppMenuItem>
                ))}
              </AppMenuSubContent>
            </AppMenuSub>
          ) : null}
          <AppMenuItem onClick={() => { void onChooseProject(); }}>
            {t("lyra-agents-composer.newProject")}
          </AppMenuItem>
        </AppMenuContent>
      </AppMenu>
    );
  }

  return (
    <AppMenu>
      <AppMenuTrigger asChild>
        {chipTrigger}
      </AppMenuTrigger>
      <AppMenuContent align="start" sideOffset={4}>
        <AppMenuItem onClick={() => { void onOpenProjectTree(); }}>
          {t("header.openProjectTree")}
        </AppMenuItem>
        <AppMenuItem onClick={() => { if (workingDir) void onOpenInFileManager(workingDir); }}>
          {t("header.openInFileManager")}
        </AppMenuItem>
        <AppMenuItem onClick={reveal}>
          {t("header.revealInFileManager")}
        </AppMenuItem>
        {editors.length > 0 ? <AppMenuSeparator /> : null}
        {editors.map((editor) => (
          <AppMenuItem key={editor.id} onClick={() => openEditor(editor.id)}>
            <span className="lyra-agents-editor-menu-row">
              {editor.icon ? <img src={editor.icon} alt="" className="lyra-agents-editor-menu-icon" /> : null}
              {formatMessage("header.openInEditor", { editor: editor.label })}
            </span>
          </AppMenuItem>
        ))}
      </AppMenuContent>
    </AppMenu>
  );
}
