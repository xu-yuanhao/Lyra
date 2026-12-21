import {
  createFirstPartyAppModule,
  FirstPartyNestedAppSlot,
  LyraAppState,
  useFirstPartySurfaceContext,
  type FirstPartySurfaceProps
} from "@lyra/first-party-app-kit";

import { agentCommandHandlers, labels } from "./surface-model";
import { useAgentPlan } from "./use-agent-plan";
import { useAgentHistory } from "./use-agent-history";
import { useAgentProjectTree } from "./use-agent-project-tree";
import { useAgentSession } from "./use-agent-session";
import { useAgentGit } from "./use-agent-git";

const SurfaceState = ({
  message,
  onRetry
}: {
  readonly message: string;
  readonly onRetry?: () => void;
}) => {
  const { presentation } = useFirstPartySurfaceContext();
  const copy = labels(presentation.locale);
  return (
    <LyraAppState
      kind={onRetry === undefined ? "loading" : "error"}
      title={message}
      {...(onRetry === undefined ? {} : { actionLabel: copy.retry, onAction: onRetry })}
    />
  );
};

const PreviewFooter = () => {
  const { presentation } = useFirstPartySurfaceContext();
  return (
    <p className="lyra-app-module-muted" style={{ margin: "8px 12px 10px" }}>
      {labels(presentation.locale).basicPreview}
    </p>
  );
};

const AgentSessionSurface = (props: FirstPartySurfaceProps) => <AgentSessionView {...useAgentSession(props)} />;

const AgentSessionView = ({ copy, conversation, draft, setDraft, error, busy, refresh, create, canSubmit, submit }: ReturnType<typeof useAgentSession>) => {
  if (error !== null && conversation === null) {
    return <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }}><SurfaceState message={error} onRetry={() => void refresh()} /></section>;
  }
  if (conversation === null) {
    return (
      <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }}>
        <SurfaceState message={copy.unavailable} />
        <div style={{ textAlign: "center", marginBottom: 18 }}>
          <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={create}>{copy.create}</button>
        </div>
        <PreviewFooter />
      </section>
    );
  }

  return (
    <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }} aria-label={copy.create}>
      <header className="lyra-app-module-toolbar">
        <strong>{conversation.title}</strong>
        <span className="lyra-app-module-muted" style={{ flex: 1 }} />
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" disabled={busy} onClick={() => void refresh()}>{copy.refresh}</button>
        {conversation.cancel !== null ? (
          <button
            className="lyra-ui-button lyra-ui-button-destructive lyra-ui-button-size-sm"
            disabled={busy}
            onClick={conversation.cancel}
          >
            {copy.cancelTurn}
          </button>
        ) : null}
      </header>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 260px", minHeight: 0, flex: 1 }}>
        <main style={{ display: "flex", flexDirection: "column", minHeight: 0, padding: 12, gap: 10 }}>
          <div className="lyra-app-module-muted">
            {conversation.statusLine}
          </div>
          <div style={{ overflow: "auto", flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
            {conversation.messages.length === 0 ? <SurfaceState message={copy.noMessages} /> : conversation.messages.map((message) => (
              <article key={message.id} className="lyra-app-module-card">
                <strong style={{ fontSize: 12 }}>{message.role}</strong>
                <p style={{ margin: "6px 0 0", whiteSpace: "pre-wrap" }}>{message.text}</p>
              </article>
            ))}
          </div>
          <form onSubmit={(event) => { event.preventDefault(); submit(); }} style={{ display: "flex", gap: 8 }}>
            <textarea
              className="lyra-ui-textarea"
              aria-label={copy.draft}
              value={draft}
              onChange={(event) => {
                const next = event.currentTarget.value;
                setDraft(next);
              }}
              placeholder={copy.draft}
              rows={3}
              style={{ flex: 1 }}
            />
            <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" type="submit" disabled={!canSubmit}>
              {copy.send}
            </button>
          </form>
          {error === null ? null : <p role="alert" style={{ color: "var(--lyra-status-error)" }}>{error}</p>}
        </main>
        <aside className="lyra-app-module-aside" data-edge="end">
          <h2 style={{ fontSize: 14 }}>{copy.todos}</h2>
          {conversation.todos.map((todo) => (
            <p key={todo.id} style={{ margin: "7px 0" }}>
              <span className="lyra-app-module-muted">{todo.status}</span> {todo.content}
            </p>
          ))}
          <h2 style={{ fontSize: 14 }}>{copy.tools}</h2>
          {conversation.recentTools.map((tool) => (
            <p key={tool.id} style={{ margin: "7px 0" }}>
              <span className="lyra-app-module-muted">{tool.status}</span> {tool.label}
            </p>
          ))}
        </aside>
      </div>
      <PreviewFooter />
    </section>
  );
};

const AgentHistorySurface = (props: FirstPartySurfaceProps) => <AgentHistoryView {...useAgentHistory(props)} />;

const AgentHistoryView = ({ copy, preview, query, setQuery, filters, error, busy, refresh, rows }: ReturnType<typeof useAgentHistory>) => {
  return (
    <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }} aria-label={copy.history}>
      <header className="lyra-app-module-toolbar">
        <strong>{copy.history}</strong>
        <input
          className="lyra-ui-input"
          aria-label={copy.search}
          value={query}
          onChange={(event) => {
            const next = event.currentTarget.value;
            setQuery(next);
          }}
          placeholder={copy.search}
        />
        {filters.map((filter) => (
          <button
            key={filter.id}
            className="lyra-ui-button lyra-ui-button-ghost lyra-ui-button-size-sm"
            aria-pressed={filter.active}
            onClick={filter.select}
          >
            {filter.label}
          </button>
        ))}
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={() => void refresh()}>{copy.refresh}</button>
      </header>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(240px, 34%) minmax(0, 1fr)", minHeight: 0, flex: 1 }}>
        <aside className="lyra-app-module-aside">
          {rows.length === 0 ? <SurfaceState message={error ?? copy.noSessions} /> : rows.map((session) => (
            <article key={session.id} className="lyra-app-module-card" style={{ marginBottom: 8 }}>
              <button
                className="lyra-ui-button lyra-ui-button-ghost lyra-ui-button-size-sm lyra-app-module-nav"
                data-active={session.active ? "true" : undefined}
                disabled={busy}
                onClick={session.select}
              >
                <strong>{session.title}</strong>
                <div className="lyra-app-module-muted">{session.details}</div>
                <div className="lyra-app-module-muted">{session.workingDir}</div>
              </button>
              <div style={{ display: "flex", gap: 5, marginTop: 7, flexWrap: "wrap" }}>
                <button
                  className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
                  disabled={busy}
                  onClick={session.toggleSaved}
                >
                  {session.savedLabel}
                </button>
                <button
                  className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
                  disabled={busy}
                  onClick={session.toggleArchived}
                >
                  {session.archiveLabel}
                </button>
                <button
                  className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
                  disabled={busy}
                  onClick={session.rename}
                >
                  {copy.rename}
                </button>
                <button
                  className="lyra-ui-button lyra-ui-button-destructive lyra-ui-button-size-sm"
                  disabled={busy}
                  onClick={session.remove}
                >
                  {copy.delete}
                </button>
              </div>
            </article>
          ))}
        </aside>
        <main style={{ overflow: "auto", padding: 12 }}>
          {preview === null ? <SurfaceState message={copy.preview} /> : (
            <>
              <h1 style={{ fontSize: 18 }}>{preview.title}</h1>
              <p className="lyra-app-module-muted">{preview.details}</p>
              {preview.messages.map((message) => (
                <article key={message.id} className="lyra-app-module-card" style={{ marginBottom: 8 }}>
                  <strong style={{ fontSize: 12 }}>{message.role}</strong>
                  <p style={{ whiteSpace: "pre-wrap", marginBottom: 0 }}>{message.text}</p>
                </article>
              ))}
            </>
          )}
          {error === null ? null : <p role="alert">{error}</p>}
        </main>
      </div>
      <PreviewFooter />
    </section>
  );
};

const AgentProjectTreeSurface = (props: FirstPartySurfaceProps) => <AgentProjectTreeView {...useAgentProjectTree(props)} />;

const AgentProjectTreeView = ({ copy, project, error, refresh, editorChild, persistEditorChild }: ReturnType<typeof useAgentProjectTree>) => {
  if (error !== null && project === null) {
    return <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }}><SurfaceState message={error} onRetry={() => void refresh()} /></section>;
  }
  if (project === null) {
    return <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }}><SurfaceState message={copy.loading} /><PreviewFooter /></section>;
  }
  return (
    <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }} aria-label={copy.project}>
      <header className="lyra-app-module-toolbar">
        <strong>{project.title}</strong>
        <span className="lyra-app-module-muted" style={{ flex: 1 }}>{project.rootPath}</span>
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={() => void refresh()}>{copy.refresh}</button>
      </header>
      <main style={{
        display: "grid",
        gridTemplateColumns: editorChild === null ? "1fr" : "minmax(220px, 32%) minmax(0, 1fr)",
        minHeight: 0,
        flex: 1
      }}>
        <div style={{ overflow: "auto", padding: 12 }}>
          {project.rows.length === 0 ? <SurfaceState message={copy.emptyProject} /> : project.rows.map((entry) => (
            <button
              key={entry.id}
              className="lyra-ui-button lyra-ui-button-ghost lyra-ui-button-size-sm lyra-app-module-nav"
              data-active={entry.active ? "true" : undefined}
              style={{ display: "flex", marginBottom: 6 }}
              onClick={entry.select}
            >
              <span className="lyra-app-module-muted" style={{ width: 90 }}>
                {entry.label}
              </span>
              <span>{entry.name}</span>
            </button>
          ))}
          {error === null ? null : <p role="alert">{error}</p>}
        </div>
        {editorChild === null ? null : (
          <FirstPartyNestedAppSlot
            slotId="project-editor"
            child={editorChild}
            onDescriptorChange={persistEditorChild}
            style={{ minHeight: 0, overflow: "hidden" }}
          />
        )}
      </main>
      <PreviewFooter />
    </section>
  );
};

const AgentPlanSurface = (props: FirstPartySurfaceProps) => {
  const model = useAgentPlan(props);
  return <AgentPlanView {...model} />;
};

const AgentPlanView = ({ copy, board, title, savedMarkdown, error, busy, editing, startEditing, cancelEditing, markdown, setMarkdown, retry, refresh, canApplyRevision, applyRevision }: ReturnType<typeof useAgentPlan>) => {
  if (board === null && error !== null) {
    return <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }}><SurfaceState message={error} onRetry={() => void retry()} /></section>;
  }
  if (board === null) {
    return <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }}><SurfaceState message={copy.loading} /><PreviewFooter /></section>;
  }
  return (
    <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }} aria-label={copy.plan}>
      <header className="lyra-app-module-toolbar">
        <strong>{title}</strong>
        <span className="lyra-app-module-muted" style={{ flex: 1 }}>{board.modeLabel}</span>
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" disabled={busy} onClick={() => void refresh()}>
          {copy.refresh}
        </button>
        {board.hasSelectedPlan ? (
          <button
            className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
            disabled={busy}
            onClick={startEditing}
          >
            {copy.edit}
          </button>
        ) : null}
      </header>
      <div style={{ display: "grid", gridTemplateColumns: board.showPlanList ? "300px minmax(0, 1fr)" : "1fr", minHeight: 0, flex: 1 }}>
        {board.showPlanList ? (
          <aside className="lyra-app-module-aside">
            <h2 style={{ fontSize: 14 }}>{copy.plans}</h2>
            {board.rows.length === 0 ? <SurfaceState message={copy.noPlans} /> : board.rows.map((summary) => (
              <article key={summary.id} className="lyra-app-module-card" style={{ marginBottom: 8 }}>
                <button
                  className="lyra-ui-button lyra-ui-button-ghost lyra-ui-button-size-sm lyra-app-module-nav"
                  data-active={summary.active ? "true" : undefined}
                  disabled={busy}
                  onClick={summary.open}
                >
                  <strong>{summary.title}</strong>
                  <div className="lyra-app-module-muted">{summary.status}</div>
                </button>
                <button
                  className="lyra-ui-button lyra-ui-button-destructive lyra-ui-button-size-sm"
                  style={{ marginTop: 7 }}
                  disabled={busy}
                  onClick={summary.requestDelete}
                >
                  {copy.delete}
                </button>
              </article>
            ))}
          </aside>
        ) : null}
        <main style={{ overflow: "auto", padding: 12 }}>
          {editing ? (
            <>
              <textarea
                className="lyra-ui-textarea"
                value={markdown}
                onChange={(event) => {
                  const next = event.currentTarget.value;
                  setMarkdown(next);
                }}
                rows={20}
                style={{ fontFamily: "var(--lyra-font-mono)" }}
              />
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button
                  className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
                  disabled={!canApplyRevision}
                  onClick={() => {
                    void applyRevision();
                  }}
                >
                  {copy.apply}
                </button>
                <button
                  className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
                  onClick={cancelEditing}
                >
                  {copy.discardEdit}
                </button>
              </div>
            </>
          ) : !board.hasSelectedPlan ? (
            <SurfaceState message={copy.noPlans} />
          ) : (
            <pre style={{ whiteSpace: "pre-wrap", margin: 0, fontFamily: "var(--lyra-font-mono)" }}>
              {savedMarkdown}
            </pre>
          )}
          {board.alert === null ? null : <p role="alert">{board.alert}</p>}
        </main>
      </div>
      <PreviewFooter />
    </section>
  );
};

const AgentGitSurface = (props: FirstPartySurfaceProps) => {
  const model = useAgentGit(props);
  return <AgentGitView {...model} />;
};

const AgentGitView = ({ copy, repository, preview, error, busy, refresh }: ReturnType<typeof useAgentGit>) => {
  if (repository === null && error !== null) {
    return <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }}><SurfaceState message={error} onRetry={() => void refresh()} /></section>;
  }
  if (repository === null) {
    return <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }}><SurfaceState message={copy.loading} /><PreviewFooter /></section>;
  }
  return (
    <section className="lyra-app-module" style={{ display: "flex", flexDirection: "column" }} aria-label={copy.git}>
      <header className="lyra-app-module-toolbar">
        <strong>{repository.title}</strong>
        <span className="lyra-app-module-muted" style={{ flex: 1 }}>
          {repository.summary}
        </span>
        <button className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm" onClick={() => void refresh()}>{copy.refresh}</button>
      </header>
      {repository.emptyMessage !== null ? <SurfaceState message={repository.emptyMessage} /> : (
        <div style={{ display: "grid", gridTemplateColumns: "340px minmax(0, 1fr)", minHeight: 0, flex: 1 }}>
          <aside className="lyra-app-module-aside">
            {repository.rows.map((entry) => (
              <article key={entry.path} className="lyra-app-module-card" style={{ marginBottom: 7 }}>
                <button
                  className="lyra-ui-button lyra-ui-button-ghost lyra-ui-button-size-sm lyra-app-module-nav"
                  data-active={entry.active ? "true" : undefined}
                  onClick={entry.inspect}
                >
                  {entry.label}
                </button>
                <div style={{ display: "flex", gap: 5, marginTop: 7 }}>
                  {entry.stage !== null ? (
                    <button
                      className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
                      disabled={busy}
                      onClick={entry.stage}
                    >
                      {copy.stage}
                    </button>
                  ) : null}
                  {entry.unstage !== null ? (
                    <button
                      className="lyra-ui-button lyra-ui-button-secondary lyra-ui-button-size-sm"
                      disabled={busy}
                      onClick={entry.unstage}
                    >
                      {copy.unstage}
                    </button>
                  ) : null}
                  <button
                    className="lyra-ui-button lyra-ui-button-destructive lyra-ui-button-size-sm"
                    disabled={busy}
                    onClick={entry.discard}
                  >
                    {copy.discard}
                  </button>
                </div>
              </article>
            ))}
          </aside>
          <main style={{ overflow: "auto", padding: 12 }}>
            {preview.kind === "message" ? (
              <SurfaceState message={preview.message} />
            ) : (
              <>
                <h2 style={{ fontSize: 14 }}>{preview.title}</h2>
                <pre style={{ whiteSpace: "pre", overflow: "auto", fontFamily: "var(--lyra-font-mono)" }}>
                  {preview.text}
                </pre>
              </>
            )}
            {error === null ? null : <p role="alert">{error}</p>}
          </main>
        </div>
      )}
      <PreviewFooter />
    </section>
  );
};

const contributions = {
  commands: [
    { id: "lyra.agent.refresh", title: "Refresh Agent surface", requiredCapability: "agent:read" },
    { id: "lyra.agent.new-session", title: "Create Agent session", requiredCapability: "agent:write" },
    { id: "lyra.agent.open-session", title: "Read Agent session", requiredCapability: "agent:read" },
    { id: "lyra.agent.refresh-plans", title: "Refresh Agent plans", requiredCapability: "agent:read" },
    { id: "lyra.agent.refresh-git", title: "Refresh Agent Git", requiredCapability: "agent:git" }
  ],
  status: [
    { id: "lyra.agent.runtime-status", title: "Agent runtime status" }
  ]
} as const;

export const lyraAppModule = createFirstPartyAppModule({
  componentId: "lyra.agent",
  version: __LYRA_APP_VERSION__,
  surfaces: {
    "agent-solo": {
      title: "Agent",
      description: "Work with a Lyra Agent session.",
      component: AgentSessionSurface
    },
    "agent-project-tree": {
      title: "Project",
      description: "Inspect and edit the Agent project tree.",
      component: AgentProjectTreeSurface
    },
    "agent-plan-board": {
      title: "Plan",
      description: "Review and update the active Agent plan.",
      component: AgentPlanSurface
    },
    "agent-git": {
      title: "Git",
      description: "Review repository status and changes.",
      component: AgentGitSurface
    },
    "agent-session-history": {
      title: "History",
      description: "Browse Agent and browser session history.",
      component: AgentHistorySurface
    }
  },
  contributions,
  commandHandlers: agentCommandHandlers
});

export default lyraAppModule;
