import type { LyraDesktopApi } from "../../../shared/desktop-bridge";
import { AppButton, AppSearchField, AppSettingsRow, AppSettingsSection, AppSubPageBack, AppSwitch, AppTabs } from "@renderer/ui/components";
import { t } from "../i18n";
import { useProjectSettings } from "./use-project-settings";

export const SettingsProjectsView = ({ desktopApi }: { readonly desktopApi: LyraDesktopApi | null }) => {
  const model = useProjectSettings(desktopApi);
  return <ProjectsSettingsContent model={model} />;
};

const ProjectsSettingsContent = ({
  model
}: {
  readonly model: ReturnType<typeof useProjectSettings>;
}) => {
  const {
    projectRows,
    emptyListLabel,
    projectId,
    detailHeader,
    tab,
    setTab,
    tabSectionLabel,
    query,
    setQuery,
    capabilityRows,
    emptyCapabilitiesLabel,
    failure,
    onBack
  } = model;
  const errorRow = failure ? <AppSettingsRow role="alert" title={t("settings.projectsError")} description={failure} /> : null;
  if (!projectId) return (
    <AppSettingsSection label={t("settings.projectsCategoryLabel")} titlePlacement="none">
      {projectRows.map((project) => (
        <AppSettingsRow
          key={project.id}
          title={project.name}
          description={project.description}
          control={<AppButton variant="ghost" onClick={project.onOpen}>{project.name}</AppButton>}
        />
      ))}
      {projectRows.length === 0 ? <AppSettingsRow title={emptyListLabel} /> : null}
      {errorRow}
    </AppSettingsSection>
  );
  return (
    <div className="lyra-settings-projects">
      <AppSubPageBack label={t("settings.projectsBack")} onClick={onBack} />
      {detailHeader ? <AppSettingsRow title={detailHeader.name} description={detailHeader.description} /> : null}
      <AppTabs className="lyra-settings-projects-tabs" ariaLabel={t("settings.projectsCategoryLabel")} value={tab} onValueChange={setTab} options={[{ value: "mcp", label: "MCP" }, { value: "skill", label: "Skill" }]} />
      <AppSearchField ariaLabel={t("settings.projectsSearch")} placeholder={t("settings.projectsSearch")} value={query} onValueChange={setQuery} />
      <AppSettingsSection label={tabSectionLabel}>
        {capabilityRows.map((item) => (
          <AppSettingsRow
            key={item.id}
            title={item.name}
            description={<>{item.summary}<br />{item.status}</>}
            control={(
              <>
                <AppButton variant="ghost" disabled={item.resetDisabled} onClick={item.onReset}>{t("settings.projectsReset")}</AppButton>
                <AppSwitch aria-label={item.name} checked={item.enabled} disabled={item.toggleDisabled} onCheckedChange={item.onToggle} />
              </>
            )}
          />
        ))}
        {capabilityRows.length === 0 ? <AppSettingsRow title={emptyCapabilitiesLabel} /> : null}
        {errorRow}
      </AppSettingsSection>
    </div>
  );
};
