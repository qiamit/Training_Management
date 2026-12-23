import type { TraineeEvaluationQuestion } from "@/lib/firebase/types";

/**
 * Questions the online test can use from a saved question paper. Only papers
 * generated in the app store their questions; an uploaded file has none.
 */
export function flattenQuestionsFromAsset(contentJson: unknown): TraineeEvaluationQuestion[] {
  if (!contentJson || typeof contentJson !== "object") return [];
  const root = contentJson as {
    sections?: Array<{
      questions?: Array<{
        number?: number;
        text?: string;
        marks?: number;
        type?: string;
        options?: string[];
        correctOptionIndex?: number;
      }>;
    }>;
    questions?: TraineeEvaluationQuestion[];
  };
  if (Array.isArray(root.questions) && root.questions.length) {
    return root.questions.filter((q) => q.text?.trim()).map((q, i) => ({
      id: q.id || `q-${i + 1}`,
      text: q.text.trim(),
      marks: q.marks ?? 1,
      type: q.type === "mcq" || (q.options?.length ?? 0) > 0 ? "mcq" : "text",
      options: q.options,
      correctOptionIndex: q.correctOptionIndex,
    }));
  }
  const out: TraineeEvaluationQuestion[] = [];
  let n = 1;
  for (const section of root.sections ?? []) {
    for (const q of section.questions ?? []) {
      if (!q.text?.trim()) continue;
      const options = Array.isArray(q.options) ? q.options.map(String) : [];
      out.push({
        id: `q-${n}`,
        text: q.text.trim(),
        marks: Number(q.marks ?? 1) || 1,
        type: options.length >= 2 ? "mcq" : "text",
        options: options.length >= 2 ? options : undefined,
        correctOptionIndex:
          typeof q.correctOptionIndex === "number"
            ? q.correctOptionIndex
            : undefined,
      });
      n += 1;
    }
  }
  return out;
}

/**
 * Earlier versions silently sent these four general questions whenever a paper
 * could not be read. Recognised here so staff can spot tests already sent.
 */
const GENERAL_QUESTIONS = [
  /^What is the primary objective of .+\?$/,
  /^Which practice best supports effective application of .+\?$/,
  /^Who is responsible for applying learnings from .+ at work\?$/,
  /^In one sentence, describe one key takeaway from .+\.$/,
];

export function usesGeneralQuestions(
  questions: TraineeEvaluationQuestion[] | null | undefined,
): boolean {
  return (
    questions?.length === GENERAL_QUESTIONS.length &&
    GENERAL_QUESTIONS.every((pattern, i) => pattern.test(questions[i].text))
  );
}

/** True when both tests ask the same questions, so saved answers still fit. */
export function sameQuestions(
  a: TraineeEvaluationQuestion[] | null | undefined,
  b: TraineeEvaluationQuestion[],
): boolean {
  const shape = (list: TraineeEvaluationQuestion[]) =>
    JSON.stringify(list.map((q) => [q.id, q.text, q.type, q.options ?? []]));
  return shape(a ?? []) === shape(b);
}
