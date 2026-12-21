import {
  AppButton,
  AppDialog,
  AppIconButton,
  AppInput
} from "@renderer/ui/components";
import { Check, Copy } from "@lyra/icons";
import type { FormEvent } from "react";
import { useCallback, useEffect, useId, useState } from "react";

import { useDialogCopy } from "./use-dialog-copy";

import type { GlobalDialogActionContext, GlobalDialogState } from "./types";

type GlobalDialogHostProps = {
  readonly state: GlobalDialogState;
  readonly onClose: () => void;
  readonly onSelectAction: (actionId: string, context?: GlobalDialogActionContext) => void;
};

const toActionLayoutClassName = (count: number): string => {
  if (count <= 1) {
    return "lyra-global-dialog-actions-1";
  }
  if (count === 2) {
    return "lyra-global-dialog-actions-2";
  }
  return "lyra-global-dialog-actions-3";
};

const DEFAULT_SOURCE_ICON_LABEL = "APP";

const resolveSourceIconLabel = (source: GlobalDialogState["source"]): string => {
  if (source === undefined) {
    return DEFAULT_SOURCE_ICON_LABEL;
  }

  if (source.iconLabel !== undefined) {
    return source.iconLabel;
  }

  const compactTitle = source.title.replace(/\s+/g, "");
  const fallback = compactTitle.slice(0, 2).toUpperCase();
  return fallback.length > 0 ? fallback : DEFAULT_SOURCE_ICON_LABEL;
};

export const GlobalDialogHost = ({
  state,
  onClose,
  onSelectAction
}: GlobalDialogHostProps) => {
  const { copiedItemId, onCopyItem } = useDialogCopy(state.isOpen);
  const [inputValue, setInputValue] = useState("");
  const formId = useId();

  useEffect(() => {
    if (state.isOpen === false) {
      setInputValue("");
    }
  }, [state.isOpen]);

  useEffect(() => {
    if (state.isOpen === false) {
      return;
    }
    setInputValue(state.input?.value ?? "");
  }, [state.input?.id, state.input?.value, state.isOpen]);

  const submitActionId = state.input?.submitActionId
    ?? state.actions.find((action) => action.tone === "primary")?.id
    ?? state.actions[0]?.id;

  const onSubmit = useCallback((event: FormEvent): void => {
    event.preventDefault();
    if (state.input === undefined || submitActionId === undefined) {
      return;
    }
    onSelectAction(submitActionId, { inputValue });
  }, [inputValue, onSelectAction, state.input, submitActionId]);

  const actionsClassName = [
    "lyra-global-dialog-actions",
    toActionLayoutClassName(state.actions.length)
  ].join(" ");
  const sourceIconLabel = resolveSourceIconLabel(state.source);
  const sourceIconTone = state.source?.iconTone ?? "default";
  const sourceIconClassName = [
    "lyra-global-dialog-source-icon",
    `lyra-global-dialog-source-icon-${sourceIconTone}`
  ].join(" ");

  const footer = state.actions.length > 0 ? (
    <footer className={actionsClassName}>
      {state.actions.map((action) => {
        const isSubmitAction =
          state.input !== undefined && action.id === submitActionId;

        return (
          <AppButton
            key={action.id}
            form={isSubmitAction ? formId : undefined}
            type={isSubmitAction ? "submit" : "button"}
            size="sm"
            variant={
              action.tone === "primary"
                ? "default"
                : action.tone === "danger"
                  ? "destructive"
                  : "secondary"
            }
            className={[
              "lyra-global-dialog-action",
              action.tone === "primary"
                ? "lyra-global-dialog-action-primary"
                : "",
              action.tone === "danger"
                ? "lyra-global-dialog-action-danger"
                : ""
            ]
              .filter((value) => value.length > 0)
              .join(" ")}
            disabled={action.disabled}
            onClick={isSubmitAction ? undefined : () => {
              onSelectAction(action.id, { inputValue });
            }}
          >
            {action.label}
          </AppButton>
        );
      })}
    </footer>
  ) : undefined;

  return (
    <AppDialog
      open={state.isOpen}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      title={state.title}
      description={state.description}
      contentClassName="lyra-global-dialog"
      bodyClassName="lyra-global-dialog-body"
      footer={footer}
    >
      <form
        id={formId}
        className="lyra-global-dialog-form"
        onSubmit={onSubmit}
        onDragStart={(event) => {
          event.preventDefault();
        }}
      >
        {state.source !== undefined ? (
          <section
            className="lyra-global-dialog-source"
            aria-label="global-dialog-source"
          >
            <span className={sourceIconClassName} aria-hidden="true">
              {sourceIconLabel}
            </span>
            <div className="lyra-global-dialog-source-meta">
              <strong>{state.source.title}</strong>
              {state.source.subtitle !== undefined ? (
                <small>{state.source.subtitle}</small>
              ) : null}
            </div>
          </section>
        ) : null}

        {state.input !== undefined ? (
          <label
            className="lyra-global-dialog-input"
            htmlFor={`global-dialog-${state.input.id}`}
          >
            <span>{state.input.label}</span>
            <AppInput
              id={`global-dialog-${state.input.id}`}
              autoFocus
              type={state.input.type ?? "text"}
              value={inputValue}
              placeholder={state.input.placeholder}
              onChange={(event) => {
                setInputValue(event.currentTarget.value);
              }}
            />
          </label>
        ) : null}

        {state.copyItems.length > 0 ? (
          <section
            className="lyra-global-dialog-copy-list"
            aria-label="global-dialog-copy-list"
          >
            {state.copyItems.map((item) => {
              const isCopied = copiedItemId === item.id;
              const copyLabel = isCopied
                ? state.copiedActionLabel
                : state.copyActionLabel;
              const copyClassName = isCopied
                ? "lyra-global-dialog-copy-action lyra-global-dialog-copy-action-copied"
                : "lyra-global-dialog-copy-action";

              return (
                <article
                  key={item.id}
                  className="lyra-global-dialog-copy-item"
                  aria-label={`global-dialog-copy-item-${item.id}`}
                >
                  <div className="lyra-global-dialog-copy-meta">
                    <strong>{item.label}</strong>
                    <code>{item.value}</code>
                  </div>
                  <AppIconButton
                    className={copyClassName}
                    active={isCopied}
                    aria-label={`${copyLabel} ${item.label}`}
                    title={`${copyLabel}: ${item.label}`}
                    onClick={() => {
                      onCopyItem(item.id, item.value);
                    }}
                  >
                    {isCopied ? (
                      <Check size={14} aria-hidden="true" />
                    ) : (
                      <Copy size={14} aria-hidden="true" />
                    )}
                  </AppIconButton>
                </article>
              );
            })}
          </section>
        ) : null}
      </form>
    </AppDialog>
  );
};
