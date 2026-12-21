import { useEffect, useState } from "react";
import type { DecisionQuestion } from "../../core/types";

export const useDecisionAnswers = (
  questions: readonly DecisionQuestion[],
  onSubmit: (answers: Record<string, string>) => void | Promise<void>
) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [customInputs, setCustomInputs] = useState<Record<string, string>>({});
  const [customActive, setCustomActive] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setCurrentIndex((index) => Math.min(index, Math.max(questions.length - 1, 0)));
  }, [questions.length]);

  if (questions.length === 0) return null;

  const q = questions[currentIndex] ?? questions[0];
  if (q === undefined) return null;
  const questionText = q.displayQuestion ?? q.question;
  const detailText = q.displayDetail ?? q.detail;
  const hasMultipleQuestions = questions.length > 1;
  const canPrev = currentIndex > 0;
  const canNext = currentIndex < questions.length - 1;

  const customAllowed = q.options.length === 0 || q.allowCustomAnswer !== false;
  const isCustom = q.options.length === 0 || (customActive[q.id] ?? false);
  const customValue = customInputs[q.id] ?? "";
  const selectedOption = answers[q.id] ?? null;

  const allAnswered = questions.every((question) => {
    const ans = answers[question.id];
    return ans && ans.trim().length > 0;
  });

  const selectOption = (opt: string) => {
    if (!customAllowed && !hasMultipleQuestions) {
      void onSubmit({ [q.id]: opt });
      return;
    }
    setAnswers((a) => ({ ...a, [q.id]: opt }));
    setCustomActive((c) => ({ ...c, [q.id]: false }));
  };

  const activateCustom = () => {
    if (!customAllowed) return;
    setCustomActive((c) => ({ ...c, [q.id]: true }));
    setAnswers((a) => ({ ...a, [q.id]: customValue }));
  };

  const updateCustom = (val: string) => {
    setCustomInputs((c) => ({ ...c, [q.id]: val }));
    setAnswers((a) => ({ ...a, [q.id]: val }));
  };

  const handleSubmit = () => {
    if (!allAnswered) return;
    void onSubmit(answers);
  };

  return { currentIndex, setCurrentIndex, questionText, detailText, hasMultipleQuestions, canPrev, canNext, customAllowed, isCustom, customValue, selectedOption, allAnswered, selectOption, activateCustom, updateCustom, handleSubmit, options: q.options };
};
