import type { TraineeEvaluationAnswer } from "@/lib/firebase/types";

export type SaveState =
  | "saved"
  | "saving"
  /** No answer from the server; it is tried again. */
  | "offline"
  /** The server refuses, for example after the test was submitted elsewhere. */
  | "refused";

const PAUSE_MS = 1200;
/** Saves at least this often while the person keeps typing. */
const LONGEST_WAIT_MS = 8000;
const SLOW_MS = 6000;
const RETRY_MS = 8000;

/**
 * Saves the latest value a moment after the last change, one save at a time,
 * and keeps trying while there is no connection.
 */
export function createAutosaver<T>(options: {
  save: (value: T) => Promise<void>;
  onState: (state: SaveState) => void;
}) {
  const { save, onState } = options;
  let waiting: { value: T; since: number } | null = null;
  let running = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function runIn(ms: number) {
    clearTimeout(timer);
    timer = setTimeout(() => void run(), ms);
  }

  async function run() {
    clearTimeout(timer);
    if (running || stopped || !waiting) return;
    const current = waiting;
    waiting = null;
    running = true;
    const slow = setTimeout(() => !stopped && onState("offline"), SLOW_MS);
    let failed = false;
    try {
      await save(current.value);
    } catch (err) {
      failed = true;
      waiting ??= current;
      if ((err as { code?: string }).code === "permission-denied") {
        stopped = true;
        onState("refused");
      }
    } finally {
      clearTimeout(slow);
      running = false;
    }
    if (stopped) return;
    if (failed) {
      onState("offline");
      runIn(RETRY_MS);
    } else if (waiting) {
      runIn(PAUSE_MS);
    } else {
      onState("saved");
    }
  }

  return {
    change(value: T) {
      if (stopped) return;
      const since = waiting?.since ?? Date.now();
      waiting = { value, since };
      onState("saving");
      runIn(Math.max(0, Math.min(PAUSE_MS, since + LONGEST_WAIT_MS - Date.now())));
    },
    /** Saves now instead of after the pause. */
    flush: () => void run(),
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

/*
 * Until the server has them, answers are also kept in this browser: they
 * survive a closed tab, a flat battery or a lost connection.
 */
type Draft = { answers: TraineeEvaluationAnswer[]; at: string };

const draftKey = (evaluationId: string) => `qi-test-answers-${evaluationId}`;

export function keepDraft(evaluationId: string, answers: TraineeEvaluationAnswer[]) {
  try {
    const draft: Draft = { answers, at: new Date().toISOString() };
    localStorage.setItem(draftKey(evaluationId), JSON.stringify(draft));
  } catch {
    // Storage is full or switched off: the answers are still saved online.
  }
}

export function dropDraft(evaluationId: string) {
  try {
    localStorage.removeItem(draftKey(evaluationId));
  } catch {
    // Nothing was kept.
  }
}

/** Answers kept in this browser that are newer than what the server has. */
export function newerDraft(
  evaluationId: string,
  savedAt: string | null | undefined,
): TraineeEvaluationAnswer[] | null {
  try {
    const draft = JSON.parse(
      localStorage.getItem(draftKey(evaluationId)) ?? "null",
    ) as Draft | null;
    if (!draft || !Array.isArray(draft.answers)) return null;
    return draft.at > (savedAt ?? "") ? draft.answers : null;
  } catch {
    return null;
  }
}
