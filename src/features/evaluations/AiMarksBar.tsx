import { useMemo, useState } from "react";
import { InfoHint } from "@/components/info-hint";
import {
  requestAiMarks,
  saveAiMarks,
  type AiMarks,
} from "@/lib/evaluations/ai-marks";
import { usesGeneralQuestions } from "@/lib/evaluations/question-paper";
import type { TraineeEvaluation } from "@/lib/firebase/types";
import type { useAiMarks } from "./use-ai-marks";

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** Above the trainees: AI marks for every answer sheet that has arrived. */
export function AiMarksBar<T extends TraineeEvaluation>({
  rows,
  ai,
  staffId,
  onSaved,
}: {
  rows: T[];
  ai: ReturnType<typeof useAiMarks>;
  staffId: string;
  onSaved: (message: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState<"asking" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { toAsk, working, ready } = useMemo(() => {
    const waiting = rows.filter(
      (r) =>
        r.status === "submitted" &&
        r.questions?.length &&
        // These tests need a real question paper first (Resend Link).
        !usesGeneralQuestions(r.questions),
    );
    const state = (r: T) => ai.marksFor(r)?.state;
    return {
      toAsk: waiting.filter((r) => !state(r) || state(r) === "failed"),
      working: waiting.filter((r) => state(r) === "working").length,
      ready: waiting.filter((r) => {
        const marks = ai.marksFor(r);
        // A question without marks has to be looked at by a person.
        return marks?.state === "ready" && !marks.result.unscored_count;
      }),
    };
  }, [rows, ai]);

  if (!toAsk.length && !working && !ready.length && !error) return null;

  async function ask() {
    setError(null);
    setBusy("asking");
    const { failed, error: reason } = await requestAiMarks(toAsk, staffId);
    setBusy(null);
    if (failed.length) {
      setError(
        `AI could not be asked about ${count(failed.length, "answer sheet", "answer sheets")}: ${reason}`,
      );
    }
  }

  async function save() {
    const passed = ready.filter((r) => ai.evaluations.get(r.id)?.passed).length;
    if (
      !window.confirm(
        `Save the AI marks of ${count(ready.length, "trainee", "trainees")}? ` +
          `${passed} passed, ${ready.length - passed} did not. ` +
          "The trainees will see their result.",
      )
    ) {
      return;
    }
    setError(null);
    setBusy("saving");
    const { failed, error: reason } = await saveAiMarks(
      ready,
      ai.evaluations,
      staffId,
    );
    const saved = ready.length - failed.length;
    if (failed.length) {
      setError(
        `The marks of ${count(failed.length, "trainee", "trainees")} could not be saved: ${reason}`,
      );
    }
    await onSaved(
      saved ? `AI marks saved for ${count(saved, "trainee", "trainees")}.` : "",
    );
    setBusy(null);
  }

  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center gap-2">
        {toAsk.length ? (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void ask()}
            className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50"
          >
            {busy === "asking"
              ? "Starting…"
              : `Evaluate All with AI (${toAsk.length})`}
          </button>
        ) : null}
        {ready.length ? (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void save()}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy === "saving" ? "Saving…" : `Save AI Marks (${ready.length})`}
          </button>
        ) : null}
        <InfoHint label="About AI marks for all trainees">
          AI marks every answer sheet that has arrived, five at a time. It goes
          on when you close this page. Trainees see nothing until you save the
          marks. Use Evaluate next to a name to check or change them first.
        </InfoHint>
        {working ? (
          <span role="status" className="text-xs font-medium text-slate-600">
            AI is evaluating {count(working, "answer sheet", "answer sheets")}…
          </span>
        ) : null}
      </div>
      {error || ai.error ? (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {error ?? `The AI marks could not be loaded: ${ai.error}`}
        </p>
      ) : null}
    </div>
  );
}

/** Under one trainee's Evaluate button. */
export function AiMarksNote({ marks }: { marks: AiMarks | null }) {
  if (!marks) return null;
  if (marks.state === "working") {
    return <span className="text-[10px] text-slate-500">AI is evaluating…</span>;
  }
  if (marks.state === "failed") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600">
        AI Failed
        <InfoHint label="Why AI failed">{marks.error}</InfoHint>
      </span>
    );
  }
  const { score, max_score, passed, unscored_count } = marks.result;
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-violet-700">
      AI: {score} / {max_score} · {passed ? "Passed" : "Not Passed"}
      {unscored_count ? (
        <InfoHint label="About these AI marks">
          AI gave no marks for {count(unscored_count, "question", "questions")}.
          Open Evaluate and mark {unscored_count === 1 ? "it" : "them"} yourself.
        </InfoHint>
      ) : null}
    </span>
  );
}
