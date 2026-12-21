import { LoginManagerSettingsSlot } from "../login-manager";
import { SettingsAiMcpView, SettingsAiModelsView, SettingsAiSkillsView } from "../settings-ai";
import { SoftwareStoreSurface } from "../software-store";
import { SettingsProjectsView } from "../settings-projects";
import { SettingsImportView } from "../settings-import";
import { SettingsDownloadsView } from "../settings-downloads";

import { LanguagePicker } from "./language-picker";
import { useSettingsSurface } from "./use-settings-surface";
import { SettingsSurfaceView } from "./settings-surface-view";
import { SettingsAccountPage } from "./settings-account-view";
import type { BrowserSettingsSurfaceProps } from "./settings-surface-types";

export type {
  BrowserSettingsCategoryFocusRequest,
  BrowserSettingsSurfaceProps
} from "./settings-surface-types";

export const BrowserSettingsSurface = (props: BrowserSettingsSurfaceProps) => {
  const { activeDestination, model, softwareStoreHeading, setSoftwareStoreHeading, handleActivateCategory, handleRepairLoginManager, openAccount } = useSettingsSurface(props);

  return (
    <SettingsSurfaceView
      model={model}
      activeDestination={activeDestination}
      onActivateCategory={handleActivateCategory}
      onOpenAccount={openAccount}
      docsNavLabel={props.docsNavLabel}
      onOpenDocs={props.onOpenDocs}
      account={props.account}
      customSettings={{
        "login-manager": (
          <LoginManagerSettingsSlot
            title={props.loginManagerCategoryLabel}
            repairLabel={props.softwareStore.labels.repairModule}
            description={props.softwareStore.labels.moduleUnavailableDescription}
            startFailedDescription={props.softwareStore.labels.moduleStartFailed}
            onRepair={handleRepairLoginManager}
          />
        ),
        "ai-models": <SettingsAiModelsView labels={props.aiLabels} model={props.aiModel} openDialog={props.openDialog} />,
        "ai-skills": <SettingsAiSkillsView labels={props.aiLabels} model={props.aiModel} />,
        "ai-mcp": <SettingsAiMcpView labels={props.aiLabels} model={props.aiModel} />,
        "software-store": <SoftwareStoreSurface {...props.softwareStore} onHeadingChange={setSoftwareStoreHeading} embedded />,
        projects: <SettingsProjectsView desktopApi={props.desktopApi} />,
        "import-settings": <SettingsImportView desktopApi={props.desktopApi} labels={props.importSettingsLabels} />,
        downloads: <SettingsDownloadsView desktopApi={props.desktopApi} labels={props.downloadsLabels} onChooseDirectory={props.onChooseDownloadDirectory} />
      }}
      languagePicker={(
        <LanguagePicker value={props.localeValue} builtins={props.localeOptions} labels={props.languagePickerLabels} desktopApi={props.desktopApi} onChange={props.onLocaleChange} />
      )}
      accountPage={props.account === null ? null : (
        <SettingsAccountPage account={props.account} desktopApi={props.desktopApi} labels={props.accountLabels} />
      )}
      softwareStoreHeading={softwareStoreHeading}
    />
  );
};
