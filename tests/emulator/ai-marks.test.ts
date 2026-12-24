import { createRequire } from "node:module";
import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import {
  aiMarksFor,
  requestAiMarks,
  saveAiMarks,
  watchAiEvaluations,
  type AiEvaluation,
} from "@/lib/evaluations/ai-marks";
import { firebaseAuth, firestore, usingEmulators } from "@/lib/firebase/config";
import type { TraineeEvaluation } from "@/lib/firebase/types";
import { NOW, organization, profile, PROJECT_ID, seed, startRules } from "./setup";

if (!usingEmulators) throw new Error("The app is not pointed at the emulators.");

// The built Cloud Function, on the emulator database.
process.env.GCLOUD_PROJECT = PROJECT_ID;
const { runQueuedEvaluation } = createRequire(import.meta.url)(
  "../../functions/lib/handlers/aiEvaluationQueue.js",
) as {
  runQueuedEvaluation(id: string, requestedAt: string, waits?: number[]): Promise<void>;
};

let env: RulesTestEnvironment;
let staff = "";
const realFetch = globalThis.fetch;

beforeAll(async () => {
  env = await startRules();
  const email = `${crypto.randomUUID()}@example.test`;
  staff = (await createUserWithEmailAndPassword(firebaseAuth, email, "Test!2026pass")).user.uid;
});
afterAll(async () => {
  await signOut(firebaseAuth);
  await env.cleanup();
});
afterEach(() => vi.unstubAllGlobals());

/** Stands in for the AI service; each answer is used once, the last one again. */
function aiAnswers(...replies: Array<() => Response>) {
  const prompts: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    if (!String(url).startsWith("https://api.openai.com/")) {
      return realFetch(url, init as RequestInit);
    }
    prompts.push(init.body);
    return replies[Math.min(prompts.length, replies.length) - 1]();
  });
  return prompts;
}

const marks = (awardedMarks: number) => () =>
  Response.json({
    choices: [
      {
        message: {
          content: JSON.stringify({
            questionEvaluations: [
              { questionId: "why", awardedMarks, feedback: "Clear.", isCorrect: true },
            ],
            summaryNotes: "Good work.",
          }),
        },
      },
    ],
  });
const busy = () => Response.json({ error: { message: "Rate limit reached" } }, { status: 429 });

const sheet = (id: string, extra = {}) => ({
  id,
  training_request_id: "training",
  programme_id: "iso",
  user_id: "learner",
  status: "submitted",
  submitted_at: NOW,
  questions: [
    { id: "pick", type: "mcq", text: "Pick one", marks: 2, options: ["Yes", "No"] },
    { id: "why", type: "text", text: "Say why", marks: 8 },
  ],
  answers: [
    { questionId: "pick", selectedOption: 1 },
    { questionId: "why", textAnswer: "Because it is audited." },
  ],
  created_at: NOW,
  ...extra,
});

beforeEach(async () => {
  await env.clearFirestore();
  await seed(env, {
    "organizations/platform-org": organization("platform-org", "platform"),
    "organizations/acme": organization("acme", "tenant"),
    "company_settings/platform-org": { org_id: "platform-org", ai_enabled: true, created_at: NOW },
    "company_ai_providers/p": {
      id: "p", org_id: "platform-org", provider: "openai", model_name: "test-model",
      api_key: "key", is_active: true, created_at: NOW,
    },
    [`profiles/${staff}`]: profile(staff, "employee", "platform-org"),
    "profiles/learner": profile("learner", "org_employee", "acme"),
    "training_programmes/iso": { id: "iso", title: "ISO 9001", created_at: NOW },
    "trainee_evaluations/a": sheet("a"),
    "trainee_evaluation_keys/a": {
      id: "a", training_request_id: "training", answer_keys: { pick: 1 },
    },
  });
});

const rowOf = async (id: string) =>
  (await getDoc(doc(firestore, "trainee_evaluations", id))).data() as TraineeEvaluation;
const jobOf = async (id: string) =>
  (await getDoc(doc(firestore, "ai_evaluations", id))).data() as AiEvaluation;

/** Asks as the page does, then runs the function as its trigger would. */
async function askAndRun(id: string, waits = [0, 0]) {
  expect((await requestAiMarks([await rowOf(id)], staff)).failed).toEqual([]);
  const { requested_at } = await jobOf(id);
  await runQueuedEvaluation(id, requested_at, waits);
  return jobOf(id);
}

it("AI marks wait for staff, and saving them gives the trainee a result", async () => {
  const prompts = aiAnswers(marks(5));
  const job = await askAndRun("a");
  expect(job).toMatchObject({
    status: "done", score: 7, max_score: 10, passed: true, unscored_count: 0, notes: "Good work.",
  });
  // The multiple choice question has a key, so AI is not asked about it.
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toContain("Because it is audited.");
  expect(prompts[0]).not.toContain("Pick one");
  expect(await rowOf("a")).toMatchObject({ status: "submitted" });
  expect(await rowOf("a")).not.toHaveProperty("score");

  const seen = await new Promise<Map<string, AiEvaluation>>((resolve, reject) => {
    const stop = watchAiEvaluations("training", (all) => {
      if (all.size) {
        resolve(all);
        setTimeout(() => stop());
      }
    }, reject);
  });
  const row = await rowOf("a");
  expect(aiMarksFor(row, seen.get("a"))?.state).toBe("ready");
  expect(await saveAiMarks([row], seen, staff)).toEqual({ failed: [], error: null });
  expect(await rowOf("a")).toMatchObject({
    status: "evaluated", score: 7, max_score: 10, passed: true, evaluated_by: staff,
    evaluator_notes: "Good work.",
    question_evaluations: [
      { questionId: "pick", awardedMarks: 2, isCorrect: true },
      { questionId: "why", awardedMarks: 5, feedback: "Clear.", isCorrect: true },
    ],
  });
  expect(await jobOf("a")).toBeUndefined();
});

it("a repeated event and a newer request do not mix up the marks", async () => {
  const prompts = aiAnswers(marks(5));
  const first = await askAndRun("a");
  await runQueuedEvaluation("a", first.requested_at);
  expect(prompts).toHaveLength(1);

  // Asked again while the first is still being marked.
  let finish = () => {};
  const slow = new Promise<void>((done) => (finish = done));
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (!String(url).startsWith("https://api.openai.com/")) return realFetch(url, init);
    await slow;
    return marks(1)();
  });
  await requestAiMarks([await rowOf("a")], staff);
  const running = runQueuedEvaluation("a", (await jobOf("a")).requested_at);
  await vi.waitFor(async () => expect((await jobOf("a")).status).toBe("running"));
  await requestAiMarks([await rowOf("a")], staff);
  finish();
  await running;
  expect((await jobOf("a")).status).toBe("queued");
});

it("tries again when the AI service is busy, then says what went wrong", async () => {
  expect(aiAnswers(busy, marks(8))).toEqual([]);
  expect(await askAndRun("a")).toMatchObject({ status: "done", score: 10 });

  const prompts = aiAnswers(busy);
  expect(await askAndRun("a")).toMatchObject({ status: "failed", error: "Rate limit reached" });
  expect(prompts).toHaveLength(3);

  const wrongKey = aiAnswers(() => Response.json({ error: { message: "Bad key" } }, { status: 401 }));
  expect(await askAndRun("a")).toMatchObject({ status: "failed", error: "Bad key" });
  expect(wrongKey).toHaveLength(1);
});

it("AI is on while a provider is active, whatever an old settings save wrote", async () => {
  await seed(env, {
    "company_settings/platform-org": { org_id: "platform-org", ai_enabled: false, created_at: NOW },
  });
  const prompts = aiAnswers(marks(5));
  expect(await askAndRun("a")).toMatchObject({ status: "done", score: 7 });

  await env.withSecurityRulesDisabled(async (admin) => {
    await updateDoc(doc(admin.firestore(), "company_ai_providers/p"), { is_active: false });
  });
  expect(await askAndRun("a")).toMatchObject({
    status: "failed", error: expect.stringContaining("AI is off"),
  });
  expect(prompts).toHaveLength(1);
});

it("marks nothing that is not waiting to be marked", async () => {
  const prompts = aiAnswers(marks(5));
  await seed(env, {
    "trainee_evaluations/open": sheet("open", { status: "in_progress" }),
    "trainee_evaluations/marked": sheet("marked", { status: "evaluated" }),
  });
  expect((await askAndRun("open")).error).toContain("not submitted");
  expect((await askAndRun("marked")).error).toContain("already evaluated");
  expect(prompts).toHaveLength(0);
});

it("a question AI skipped is counted, so nobody saves it unseen", async () => {
  aiAnswers(() => Response.json({ choices: [{ message: { content: '{"questionEvaluations":[]}' } }] }));
  expect(await askAndRun("a")).toMatchObject({ status: "done", score: 2, unscored_count: 1 });
});

it("marks for older answers or an evaluated sheet are not saved", async () => {
  aiAnswers(marks(5));
  const results = new Map([["a", await askAndRun("a")]]);
  const row = await rowOf("a");
  for (const change of [
    { submitted_at: "2026-12-24T06:00:00.000Z" },
    { submitted_at: NOW, status: "evaluated", score: 9 },
  ]) {
    await updateDoc(doc(firestore, "trainee_evaluations", "a"), change);
    const { failed } = await saveAiMarks([row], results, staff);
    expect(failed).toHaveLength(1);
    expect(await rowOf("a")).toMatchObject(change);
  }
});

it("trainees see nothing of it, and staff cannot write the marks themselves", async () => {
  aiAnswers(marks(5));
  const job = await askAndRun("a");
  const learner = env.authenticatedContext("learner").firestore();
  await assertFails(getDoc(doc(learner, "ai_evaluations/a")));
  const request = {
    id: "a", training_request_id: "training", status: "queued",
    requested_by: "learner", requested_at: NOW,
  };
  await assertFails(setDoc(doc(learner, "ai_evaluations/a"), request));

  const mine = doc(firestore, "ai_evaluations", "a");
  await assertFails(updateDoc(mine, { score: 10 }));
  await assertFails(setDoc(mine, { ...job, status: "done" }));
  await assertFails(setDoc(mine, request));
  await assertSucceeds(setDoc(mine, { ...request, requested_by: staff }));
});
