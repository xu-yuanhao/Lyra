import {
  AppButton,
  AppEmptyState,
  AppIconButton,
  AppSearchField,
  AppStatusMessage,
  AppSubPageBack
} from "@renderer/ui/components";
import {
  FolderOpen,
  RefreshCw
} from "@lyra/icons";
import { useMemo } from "react";
import { useWorkbenchTitlebarContribution } from "../shell/titlebar-context";
import {
  SoftwareStoreItemSection
} from "./catalog-item-view";
import {
  ActiveModuleContributions,
  ComponentDetail,
  SoftwareDetail,
  UiuxDetail
} from "./detail-view";
import { SoftwareStoreAppUpdatePanel, SoftwareStoreComponentUpdatePanel } from "./update-panel";
import type { SoftwareStoreSurfaceProps } from "./types";
import { useSoftwareStore } from "./use-software-store";

export const SoftwareStoreSurface = (props: SoftwareStoreSurfaceProps) => {
  const { activeSnapshot, isBusy, runModuleCommand, openModuleSettings, ...viewProps } = useSoftwareStore(props);
  const { embedded = false, labels } = props;
  const contributions = activeSnapshot === undefined ? null : (
    <ActiveModuleContributions
      snapshot={activeSnapshot}
      labels={labels}
      busy={isBusy}
      onExecuteCommand={runModuleCommand}
      onOpenSettings={openModuleSettings}
    />
  );
  const { catalogSections, activeSection, setActiveSection, itemCount, onRefresh, ...contentProps } = viewProps;
  const titlebarContribution = useMemo(
    () => ({
      ariaLabel: labels.title,
      content: (
        <>
          <span className="lyra-titlebar-context-controls">
            {catalogSections.map((def) => (
                <AppButton
                  key={def.id}
                  variant="ghost"
                  size="sm"
                  className={activeSection === def.id
                    ? "lyra-titlebar-context-text-button lyra-titlebar-context-button-active"
                    : "lyra-titlebar-context-text-button"}
                  aria-pressed={activeSection === def.id}
                  onClick={() => {
                    setActiveSection(def.id);
                  }}
                >
                  {def.title}
                </AppButton>
            ))}
          </span>
          <span className="lyra-titlebar-context-chip">
            {String(itemCount)}
          </span>
          <AppIconButton
            className="lyra-titlebar-context-icon-button"
            aria-label={labels.refresh}
            title={labels.refresh}
            onClick={onRefresh}
          >
            <RefreshCw size={14} aria-hidden="true" />
          </AppIconButton>
        </>
      )
    }),
    [activeSection, catalogSections, itemCount, labels, onRefresh, setActiveSection]
  );
  useWorkbenchTitlebarContribution(titlebarContribution);
  return <SoftwareStoreView {...contentProps} {...{ embedded, labels, contributions }} />;
};

const SoftwareStoreView = ({
  embedded, labels, builtinAction, moduleDetail, contributions,
    canInstallLocal, activeCatalogSection, selectedItem, installLocal, installFromInput, query, setQuery,
    componentUpdatePanel, appUpdatePanel, catalogEmpty, onSelectItem, onCloseDetail, componentActions, uiuxActions,
    operationStatusText, message, error
}: Omit<ReturnType<typeof useSoftwareStore>,
  "activeSnapshot" | "isBusy" | "runModuleCommand" | "openModuleSettings" |
  "catalogSections" | "activeSection" | "setActiveSection" | "itemCount" | "onRefresh"
> & Pick<SoftwareStoreSurfaceProps, "labels"> & {
  readonly contributions: JSX.Element | null;
  readonly embedded: boolean;
}) => {
  return (
    <section
      className={embedded ? "lyra-software-store lyra-software-store-embedded" : "lyra-software-store"}
      aria-label={labels.title}
    >
      <div className="lyra-software-store-content">
        {selectedItem === null ? (
          <>
            {embedded ? null : (
              <header className="lyra-software-store-browse-head">
                <div className="lyra-software-store-title-block">
                  <h1>{labels.title}</h1>
                </div>
                <AppButton
                  variant="outline"
                  size="sm"
                  disabled={!canInstallLocal}
                  onClick={installLocal}
                >
                  <FolderOpen size={14} aria-hidden="true" />
                  <span>{labels.chooseLocal}</span>
                </AppButton>
              </header>
            )}

            <form className="lyra-software-store-controls" onSubmit={(event) => {
              event.preventDefault();
              installFromInput();
            }}>
              <AppSearchField
                className="lyra-software-store-search"
                ariaLabel={labels.searchPlaceholder}
                placeholder={labels.searchPlaceholder}
                value={query}
                onValueChange={setQuery}
              />
            </form>

            <SoftwareStoreComponentUpdatePanel
              labels={labels}
              {...componentUpdatePanel}
            />
            <SoftwareStoreAppUpdatePanel
              labels={labels}
              {...appUpdatePanel}
            />

            {catalogEmpty ? (
              <AppEmptyState className="lyra-software-store-empty" title={labels.emptyTitle} />
            ) : (
              <div className="lyra-software-store-section-stack">
                {activeCatalogSection === undefined ? null : (
                  <SoftwareStoreItemSection
                    title={activeCatalogSection.title}
                    items={activeCatalogSection.items}
                    onSelect={onSelectItem}
                  />
                )}
              </div>
            )}
          </>
        ) : (
          <section className="lyra-software-store-detail" aria-label={labels.detailsTitle}>
            <AppSubPageBack
              className="lyra-software-store-back"
              label={labels.title}
              onClick={onCloseDetail}
            />

            {selectedItem.kind === "software" ? (
              <SoftwareDetail
                item={selectedItem}
                labels={labels}
                action={builtinAction}
              />
            ) : selectedItem.kind === "component" ? componentActions === null ? null : (
              <ComponentDetail
                moduleDetail={moduleDetail}
                item={selectedItem}
                labels={labels}
                {...componentActions}
                contributions={contributions}
              />
            ) : uiuxActions === null ? null : (
              <UiuxDetail
                item={selectedItem}
                labels={labels}
                {...uiuxActions}
              />
            )}
          </section>
        )}

        <div className="lyra-software-store-status-stack">
          {operationStatusText === null ? null : (
            <AppStatusMessage className="lyra-software-store-status">
              {operationStatusText}
            </AppStatusMessage>
          )}
          {message === null ? null : (
            <AppStatusMessage className="lyra-software-store-status" tone="success">
              {message}
            </AppStatusMessage>
          )}
          {error === null ? null : (
            <AppStatusMessage className="lyra-software-store-status" tone="error">
              {error}
            </AppStatusMessage>
          )}
        </div>
      </div>
    </section>
  );
};
