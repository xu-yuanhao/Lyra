import { useMemo, useState, type ReactNode } from "react";
import {
  Check,
  CheckCircle2,
  Circle,
  Clock3,
  ChevronDown,
  List,
  MessageSquare,
  Pencil,
  RotateCcw,
  Trash2,
  X,
  XCircle
} from "@lyra/icons";

import {
  AppButton,
  AppEmptyState,
  AppIconButton,
  AppInput,
  AppMenu,
  AppMenuContent,
  AppMenuItem,
  AppMenuLabel,
  AppMenuTrigger,
  AppStatusMessage,
  AppTextarea
} from "@renderer/ui/components";
import type {
  AgentPlanAnnotation,
  AgentPlanSnapshot,
  AgentProjectPlanSummary,
  AgentProjectTodoSnapshot,
  AgentTodoItem
} from "../../../shared/agent";
import { useWorkbenchTitlebarContribution } from "../shell/titlebar-context";
import { LyraMarkdown } from "../ai-panel/lyra-agents/features/rich-text/LyraMarkdown";
import { PlanTempChat } from "./temp-chat";
import { usePlanMarkdownRevision } from "./use-plan-markdown-revision";
import { usePlanResume } from "./use-plan-resume";
import { usePlanManagerActions } from "./use-plan-manager-actions";
import { usePlanDeleteConfirmation } from "./use-plan-delete-confirmation";
import type { AgentPlanBoardSurfaceProps } from "./types";
import {
  type EditableMarkdownBlock
} from "./markdown-blocks";

const statusClassName = (status: string): string => {
  const normalized = status.toLowerCase();
  if (normalized.includes("complete") || normalized === "done") return "is-done";
  if (normalized.includes("progress") || normalized === "running") return "is-running";
  if (normalized.includes("fail") || normalized.includes("reject")) return "is-failed";
  if (normalized.includes("skip") || normalized.includes("cancel")) return "is-muted";
  return "is-pending";
};

const TodoStatusIcon = ({ status }: { readonly status: string }) => {
  const normalized = status.toLowerCase();
  if (normalized.includes("complete") || normalized === "done") return <CheckCircle2 size={14} />;
  if (normalized.includes("fail") || normalized.includes("reject")) return <XCircle size={14} />;
  if (normalized.includes("progress") || normalized === "running") return <Clock3 size={14} />;
  return <Circle size={14} />;
};

const MarkdownPreview = ({
  labels,
  markdown,
  annotations,
  onRevise
}: {
  readonly labels: AgentPlanBoardSurfaceProps["labels"];
  readonly markdown: string;
  readonly annotations: readonly AgentPlanAnnotation[];
  readonly onRevise?: AgentPlanBoardSurfaceProps["onRevisePlan"];
}) => {
  const revision = usePlanMarkdownRevision(markdown, annotations, labels, onRevise);
  return <MarkdownPreviewContent labels={labels} revision={revision} />;
};

const MarkdownPreviewContent = ({ labels, revision }: {
  readonly labels: AgentPlanBoardSurfaceProps["labels"];
  readonly revision: ReturnType<typeof usePlanMarkdownRevision>;
}) => {
  const { blocks, annotationsForBlock, editingKey, commentingKey, draft, setDraft, busyKey, canRevise, startEdit, startComment, cancel, saveEdit, saveComment } = revision;

  const renderEditableShell = (
    block: EditableMarkdownBlock,
    content: JSX.Element
  ): JSX.Element => {
    const blockAnnotations = annotationsForBlock(block);
    const isEditing = editingKey === block.key;
    const isCommenting = commentingKey === block.key;
    const disabled = busyKey === block.key || !canRevise;
    return (
      <div key={block.key} className="lyra-agent-plan-board-line">
        <div className="lyra-agent-plan-board-line-content">
          {isEditing || isCommenting ? (
            <div className="lyra-agent-plan-board-line-editor">
              {isEditing && block.kind === "rich" ? (
                <AppTextarea
                  autoFocus
                  rows={Math.min(Math.max(draft.split("\n").length, 2), 12)}
                  className="lyra-agent-plan-board-line-input lyra-agent-plan-board-line-textarea"
                  placeholder={labels.editPlaceholder}
                  value={draft}
                  onChange={(event) => setDraft(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      cancel();
                    }
                  }}
                />
              ) : (
                <AppInput
                  autoFocus
                  className="lyra-agent-plan-board-line-input"
                  placeholder={isEditing ? labels.editPlaceholder : labels.commentPlaceholder}
                  value={draft}
                  onChange={(event) => setDraft(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      cancel();
                    }
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void (isEditing ? saveEdit(block) : saveComment(block));
                    }
                  }}
                />
              )}
              <AppIconButton
                className="lyra-agent-plan-board-line-icon-btn"
                type="button"
                disabled={disabled}
                title={labels.save}
                onClick={() => { void (isEditing ? saveEdit(block) : saveComment(block)); }}
              >
                <Check size={13} />
              </AppIconButton>
              <AppIconButton
                className="lyra-agent-plan-board-line-icon-btn"
                type="button"
                title={labels.cancel}
                onClick={cancel}
              >
                <X size={13} />
              </AppIconButton>
            </div>
          ) : content}
          {blockAnnotations.length > 0 ? (
            <div className="lyra-agent-plan-board-line-notes">
              {blockAnnotations.map((annotation) => (
                <div key={annotation.id} className={`lyra-agent-plan-board-line-note is-${annotation.kind}`}>
                  {annotation.text}
                </div>
              ))}
            </div>
          ) : null}
        </div>
        {canRevise && !isEditing && !isCommenting ? (
          <div className="lyra-agent-plan-board-line-actions">
            <AppIconButton
              className="lyra-agent-plan-board-line-icon-btn"
              type="button"
              title={labels.editLine}
              aria-label={labels.editLine}
              onClick={() => startEdit(block)}
            >
              <Pencil size={12} />
            </AppIconButton>
            <AppIconButton
              className="lyra-agent-plan-board-line-icon-btn"
              type="button"
              title={labels.commentLine}
              aria-label={labels.commentLine}
              onClick={() => startComment(block)}
            >
              <MessageSquare size={12} />
            </AppIconButton>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div className="lyra-agent-plan-board-markdown">
      {blocks.map((block) => {
        if (block.kind === "heading") {
          return renderEditableShell(
            block,
            <LyraMarkdown
              className="lyra-agent-plan-board-inline-markdown"
              content={`${"#".repeat(Math.min(block.level + 1, 5))} ${block.text}`}
            />
          );
        }
        if (block.kind === "list") {
          return renderEditableShell(
            block,
            <div className="lyra-agent-plan-board-list-row">
              <span className="lyra-agent-plan-board-list-marker">
                {block.taskState === "done" ? "✓" : block.taskState === "todo" ? "□" : "•"}
              </span>
              <LyraMarkdown
                className="lyra-agent-plan-board-inline-markdown"
                content={block.text}
              />
            </div>
          );
        }
        if (block.kind === "rich") {
          return renderEditableShell(
            block,
            <LyraMarkdown
              className="lyra-agent-plan-board-rich"
              content={block.text}
            />
          );
        }
        if (block.kind === "code") {
          return (
            <LyraMarkdown
              key={block.key}
              className="lyra-agent-plan-board-rich"
              content={`\`\`\`\n${block.text}\n\`\`\``}
            />
          );
        }
        return renderEditableShell(
          block,
          <LyraMarkdown
            className="lyra-agent-plan-board-inline-markdown"
            content={block.text}
          />
        );
      })}
    </div>
  );
};

const TodoList = ({
  todos,
  currentIndex
}: {
  readonly todos: readonly AgentTodoItem[];
  readonly currentIndex: number;
}) => (
  <div className="lyra-agent-plan-board-todo-list">
    {todos.map((todo, index) => {
      const className = [
        "lyra-agent-plan-board-todo-item",
        statusClassName(todo.status),
        index === currentIndex ? "is-current" : ""
      ].join(" ");
      return (
        <div key={todo.id} className={className}>
          <span className="lyra-agent-plan-board-todo-icon">
            <TodoStatusIcon status={todo.status} />
          </span>
          <span className="lyra-agent-plan-board-todo-content">{todo.content}</span>
          <span className="lyra-agent-plan-board-todo-meta">
            <span className="lyra-agent-plan-board-todo-status">{todo.status}</span>
          </span>
        </div>
      );
    })}
  </div>
);

type PlanTodoDetailProps = {
  readonly labels: AgentPlanBoardSurfaceProps["labels"];
  readonly plan: AgentPlanSnapshot;
  readonly todo: AgentProjectTodoSnapshot | null;
  readonly onRevisePlan?: AgentPlanBoardSurfaceProps["onRevisePlan"];
  readonly onResumePlan?: () => Promise<void>;
};

const PlanTodoDetail = ({ onResumePlan, ...props }: PlanTodoDetailProps) => {
  const resume = usePlanResume(props.plan.phase, onResumePlan);
  return <PlanTodoDetailContent {...props} resume={resume} />;
};

const PlanTodoDetailContent = ({ labels, plan, todo, onRevisePlan, resume }:
  Omit<PlanTodoDetailProps, "onResumePlan"> & {
    readonly resume: ReturnType<typeof usePlanResume>;
  }
) => {
  const { canShowResume, resuming, handleResume } = resume;
  return (
    <>
      {canShowResume ? (
        <div className="lyra-agent-plan-board-inline-actions">
          <span className="lyra-agent-plan-board-badge is-set-aside">{labels.setAsideBadge}</span>
          <AppButton
            type="button"
            className="lyra-agent-plan-board-resume-btn"
            variant="secondary"
            size="sm"
            disabled={resuming}
            onClick={() => { void handleResume(); }}
          >
            <RotateCcw size={13} />
            {labels.resumePlan}
          </AppButton>
        </div>
      ) : null}

      <main className={todo !== null && todo.todos.length > 0 ? "lyra-agent-plan-board-main has-todo" : "lyra-agent-plan-board-main"}>
        <section className="lyra-agent-plan-board-plan" aria-label={labels.plan}>
          <MarkdownPreview
            labels={labels}
            markdown={plan.markdown}
            annotations={plan.annotations}
            onRevise={onRevisePlan}
          />
        </section>
        {todo !== null && todo.todos.length > 0 ? (
          <section className="lyra-agent-plan-board-todo" aria-label={labels.todo}>
            <h2>
              <span className="lyra-agent-plan-board-todo-count">{todo.todos.length}</span>
              {labels.todo}
            </h2>
            <TodoList
              todos={todo.todos}
              currentIndex={todo.currentIndex}
            />
          </section>
        ) : null}
      </main>
    </>
  );
};

type PlanBoardNavigatorProps = {
  readonly labels: AgentPlanBoardSurfaceProps["labels"];
  readonly plans: readonly AgentProjectPlanSummary[];
  readonly selectedPlanId: string | null;
  readonly currentTitle: string;
  readonly loading: boolean;
  readonly onOpenPlan: ((planId: string) => Promise<void>) | undefined;
  readonly onDeletePlan: ((planId: string) => Promise<void>) | undefined;
};

const PlanBoardNavigator = ({ onOpenPlan, onDeletePlan, ...props }: PlanBoardNavigatorProps) => {
  const actions = usePlanManagerActions(onOpenPlan, onDeletePlan);
  return <PlanBoardNavigatorContent {...props} actions={actions} />;
};

const PlanBoardNavigatorContent = ({
  labels,
  plans,
  selectedPlanId,
  currentTitle,
  loading,
  actions
}: Omit<PlanBoardNavigatorProps, "onOpenPlan" | "onDeletePlan"> & {
  readonly actions: ReturnType<typeof usePlanManagerActions>;
}) => {
  const { busyPlanId, canOpenPlan, canDeletePlan, openPlan, deletePlan } = actions;
  const triggerTitle = currentTitle.trim().length > 0 ? currentTitle : labels.manager;
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <AppMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <AppMenuTrigger asChild>
        <AppButton
          type="button"
          variant="ghost"
          size="sm"
          className="lyra-agent-plan-board-chat-menu-trigger"
          aria-label={labels.manager}
          title={labels.manager}
        >
          <List size={13} strokeWidth={2.1} aria-hidden="true" />
          <span className="lyra-agent-plan-board-chat-menu-current">{triggerTitle}</span>
          <ChevronDown size={13} strokeWidth={2.1} aria-hidden="true" />
        </AppButton>
      </AppMenuTrigger>
      <AppMenuContent
        className="lyra-agent-plan-board-chat-menu"
        align="end"
        side="bottom"
        sideOffset={6}
      >
        <AppMenuLabel>{labels.manager}</AppMenuLabel>
        {plans.map((plan) => {
          const selected = selectedPlanId === plan.planId;
          const title = plan.title.trim().length > 0 ? plan.title : labels.openPlan;
          const busy = busyPlanId === plan.planId || loading;
          const openDisabled = busy || !canOpenPlan;
          return (
            <div
              key={plan.planId}
              className="lyra-agent-plan-board-chat-menu-plan"
            >
              <AppMenuItem
                className="lyra-app-menu-item-with-icon lyra-agent-plan-board-chat-menu-plan-open"
                disabled={openDisabled}
                data-active={selected ? "true" : undefined}
                onSelect={() => {
                  void openPlan(plan.planId);
                }}
              >
                <Check
                  size={14}
                  strokeWidth={1.8}
                  aria-hidden="true"
                  className={selected ? "lyra-agent-plan-board-plan-check is-selected" : "lyra-agent-plan-board-plan-check"}
                />
                <span className="lyra-app-menu-item-label">{title}</span>
              </AppMenuItem>
              {canDeletePlan ? (
                <AppIconButton
                  type="button"
                  className="lyra-agent-plan-board-chat-menu-delete"
                  tone="danger"
                  disabled={busy}
                  title={labels.deletePlan}
                  aria-label={labels.deletePlan}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                  }}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setMenuOpen(false);
                    void deletePlan(plan.planId);
                  }}
                >
                  <Trash2 size={13} />
                </AppIconButton>
              ) : null}
            </div>
          );
        })}
        {plans.length === 0 ? (
          <AppMenuItem disabled>
            <span className="lyra-app-menu-item-label">
              {loading ? labels.loading : labels.noPlans}
            </span>
          </AppMenuItem>
        ) : null}
      </AppMenuContent>
    </AppMenu>
  );
};

const PlanWorkspace = ({
  labels,
  plan,
  todo,
  chat,
  onRevisePlan,
  onResumePlan,
  plans,
  selectedPlanId,
  plansLoading = false,
  onOpenPlan,
  onDeletePlan
}: {
  readonly labels: AgentPlanBoardSurfaceProps["labels"];
  readonly plan: AgentPlanSnapshot | null;
  readonly todo: AgentProjectTodoSnapshot | null;
  readonly chat: ReactNode;
  readonly onRevisePlan?: AgentPlanBoardSurfaceProps["onRevisePlan"];
  readonly onResumePlan?: () => Promise<void>;
  readonly plans?: readonly AgentProjectPlanSummary[];
  readonly selectedPlanId: string | null;
  readonly plansLoading?: boolean;
  readonly onOpenPlan?: (planId: string) => Promise<void>;
  readonly onDeletePlan?: (planId: string) => Promise<void>;
}) => (
  <div className="lyra-agent-plan-board-workspace has-chat">
    <section className="lyra-agent-plan-board-workspace-document">
      {plan === null ? (
        <AppEmptyState
          className="lyra-agent-plan-board-empty"
          title={plansLoading ? labels.loading : labels.noPlans}
        />
      ) : (
        <PlanTodoDetail
          labels={labels}
          plan={plan}
          todo={todo}
          onRevisePlan={onRevisePlan}
          {...(onResumePlan === undefined ? {} : { onResumePlan })}
        />
      )}
    </section>
    <aside className="lyra-agent-plan-board-chat-rail lyra-agents-host">
      <header className="lyra-agent-plan-board-chat-header">
        <span className="lyra-agent-plan-board-chat-title">{labels.tempChatTitle}</span>
        {plans === undefined ? null : (
          <PlanBoardNavigator
            labels={labels}
            plans={plans}
            selectedPlanId={selectedPlanId}
            currentTitle={plan?.title ?? labels.manager}
            loading={plansLoading}
            onOpenPlan={onOpenPlan}
            onDeletePlan={onDeletePlan}
          />
        )}
      </header>
      {chat}
    </aside>
  </div>
);

export const AgentPlanBoardSurface = ({
  labels,
  state,
  desktopApi,
  onOpenManagedPlan,
  onDeleteManagedPlan,
  onResumePlan: resumePlan,
  onRevisePlan,
  openDialog
}: AgentPlanBoardSurfaceProps) => {
  const plan = state.mode === "detail" ? state.plan : state.selectedPlan;
  const renderChat = (snapshot: AgentPlanSnapshot | null) => (
    <PlanTempChat
      key={snapshot?.activePlanId ?? "none"}
      labels={labels}
      parentSessionId={state.agentSessionId}
      plan={snapshot}
      desktopApi={desktopApi}
      onApplyRevision={onRevisePlan}
    />
  );
  const confirmDeleteManagedPlan = usePlanDeleteConfirmation({
    state,
    labels,
    ...(onDeleteManagedPlan === undefined ? {} : { onDeleteManagedPlan }),
    ...(openDialog === undefined ? {} : { openDialog })
  });
  const titlebarContent = useMemo(() => (
    <div className="lyra-agent-plan-board-titlebar">
      <span>{state.title}</span>
      <span className="lyra-agent-plan-board-titlebar-meta">
        {state.mode === "detail" ? plan?.phase : labels.manager}
      </span>
    </div>
  ), [labels.manager, plan?.phase, state.mode, state.title]);
  useWorkbenchTitlebarContribution({
    ariaLabel: state.title,
    content: titlebarContent
  });

  const manager = state.mode === "manager" ? state : null;
  return (
    <PlanBoardFrame error={manager?.error ?? null}>
      <PlanWorkspace
        labels={labels}
        plan={plan}
        todo={state.mode === "manager" ? state.selectedProjectTodo : state.projectTodo}
        chat={renderChat(plan)}
        onRevisePlan={onRevisePlan}
        selectedPlanId={plan?.activePlanId ?? null}
        {...(manager === null ? {} : {
          plans: manager.plans,
          plansLoading: manager.loading,
          ...(onOpenManagedPlan === undefined ? {} : { onOpenPlan: onOpenManagedPlan }),
          ...(confirmDeleteManagedPlan === undefined ? {} : { onDeletePlan: confirmDeleteManagedPlan })
        })}
        {...(resumePlan === undefined ? {} : { onResumePlan: resumePlan })}
      />
    </PlanBoardFrame>
  );
};

const PlanBoardFrame = ({ error, children }: {
  readonly error: string | null;
  readonly children: ReactNode;
}) => (
  <div className="lyra-agent-plan-board">
    {error !== null ? (
      <AppStatusMessage className="lyra-agent-plan-board-error lyra-app-status-message-boxed" role="alert" tone="error">
        {error}
      </AppStatusMessage>
    ) : null}
    {children}
  </div>
);
