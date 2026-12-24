import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  where,
} from "firebase/firestore";
import { firestore } from "@/lib/firebase/config";
import type {
  TraineeEvaluation,
  TraineeQuestionEvaluation,
} from "@/lib/firebase/types";

/**
 * AI marks for many answer sheets. The browser only adds a request per sheet;
 * the server (functions/src/handlers/aiEvaluationQueue.ts) does the work, so
 * the page can be closed. Trainees cannot read these documents: they see marks
 * once staff save them.
 */
const AI_EVALUATIONS = "ai_evaluations";

/** The server gives up after nine minutes, so one that runs longer has died. */
const STOPPED_AFTER_MS = 10 * 60 * 1000;

/** Sheets written at once when there are many. */
const PARALLEL = 20;

export type AiEvaluation = {
  id: string;
  training_request_id: string;
  status: "queued" | "running" | "done" | "failed";
  requested_by: string;
  requested_at: string;
  started_at?: string;
  submitted_at?: string | null;
  question_evaluations?: Array<
    Omit<TraineeQuestionEvaluation, "feedback"> & { feedback?: string | null }
  >;
  score?: number;
  max_score?: number;
  passed?: boolean;
  notes?: string;
  unscored_count?: number;
  error?: string;
};

export type AiMarks =
  | { state: "working" }
  | { state: "ready"; result: AiEvaluation }
  | { state: "failed"; error: string };

type Sheet = Pick<
  TraineeEvaluation,
  "id" | "training_request_id" | "status" | "submitted_at"
>;

/** What AI has for a sheet; null when nothing was asked or it is out of date. */
export function aiMarksFor(
  sheet: Sheet,
  evaluation: AiEvaluation | undefined,
  now = Date.now(),
): AiMarks | null {
  if (!evaluation || sheet.status !== "submitted") return null;
  switch (evaluation.status) {
    case "queued":
      return { state: "working" };
    case "running":
      return now - Date.parse(evaluation.started_at ?? "") > STOPPED_AFTER_MS
        ? { state: "failed", error: "AI stopped before it finished." }
        : { state: "working" };
    case "failed":
      return { state: "failed", error: evaluation.error || "AI evaluation failed." };
    case "done":
      // Marks for answers that were replaced by a new test do not count.
      return (evaluation.submitted_at ?? null) === (sheet.submitted_at ?? null)
        ? { state: "ready", result: evaluation }
        : null;
  }
}

/** One training's AI marks, kept up to date until the returned function runs. */
export function watchAiEvaluations(
  trainingRequestId: string,
  onChange: (byEvaluation: Map<string, AiEvaluation>) => void,
  onError: (message: string) => void,
): () => void {
  return onSnapshot(
    query(
      collection(firestore, AI_EVALUATIONS),
      where("training_request_id", "==", trainingRequestId),
    ),
    (snap) =>
      onChange(new Map(snap.docs.map((d) => [d.id, d.data() as AiEvaluation]))),
    (err) => onError(err.message),
  );
}

/** Runs one write per sheet and returns the sheets that could not be written. */
async function forEachSheet<T extends Sheet>(
  sheets: T[],
  write: (sheet: T) => Promise<void>,
): Promise<{ failed: T[]; error: string | null }> {
  const failed: T[] = [];
  let error: string | null = null;
  for (let i = 0; i < sheets.length; i += PARALLEL) {
    await Promise.all(
      sheets.slice(i, i + PARALLEL).map(async (sheet) => {
        try {
          await write(sheet);
        } catch (err) {
          failed.push(sheet);
          error ??= err instanceof Error ? err.message : "Please try again.";
        }
      }),
    );
  }
  return { failed, error };
}

/** Asks the server for AI marks. Also used to ask again after a failure. */
export function requestAiMarks<T extends Sheet>(sheets: T[], staffId: string) {
  return forEachSheet(sheets, (sheet) =>
    setDoc(doc(firestore, AI_EVALUATIONS, sheet.id), {
      id: sheet.id,
      training_request_id: sheet.training_request_id,
      status: "queued",
      requested_by: staffId,
      requested_at: new Date().toISOString(),
    }),
  );
}

/** Makes the AI's marks the trainees' result, as if staff had typed them. */
export function saveAiMarks<T extends Sheet>(
  sheets: T[],
  results: Map<string, AiEvaluation>,
  staffId: string,
) {
  return forEachSheet(sheets, (sheet) =>
    runTransaction(firestore, async (tx) => {
      const evaluationRef = doc(firestore, "trainee_evaluations", sheet.id);
      const current = (await tx.get(evaluationRef)).data();
      const marks = aiMarksFor(
        { ...sheet, ...(current as Partial<Sheet> | undefined) },
        results.get(sheet.id),
      );
      // Someone else evaluated it, or sent a new test, since the page loaded.
      if (!current || marks?.state !== "ready") {
        throw new Error("This answer sheet changed. Open the training again.");
      }
      const { result } = marks;
      const now = new Date().toISOString();
      tx.update(evaluationRef, {
        question_evaluations: (result.question_evaluations ?? []).map(
          ({ feedback, ...rest }) => (feedback ? { ...rest, feedback } : rest),
        ),
        score: result.score ?? 0,
        max_score: result.max_score ?? 0,
        passed: result.passed === true,
        evaluator_notes: result.notes?.trim() || null,
        status: "evaluated",
        evaluated_by: staffId,
        evaluated_at: now,
        updated_at: now,
      });
      tx.delete(doc(firestore, AI_EVALUATIONS, sheet.id));
    }),
  );
}
