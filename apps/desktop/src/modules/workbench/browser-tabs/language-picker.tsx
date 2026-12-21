import type { KeyboardEvent } from "react";
import {
  Check,
  ChevronDown,
  CircleAlert,
  Download,
  Loader2,
  Search,
  Trash2
} from "@lyra/icons";

import {
  AppButton,
  AppIconButton,
  AppInput,
  AppPopover,
  AppPopoverContent,
  AppPopoverTrigger,
  AppStatusMessage,
  AppTooltip
} from "@renderer/ui/components";
import { useLanguagePicker, type LanguagePickerProps } from "./use-language-picker";

export const LanguagePicker = (props: LanguagePickerProps) => (
  <LanguagePickerView model={useLanguagePicker(props)} labels={props.labels} value={props.value} />
);

const LanguagePickerView = ({ model, labels, value }: Pick<LanguagePickerProps, "labels" | "value"> & {
  readonly model: ReturnType<typeof useLanguagePicker>;
}) => {
  const { open, query, setQuery, operations, errors, activeIndex, setActiveIndex, inputRef, listboxId, handleOpenChange, results, catalogError, installedLocales, current, select, remove } = model;

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      handleOpenChange(false);
      return;
    }
    if (results.length === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % results.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + results.length) % results.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const active = results[activeIndex] ?? results[0];
      if (active !== undefined) {
        void select(active);
      }
    }
  };

  return (
    <AppPopover open={open} onOpenChange={handleOpenChange}>
      <AppPopoverTrigger asChild>
        <AppButton
          className="lyra-language-picker-trigger"
          variant="outline"
          aria-label={labels.searchPlaceholder}
          aria-haspopup="listbox"
          aria-expanded={open}
        >
          <span className="lyra-language-picker-trigger-copy">{current.nativeName}</span>
          <ChevronDown aria-hidden="true" size={16} />
        </AppButton>
      </AppPopoverTrigger>
      <AppPopoverContent
        className="lyra-language-picker-popover"
        align="end"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <div className="lyra-language-picker-search">
          <Search aria-hidden="true" size={16} />
          <AppInput
            ref={inputRef}
            value={query}
            placeholder={labels.searchPlaceholder}
            role="combobox"
            aria-autocomplete="list"
            aria-controls={listboxId}
            aria-expanded={open}
            aria-activedescendant={
              results[activeIndex] === undefined
                ? undefined
                : `${listboxId}-${results[activeIndex]!.locale}`
            }
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
          />
        </div>
        <div id={listboxId} className="lyra-language-picker-results" role="listbox">
          {results.length === 0 ? (
            <AppStatusMessage
              className="lyra-language-picker-empty"
              role={catalogError === undefined ? undefined : "alert"}
              tone={catalogError === undefined ? "neutral" : "error"}
            >
              {catalogError ?? labels.noResults}
            </AppStatusMessage>
          ) : results.map((entry, index) => {
            const operation = operations[entry.locale];
            const error = errors[entry.locale];
            const selected = entry.locale === value;
            const isInstalled = entry.builtin || installedLocales.has(entry.locale);
            const downloadLabel = `${labels.download}: ${entry.nativeName}`;
            const removeLabel = `${labels.remove}: ${entry.nativeName}`;
            const operationLabel = operation === "removing"
              ? `${labels.removing}: ${entry.nativeName}`
              : `${labels.installing}: ${entry.nativeName}`;
            return (
              <div
                key={entry.locale}
                className="lyra-language-picker-option"
                data-active={index === activeIndex || undefined}
                data-selected={selected || undefined}
                onMouseMove={() => setActiveIndex(index)}
              >
                <AppButton
                  id={`${listboxId}-${entry.locale}`}
                  type="button"
                  variant="ghost"
                  size="sm"
                  role="option"
                  aria-selected={selected}
                  className="lyra-language-picker-option-select"
                  disabled={operation !== undefined}
                  onClick={() => {
                    void select(entry);
                  }}
                >
                  <span className="lyra-language-picker-option-copy">{entry.nativeName}</span>
                </AppButton>
                <span className="lyra-language-picker-option-actions">
                  {operation !== undefined ? (
                    <Loader2
                      className="lyra-language-picker-operation"
                      aria-label={operationLabel}
                      size={16}
                    />
                  ) : error !== undefined ? (
                    <AppTooltip content={error}>
                      <CircleAlert
                        className="lyra-language-picker-error"
                        aria-label={error}
                        size={16}
                      />
                    </AppTooltip>
                  ) : selected ? (
                    <Check
                      className="lyra-language-picker-current"
                      aria-label={entry.nativeName}
                      size={16}
                    />
                  ) : isInstalled ? (
                    <AppTooltip content={removeLabel}>
                      <AppIconButton
                        aria-label={removeLabel}
                        title={removeLabel}
                        tone="danger"
                        className="lyra-language-picker-action"
                        onClick={(event) => {
                          event.stopPropagation();
                          void remove(entry);
                        }}
                      >
                        <Trash2 aria-hidden="true" size={15} />
                      </AppIconButton>
                    </AppTooltip>
                  ) : (
                    <AppTooltip content={downloadLabel}>
                      <AppIconButton
                        aria-label={downloadLabel}
                        title={downloadLabel}
                        className="lyra-language-picker-action lyra-language-picker-action-download"
                        onClick={(event) => {
                          event.stopPropagation();
                          void select(entry);
                        }}
                      >
                        <Download aria-hidden="true" size={15} />
                      </AppIconButton>
                    </AppTooltip>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      </AppPopoverContent>
    </AppPopover>
  );
};
