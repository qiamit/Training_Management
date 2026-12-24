import { createRequire } from "node:module";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { firebaseAuth, usingEmulators } from "@/lib/firebase/config";
import { NOW, organization, profile, PROJECT_ID, seed, startRules } from "./setup";

if (!usingEmulators) throw new Error("The app is not pointed at the emulators.");

// The built Cloud Function, on the emulators.
process.env.GCLOUD_PROJECT = PROJECT_ID;
const { handleGenerateQuestionPaper } = createRequire(import.meta.url)(
  "../../functions/lib/handlers/generateQuestionPaper.js",
) as { handleGenerateQuestionPaper(req: unknown, res: unknown): Promise<void> };

let env: RulesTestEnvironment;
const realFetch = globalThis.fetch;

beforeAll(async () => {
  env = await startRules();
  await env.clearFirestore();
  const email = `${crypto.randomUUID()}@example.test`;
  const { user } = await createUserWithEmailAndPassword(firebaseAuth, email, "Test!2026pass");
  await seed(env, {
    "organizations/platform-org": organization("platform-org", "platform"),
    "company_settings/platform-org": { org_id: "platform-org", ai_enabled: true, created_at: NOW },
    "company_ai_providers/p": {
      id: "p", org_id: "platform-org", provider: "openai", model_name: "test-model",
      api_key: "key", is_active: true, created_at: NOW,
    },
    [`profiles/${user.uid}`]: profile(user.uid, "employee", "platform-org"),
    "training_programmes/iso": { id: "iso", title: "ISO 9001", created_at: NOW },
  });
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await signOut(firebaseAuth);
  await env.cleanup();
});

it("a paper is saved although written questions have no options", async () => {
  const paper = {
    title: "Test",
    sections: [
      {
        name: "Section A",
        questions: [
          { number: 1, text: "Pick one", marks: 2, type: "mcq", options: ["Yes", "No"] },
          { number: 2, text: "Say why", marks: 5, type: "written" },
        ],
      },
    ],
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) =>
    String(url).startsWith("https://api.openai.com/")
      ? Response.json({ choices: [{ message: { content: JSON.stringify(paper) } }] })
      : realFetch(url, init),
  );

  const answer = { status: 0, body: {} as Record<string, unknown> };
  const res = {
    set: () => res,
    status(code: number) {
      answer.status = code;
      return res;
    },
    json(payload: Record<string, unknown>) {
      answer.body = payload;
    },
  };
  const token = await firebaseAuth.currentUser?.getIdToken();
  await handleGenerateQuestionPaper(
    {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: { programmeId: "iso" },
    },
    res,
  );

  expect(answer.body).toMatchObject({ ok: true, questionCount: 2, totalMarks: 7 });
  expect(answer.status).toBe(200);
});
