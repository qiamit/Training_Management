import { useCallback, useEffect, useState } from "react";
import {
  aiMarksFor,
  watchAiEvaluations,
  type AiEvaluation,
} from "@/lib/evaluations/ai-marks";
import type { TraineeEvaluation } from "@/lib/firebase/types";

/** The AI marks of the opened training, live. */
export function useAiMarks(trainingRequestId: string | null) {
  const [evaluations, setEvaluations] = useState(new Map<string, AiEvaluation>());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEvaluations(new Map());
    setError(null);
    if (!trainingRequestId) return;
    return watchAiEvaluations(trainingRequestId, setEvaluations, setError);
  }, [trainingRequestId]);

  const marksFor = useCallback(
    (row: TraineeEvaluation) => aiMarksFor(row, evaluations.get(row.id)),
    [evaluations],
  );
  return { evaluations, marksFor, error };
}
