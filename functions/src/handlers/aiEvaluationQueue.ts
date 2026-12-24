import * as logger from "firebase-functions/logger";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { adminDb, nowIso } from "../firebaseAdmin";
import {
  AiNotReadyError,
  gradeAnswers,
  type AnswerIn,
  type GradedAnswers,
  type QuestionIn,
} from "../lib/gradeAnswers";
import { REGION } from "../region";

/**
 * AI marks for many answer sheets, without a browser that has to stay open.
 * Staff add one document per sheet to `ai_evaluations` (its id is the
 * evaluation's) with status "queued". Each starts this function, which writes
 * the proposed marks into the same document. Trainees cannot read it: they see
 * marks only after staff have saved them in `trainee_evaluations`.
 */
const AI_EVALUATIONS = "ai_evaluations";
const PASS_PERCENT = 60;

/** Waits before another try when the AI service is busy. */
const RETRY_WAITS_MS = [15_000, 60_000];
const BUSY_RE = /rate limit|too many requests|quota|overloaded|time(d )?\s?out|aborted|unavailable|HTTP (429|5\d\d)/i;

type Row = Record<string, unknown>;

class NotPossibleError extends Error {}

/** One answer sheet as the graders need it, with the staff-only answer key. */
async function readSheet(evaluationId: string, trainingRequestId: unknown) {
  const [evaluationSnap, keysSnap] = await Promise.all([
    adminDb.collection("trainee_evaluations").doc(evaluationId).get(),
    adminDb.collection("trainee_evaluation_keys").doc(evaluationId).get(),
  ]);
  const evaluation = evaluationSnap.data();
  if (!evaluation || evaluation.training_request_id !== trainingRequestId) {
    throw new NotPossibleError("This answer sheet no longer exists.");
  }
  if (evaluation.status !== "submitted") {
    throw new NotPossibleError(
      evaluation.status === "evaluated"
        ? "This answer sheet is already evaluated."
        : "The trainee has not submitted this answer sheet.",
    );
  }
  const keys = (keysSnap.data()?.answer_keys ?? {}) as Record<string, unknown>;
  const questions = ((evaluation.questions ?? []) as QuestionIn[]).map((q) =>
    typeof keys[q.id] === "number"
      ? { ...q, correctOptionIndex: keys[q.id] as number }
      : q,
  );
  if (questions.length === 0) {
    throw new NotPossibleError("This answer sheet has no questions.");
  }
  const programme =
    typeof evaluation.programme_id === "string" && evaluation.programme_id
      ? await adminDb
          .collection("training_programmes")
          .doc(evaluation.programme_id)
          .get()
      : null;
  return {
    submittedAt: (evaluation.submitted_at ?? null) as string | null,
    programmeTitle: String(programme?.data()?.title || "Training").slice(0, 200),
    questions,
    answers: (evaluation.answers ?? []) as AnswerIn[],
  };
}

async function gradeWithRetries(
  sheet: Parameters<typeof gradeAnswers>[0],
  waits: number[],
): Promise<GradedAnswers> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await gradeAnswers(sheet);
    } catch (err) {
      const busy = err instanceof Error && BUSY_RE.test(err.message);
      if (err instanceof AiNotReadyError || !busy || attempt >= waits.length) {
        throw err;
      }
      await new Promise((done) => setTimeout(done, waits[attempt]));
    }
  }
}

/**
 * Marks one queued answer sheet. `requestedAt` names the request: a request
 * made again meanwhile has another one, and its result must not be replaced.
 */
export async function runQueuedEvaluation(
  evaluationId: string,
  requestedAt: string,
  waits: number[] = RETRY_WAITS_MS,
): Promise<void> {
  const ref = adminDb.collection(AI_EVALUATIONS).doc(evaluationId);

  /** Writes only while the document still holds this request in `from`. */
  const move = (from: string, change: Row) =>
    adminDb.runTransaction(async (tx) => {
      const row = (await tx.get(ref)).data();
      if (row?.requested_at !== requestedAt || row.status !== from) return null;
      tx.update(ref, change);
      return row;
    });

  // The same event can arrive twice: only the first finds it still queued.
  const job = await move("queued", { status: "running", started_at: nowIso() });
  if (!job) return;

  try {
    const { submittedAt, ...sheet } = await readSheet(
      evaluationId,
      job.training_request_id,
    );
    const graded = await gradeWithRetries(
      { ...sheet, passPercent: PASS_PERCENT },
      waits,
    );
    await move("running", {
      status: "done",
      finished_at: nowIso(),
      submitted_at: submittedAt,
      question_evaluations: graded.questionEvaluations.map((q) => ({
        ...q,
        feedback: q.feedback ?? null,
      })),
      score: graded.totalScore,
      max_score: graded.maxScore,
      passed: graded.passed,
      notes: graded.summaryNotes,
      unscored_count: graded.unscoredCount,
    });
  } catch (err) {
    if (!(err instanceof NotPossibleError || err instanceof AiNotReadyError)) {
      logger.error("AI evaluation failed", { evaluationId, err });
    }
    await move("running", {
      status: "failed",
      finished_at: nowIso(),
      error: (err instanceof Error ? err.message : "AI evaluation failed.").slice(
        0,
        300,
      ),
    });
  }
}

export const evaluateQueuedAnswers = onDocumentWritten(
  {
    region: REGION,
    document: `${AI_EVALUATIONS}/{id}`,
    // Room for the waits above; the AI service alone may take two minutes.
    timeoutSeconds: 540,
    memory: "512MiB",
    // Mostly waiting for the AI service: see the CPU limit in
    // notificationEvents.ts. Five sheets at a time keeps within its rate limit.
    cpu: "gcf_gen1",
    concurrency: 1,
    maxInstances: 5,
    // Sheets that find all five busy are delivered again later.
    retry: true,
  },
  async (event) => {
    const after = event.data?.after.data();
    if (after?.status !== "queued" || typeof after.requested_at !== "string") {
      return;
    }
    await runQueuedEvaluation(event.params.id, after.requested_at);
  },
);
