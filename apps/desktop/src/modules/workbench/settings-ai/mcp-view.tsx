import { Pencil, Save, Trash2 } from "@lyra/icons";
import { useMemo } from "react";
import { AppButton, AppEmptyState, AppIconButton, AppSearchField, AppSelect, AppStatusMessage, AppSwitch } from "@renderer/ui/components";
import type { AgentMcpServer } from "../../../shared/desktop-bridge";
import { AgentProviderBrandIcon } from "../agent-provider-brand-icon";
import type { SettingsAiLabels, SettingsAiModel } from "./model-capabilities-view";
import { SettingsAiInputField, SettingsAiTextareaField } from "./settings-ai-fields";
import { mcpTransportText, useSettingsAiMcpViewModel, type McpEditDraft } from "./use-settings-ai-mcp-view-model";

type SettingsAiMcpViewProps = { readonly labels: SettingsAiLabels; readonly model: SettingsAiModel };
type McpTransportKind = AgentMcpServer["transport"]["kind"];

const mcpStateLabel = (labels: SettingsAiLabels, state: string): string => {
  if (state === "connected") return labels.mcpConnected;
  if (state === "failed") return labels.mcpFailed;
  return labels.mcpDisconnected;
};

type SettingsAiMcpServerCardProps = {
  readonly labels: SettingsAiLabels;
  readonly onEdit: (server: AgentMcpServer) => void;
  readonly onRemove: (server: AgentMcpServer) => void;
  readonly onToggle: (server: AgentMcpServer, active: boolean) => void;
  readonly pending: boolean;
  readonly server: AgentMcpServer;
};

const SettingsAiMcpServerCard = ({
  labels,
  onEdit,
  onRemove,
  onToggle,
  pending,
  server,
}: SettingsAiMcpServerCardProps) => {
  const active = server.enabled;
  const baseUrl = server.transport.kind === "stdio" ? null : server.transport.url;
  const toolCount = server.toolCount ?? server.tools?.length ?? 0;
  return (
    <div className="lyra-settings-ai-skill-card" data-pending={pending ? "true" : undefined}>
      <div className="lyra-settings-ai-skill-main">
        <div className="lyra-settings-ai-skill-title-row">
          <div className="lyra-settings-ai-mcp-title">
            <span className="lyra-settings-ai-mcp-icon" aria-hidden="true">
              <AgentProviderBrandIcon
                baseUrl={baseUrl}
                label={server.name}
                modelId={mcpTransportText(server)}
                provider={server.id}
                providerId={server.id}
                resolveSiteIcon={baseUrl !== null}
                size={16}
              />
            </span>
            <span>
              <h3>{server.name}</h3>
              <p>{server.id} · {mcpStateLabel(labels, server.state)}{server.sourceLabel ? ` · ${server.sourceLabel}` : ""}</p>
            </span>
          </div>
        </div>
        <p className="lyra-settings-ai-skill-description">{mcpTransportText(server)}</p>
        <div className="lyra-settings-ai-skill-meta">
          <span><strong>{labels.mcpToolsLabel}</strong>{toolCount}</span>
          {server.lastError === undefined || server.lastError === null || server.lastError.length === 0 ? null : (
            <span>{server.lastError}</span>
          )}
        </div>
      </div>
      <div className="lyra-settings-ai-skill-actions">
        <AppIconButton
          aria-label={`${labels.mcpEdit}: ${server.name}`}
          title={labels.mcpEdit}
          className="lyra-settings-ai-row-action"
          onClick={() => {
            onEdit(server);
          }}
        >
          <Pencil size={14} aria-hidden="true" />
        </AppIconButton>
        <AppIconButton
          aria-label={`${labels.mcpRemove}: ${server.name}`}
          title={labels.mcpRemove}
          tone="danger"
          className="lyra-settings-ai-row-delete"
          onClick={() => {
            onRemove(server);
          }}
        >
          <Trash2 size={14} aria-hidden="true" />
        </AppIconButton>
        <AppSwitch
          checked={active}
          aria-label={server.name}
          onCheckedChange={(checked) => {
            onToggle(server, checked);
          }}
        />
      </div>
    </div>
  );
};

type SettingsAiMcpEditorProps = {
  readonly draft: McpEditDraft;
  readonly labels: SettingsAiLabels;
  readonly onCancel: () => void;
  readonly onDraftChange: (draft: McpEditDraft) => void;
  readonly onSave: () => void;
  readonly canSave: boolean;
};

const SettingsAiMcpEditor = ({
  draft,
  labels,
  onCancel,
  onDraftChange,
  onSave,
  canSave,
}: SettingsAiMcpEditorProps) => {
  const setDraftValue = <K extends keyof McpEditDraft>(key: K, value: McpEditDraft[K]) => {
    onDraftChange({ ...draft, [key]: value });
  };
  const transportOptions = useMemo(() => ([
    { label: "stdio", value: "stdio" },
    { label: "HTTP", value: "http" },
    { label: "SSE", value: "sse" },
  ] as const), []);

  return (
    <form
      className="lyra-settings-ai-mcp-editor"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave) {
          onSave();
        }
      }}
    >
      <div className="lyra-settings-ai-mcp-editor-grid">
        <SettingsAiInputField
          label={labels.mcpNameLabel}
          value={draft.name}
          onValueChange={(value) => setDraftValue("name", value)}
        />
        <label className="lyra-settings-ai-field">
          <span>{labels.mcpTransportLabel}</span>
          <AppSelect<McpTransportKind>
            ariaLabel={labels.mcpTransportLabel}
            className="lyra-settings-ai-select"
            value={draft.transport}
            options={transportOptions}
            onValueChange={(value) => setDraftValue("transport", value)}
          />
        </label>
        {draft.transport === "stdio" ? (
          <>
            <SettingsAiInputField
              label={labels.mcpCommandLabel}
              value={draft.command}
              onValueChange={(value) => setDraftValue("command", value)}
            />
            <SettingsAiInputField
              label={labels.mcpArgsLabel}
              value={draft.args}
              onValueChange={(value) => setDraftValue("args", value)}
            />
            <SettingsAiTextareaField
              label={labels.mcpEnvLabel}
              value={draft.env}
              onValueChange={(value) => setDraftValue("env", value)}
              rows={3}
            />
          </>
        ) : (
          <>
            <SettingsAiInputField
              label={labels.mcpUrlLabel}
              value={draft.url}
              onValueChange={(value) => setDraftValue("url", value)}
            />
            <SettingsAiTextareaField
              label={labels.mcpHeadersLabel}
              value={draft.headers}
              onValueChange={(value) => setDraftValue("headers", value)}
              rows={3}
            />
          </>
        )}
      </div>
      <div className="lyra-settings-ai-mcp-editor-actions">
        <AppButton type="button" variant="ghost" size="sm" onClick={onCancel}>
          {labels.cancel}
        </AppButton>
        <AppButton
          type="submit"
          variant="default"
          size="sm"
          disabled={!canSave}
        >
          <Save size={14} aria-hidden="true" />
          {labels.mcpSave}
        </AppButton>
      </div>
    </form>
  );
};

export const SettingsAiMcpView = ({ labels, model }: SettingsAiMcpViewProps) => {
  const content = useSettingsAiMcpViewModel(model);
  return <SettingsAiMcpContent labels={labels} content={content} errorMessage={model.errorMessage} />;
};

type SettingsAiMcpContentProps = {
  readonly labels: SettingsAiLabels;
  readonly content: ReturnType<typeof useSettingsAiMcpViewModel>;
  readonly errorMessage: string | null;
};

const SettingsAiMcpContent = ({ labels, content, errorMessage }: SettingsAiMcpContentProps) => {
  const {
    addServer,
    canAddServer,
    cancelEditServer,
    canSaveDraft,
    editServer,
    editingDraft,
    editingServerId,
    filteredServers,
    pendingIds,
    query,
    removeServer,
    saveEditedServer,
    servers,
    setEditingDraft,
    setQuery,
    toggleServer,
  } = content;

  return (
    <section className="lyra-settings-ai-stack lyra-settings-ai-skills-page">
      <div className="lyra-settings-ai-models-panel">
        <form
          className="lyra-settings-ai-page-header"
          onSubmit={(event) => {
            event.preventDefault();
            addServer();
          }}
        >
          <AppSearchField
            ariaLabel={labels.mcpTitle}
            className="lyra-settings-ai-model-search"
            placeholder={labels.mcpSearchPlaceholder}
            value={query}
            onValueChange={setQuery}
          />
          <AppButton
            type="submit"
            variant="default"
            size="md"
            disabled={!canAddServer}
          >
            {labels.mcpAddServer}
          </AppButton>
        </form>

        {errorMessage === null ? null : (
          <AppStatusMessage className="lyra-settings-ai-error lyra-app-status-message-boxed" tone="error" role="alert">
            {errorMessage}
          </AppStatusMessage>
        )}

        {filteredServers.length === 0 ? (
          <AppEmptyState
            density="compact"
            description={labels.mcpEmptyDescription}
            icon={false}
            role="status"
            title={servers.length === 0 ? labels.mcpEmptyTitle : labels.mcpDisconnected}
          />
        ) : (
          <div className="lyra-settings-ai-skill-list">
            {filteredServers.map((server) => (
              <div className="lyra-settings-ai-mcp-item" key={server.id}>
                <SettingsAiMcpServerCard
                  labels={labels}
                  onEdit={editServer}
                  onRemove={removeServer}
                  onToggle={toggleServer}
                  pending={pendingIds.has(`server:${server.id}`)}
                  server={server}
                />
                {editingServerId === server.id && editingDraft !== null ? (
                  <SettingsAiMcpEditor
                    canSave={canSaveDraft}
                    draft={editingDraft}
                    labels={labels}
                    onCancel={cancelEditServer}
                    onDraftChange={setEditingDraft}
                    onSave={() => saveEditedServer(server)}
                  />
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
