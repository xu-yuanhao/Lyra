import type { CSSProperties } from "react";
import { ChevronLeft, ChevronRight, ArrowUp, HelpCircle, Info } from "@lyra/icons";
import { t } from "@workbench/i18n";
import type { DecisionQuestion } from "../../core/types";
import { AppButton, AppInput, AppTooltip } from "@renderer/ui/components";

import { useDecisionAnswers } from "./use-decision-answers";

export type { DecisionQuestion } from "../../core/types";

/**
 * Decision panel that sits above the lyra-agents-composer.
 * `progress` (0–1) controls how much of the body is revealed:
 *   0 = collapsed (question only), 1 = fully expanded.
 */
export function DecisionPanel({
  questions,
  onSubmit,
  onDismiss: _onDismiss,
  progress,
  onTap,
}: {
  questions: DecisionQuestion[];
  onSubmit: (answers: Record<string, string>) => void | Promise<void>;
  onDismiss: () => void;
  progress: number;
  onTap: () => void;
}) {
  const model = useDecisionAnswers(questions, onSubmit);
  if (!model) return null;
  const { currentIndex, setCurrentIndex, questionText, detailText, hasMultipleQuestions, canPrev, canNext, customAllowed, isCustom, customValue, selectedOption, allAnswered, selectOption, activateCustom, updateCustom, handleSubmit, options } = model;

  const isCollapsed = progress < 0.1;

  return (
    <div
      className="lyra-agents-decision-panel"
      onClick={isCollapsed ? onTap : undefined}
      style={{ cursor: isCollapsed ? "pointer" : undefined }}
    >
      {/* Header: always visible */}
      <div className="lyra-agents-decision-header">
        <span className="lyra-agents-decision-icon">
          <HelpCircle size={14} strokeWidth={2} />
        </span>
        <div className="lyra-agents-decision-title-block">
          <p className="lyra-agents-decision-question">{questionText}</p>
          {detailText ? <p className="lyra-agents-decision-detail">{detailText}</p> : null}
        </div>
        {hasMultipleQuestions ? (
          <div className="lyra-agents-decision-nav">
            <AppButton variant="ghost" size="sm"
              type="button"
              className="lyra-agents-decision-nav-btn"
              disabled={!canPrev}
              onClick={(e) => { e.stopPropagation(); setCurrentIndex((i) => i - 1); }}
              aria-label={t("decision.prevQuestion")}
            >
              <ChevronLeft size={14} strokeWidth={2.1} />
            </AppButton>
            <span className="lyra-agents-decision-counter">
              {currentIndex + 1}/{questions.length}
            </span>
            <AppButton variant="ghost" size="sm"
              type="button"
              className="lyra-agents-decision-nav-btn"
              disabled={!canNext}
              onClick={(e) => { e.stopPropagation(); setCurrentIndex((i) => i + 1); }}
              aria-label={t("decision.nextQuestion")}
            >
              <ChevronRight size={14} strokeWidth={2.1} />
            </AppButton>
          </div>
        ) : null}
      </div>

      {/* Body: height controlled by progress */}
      <div
        className="lyra-agents-decision-body"
        style={{
          maxHeight: `${progress * 520}px`,
          opacity: progress,
          pointerEvents: progress < 0.3 ? "none" : "auto",
          "--panel-progress": progress,
        } as CSSProperties}
      >
        <div className="lyra-agents-decision-body-content">
          <div className="lyra-agents-decision-options">
            {options.map((opt) => (
              <AppButton variant="ghost" size="sm"
                key={opt.value}
                type="button"
                className={`lyra-agents-decision-option ${selectedOption === opt.value && !isCustom ? "active" : ""}`}
                onClick={() => selectOption(opt.value)}
              >
                <span className="lyra-agents-decision-option-label">{opt.displayLabel ?? opt.label}</span>
                {(opt.displayDescription ?? opt.description) ? (
                  <AppTooltip
                    content={opt.displayDescription ?? opt.description}
                    contentClassName="lyra-agents-decision-option-tooltip"
                    delayDuration={160}
                    side="top"
                    sideOffset={8}
                  >
                    <span
                      className="lyra-agents-decision-option-info"
                      aria-label={opt.displayDescription ?? opt.description ?? ""}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Info size={12} strokeWidth={2} aria-hidden="true" />
                    </span>
                  </AppTooltip>
                ) : null}
              </AppButton>
            ))}
            {options.length > 0 && customAllowed ? (
              <AppButton variant="ghost" size="sm"
                type="button"
                className={`lyra-agents-decision-option lyra-agents-decision-option-custom ${isCustom ? "active" : ""}`}
                onClick={activateCustom}
              >
                {t("decision.custom")}
              </AppButton>
            ) : null}
          </div>

          <div className="lyra-agents-decision-answer-row">
            {isCustom && customAllowed ? (
              <AppInput
                className="lyra-agents-decision-custom-input"
                type="text"
                placeholder={t("decision.customPlaceholder")}
                value={customValue}
                onChange={(e) => updateCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && allAnswered) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                autoFocus
              />
            ) : (
              <span className="lyra-agents-decision-answer-spacer" aria-hidden="true" />
            )}
            <AppButton variant="ghost" size="sm"
              type="button"
              className="lyra-agents-decision-submit"
              disabled={!allAnswered}
              onClick={handleSubmit}
              aria-label={t("decision.submit")}
            >
              <ArrowUp size={14} strokeWidth={2.1} />
            </AppButton>
          </div>
        </div>
      </div>
    </div>
  );
}
