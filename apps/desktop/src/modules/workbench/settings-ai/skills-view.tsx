import { Trash2 } from "@lyra/icons";
import { useRef, useState, type DragEvent as ReactDragEvent } from "react";
import { AppButton, AppEmptyState, AppIconButton, AppSearchField, AppStatusMessage, AppSwitch } from "@renderer/ui/components";
import type { AgentInstalledSkill, AgentSkillStoreEntry } from "../../../shared/desktop-bridge";
import type { SettingsAiLabels, SettingsAiModel } from "./model-capabilities-view";
import { useSkillActions } from "./use-skill-actions";
import { useSkillSearch } from "./use-skill-search";

type SettingsAiSkillsViewProps = { readonly labels: SettingsAiLabels; readonly model: SettingsAiModel };

const renderSkillMeta = (
  labels: SettingsAiLabels,
  permissions: readonly string[],
  toolPaths: readonly string[]
) => (
  <div className="lyra-settings-ai-skill-meta">
    {permissions.length === 0 ? null : (
      <span>
        <strong>{labels.skillsPermissionsLabel}</strong>
        {permissions.join(", ")}
      </span>
    )}
    {toolPaths.length === 0 ? null : (
      <span>
        <strong>{labels.skillsToolsLabel}</strong>
        {toolPaths.join(", ")}
      </span>
    )}
  </div>
);

type SettingsAiSkillCardProps = {
  readonly labels: SettingsAiLabels;
  readonly onToggle: (skill: AgentInstalledSkill, active: boolean) => void;
  readonly onUninstall: (skill: AgentInstalledSkill) => void;
  readonly pending: boolean;
  readonly skill: AgentInstalledSkill;
};

const SettingsAiSkillCard = ({
  labels,
  onToggle,
  onUninstall,
  pending,
  skill,
}: SettingsAiSkillCardProps) => (
  <div className="lyra-settings-ai-skill-card" data-pending={pending ? "true" : undefined}>
    <div className="lyra-settings-ai-skill-main">
      <div className="lyra-settings-ai-skill-title-row">
        <div>
          <h3>{skill.name}</h3>
          <p>{skill.id} · {skill.version}</p>
        </div>
      </div>
      {skill.description.length === 0 ? null : (
        <p className="lyra-settings-ai-skill-description">{skill.description}</p>
      )}
      {skill.source.kind === "local" ? <p className="lyra-settings-ai-skill-description">{skill.source.path}</p> : null}
      {renderSkillMeta(labels, skill.permissions, skill.toolPaths)}
    </div>
    <div className="lyra-settings-ai-skill-actions">
      <AppIconButton
        aria-label={`${labels.skillsUninstall}: ${skill.name}`}
        title={labels.skillsUninstall}
        tone="danger"
        className="lyra-settings-ai-row-delete"
        onClick={() => {
          onUninstall(skill);
        }}
      >
        <Trash2 size={14} aria-hidden="true" />
      </AppIconButton>
      <AppSwitch
        checked={skill.active}
        aria-label={skill.name}
        onCheckedChange={(active) => {
          onToggle(skill, active);
        }}
      />
    </div>
  </div>
);

type SettingsAiStoreSkillCardProps = {
  readonly entry: AgentSkillStoreEntry;
  readonly labels: SettingsAiLabels;
  readonly onInstall: (entry: AgentSkillStoreEntry) => void;
  readonly pending: boolean;
};

const SettingsAiStoreSkillCard = ({
  entry,
  labels,
  onInstall,
  pending,
}: SettingsAiStoreSkillCardProps) => (
  <div className="lyra-settings-ai-skill-card" data-pending={pending ? "true" : undefined}>
    <div className="lyra-settings-ai-skill-main">
      <div className="lyra-settings-ai-skill-title-row">
        <div>
          <h3>{entry.name}</h3>
          <p>
            {[entry.sourceRegistry ?? entry.id, entry.version ?? ""].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>
      {entry.description === undefined || entry.description.length === 0 ? null : (
        <p className="lyra-settings-ai-skill-description">{entry.description}</p>
      )}
      {renderSkillMeta(labels, entry.permissions ?? [], entry.toolPaths ?? [])}
    </div>
    <div className="lyra-settings-ai-skill-actions">
      <AppSwitch
        checked={false}
        aria-label={entry.name}
        onCheckedChange={(checked) => {
          if (!checked) return;
          onInstall(entry);
        }}
      />
    </div>
  </div>
);

export const SettingsAiSkillsView = ({ labels, model }: SettingsAiSkillsViewProps) => {
  const [query, setQuery] = useState("");
  const actions = useSkillActions(model, setQuery);
  const search = useSkillSearch(model, query);
  return (
    <SettingsAiSkillsContent
      labels={labels}
      query={query}
      setQuery={setQuery}
      actions={actions}
      search={search}
      errorMessage={model.errorMessage}
    />
  );
};

type SettingsAiSkillsContentProps = {
  readonly labels: SettingsAiLabels;
  readonly query: string;
  readonly setQuery: (query: string) => void;
  readonly actions: ReturnType<typeof useSkillActions>;
  readonly search: ReturnType<typeof useSkillSearch>;
  readonly errorMessage: string | null;
};

const SettingsAiSkillsContent = ({ labels, query, setQuery, actions, search, errorMessage }: SettingsAiSkillsContentProps) => {
  const [skillDropActive, setSkillDropActive] = useState(false);
  const skillDropDepthRef = useRef(0);
  const { pendingSkillIds, installSkillValue, installDroppedSkill, toggleInstalledSkill, uninstallInstalledSkill, installStoreSkill } = actions;

  const { loadMoreRef, store, filteredSkills, visibleStoreSkills, hasVisibleSkills, hasMoreLocalStoreSkills, hasMoreRemoteStoreSkills, isSearchingSkills, isLoadingMoreSkills } = search;

  const installSkillInput = (): void => {
    void installSkillValue(query);
  };

  const skillDragLooksInstallable = (event: ReactDragEvent<HTMLElement>): boolean =>
    event.dataTransfer.files.length > 0
    || Array.from(event.dataTransfer.types).includes("text/uri-list")
    || Array.from(event.dataTransfer.types).includes("text/plain");

  const handleSkillDragEnter = (event: ReactDragEvent<HTMLFormElement>): void => {
    if (!skillDragLooksInstallable(event)) return;
    event.preventDefault();
    skillDropDepthRef.current += 1;
    setSkillDropActive(true);
  };

  const handleSkillDragOver = (event: ReactDragEvent<HTMLFormElement>): void => {
    if (!skillDragLooksInstallable(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setSkillDropActive(true);
  };

  const handleSkillDragLeave = (event: ReactDragEvent<HTMLFormElement>): void => {
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return;
    skillDropDepthRef.current = Math.max(0, skillDropDepthRef.current - 1);
    if (skillDropDepthRef.current === 0) {
      setSkillDropActive(false);
    }
  };

  const handleSkillDrop = (event: ReactDragEvent<HTMLFormElement>): void => {
    if (!skillDragLooksInstallable(event)) return;
    event.preventDefault();
    skillDropDepthRef.current = 0;
    setSkillDropActive(false);
    installDroppedSkill(event.dataTransfer);
  };

  return (
    <section className="lyra-settings-ai-stack lyra-settings-ai-skills-page">
      <div className="lyra-settings-ai-models-panel">
        <form
          className="lyra-settings-ai-page-header"
          data-drop-active={skillDropActive ? "true" : undefined}
          onDragEnter={handleSkillDragEnter}
          onDragOver={handleSkillDragOver}
          onDragLeave={handleSkillDragLeave}
          onDrop={handleSkillDrop}
          onSubmit={(event) => {
            event.preventDefault();
            installSkillInput();
          }}
        >
          <AppSearchField
            ariaLabel={labels.skillsTitle}
            className="lyra-settings-ai-model-search"
            placeholder={labels.skillsSearchPlaceholder}
            value={query}
            onValueChange={setQuery}
          />
          <AppButton
            type="submit"
            variant="default"
            size="md"
            disabled={query.trim().length === 0 || pendingSkillIds.has("input")}
          >
            {labels.skillsAddSkill}
          </AppButton>
        </form>

        {errorMessage === null ? null : (
          <AppStatusMessage className="lyra-settings-ai-error lyra-app-status-message-boxed" tone="error" role="alert">
            {errorMessage}
          </AppStatusMessage>
        )}

        {isSearchingSkills && !hasVisibleSkills ? (
          <AppEmptyState
            density="compact"
            icon={false}
            role="status"
            title={labels.skillsEmptyDescription}
          />
        ) : !hasVisibleSkills ? (
          <AppEmptyState
            density="compact"
            description={store?.lastError ?? labels.skillsEmptyDescription}
            icon={false}
            role="status"
            title={labels.skillsEmptyTitle}
          />
        ) : (
          <div className="lyra-settings-ai-skill-list">

            {filteredSkills.map((skill) => (
              <SettingsAiSkillCard
                key={skill.id}
                labels={labels}
                onToggle={toggleInstalledSkill}
                onUninstall={uninstallInstalledSkill}
                pending={pendingSkillIds.has(`skill:${skill.id}`)}
                skill={skill}
              />
            ))}
            {visibleStoreSkills.map((entry) => (
              <SettingsAiStoreSkillCard
                key={entry.id}
                entry={entry}
                labels={labels}
                onInstall={installStoreSkill}
                pending={pendingSkillIds.has(`store:${entry.id}`)}
              />
            ))}
            <div ref={loadMoreRef} className="lyra-settings-ai-skill-load-more" aria-hidden="true" />
            {isLoadingMoreSkills ? (
              <div className="lyra-settings-ai-skill-status" role="status">
                {labels.skillsLoadingMore}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
};
