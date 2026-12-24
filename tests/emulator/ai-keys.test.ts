import { createRequire } from "node:module";
import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { createUserWithEmailAndPassword, signOut } from "firebase/auth";
import { deleteField, doc, getDoc, getDocs, collection, setDoc, updateDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { firebaseAuth, usingEmulators } from "@/lib/firebase/config";
import { NOW, organization, profile, PROJECT_ID, seed, startRules } from "./setup";

if (!usingEmulators) throw new Error("The app is not pointed at the emulators.");

// The built Cloud Functions, on the emulator database.
process.env.GCLOUD_PROJECT = PROJECT_ID;
const load = createRequire(import.meta.url);
const { handleApiKeys } = load("../../functions/lib/handlers/apiKeys.js") as {
  handleApiKeys(req: unknown, res: unknown): Promise<void>;
};
const { resolvePlatformAiConfig } = load("../../functions/lib/lib/aiClient.js") as {
  resolvePlatformAiConfig(
    admin: unknown,
  ): Promise<{ config?: { apiKey: string }; error?: string }>;
};
const { createAdminClient } = load("../../functions/lib/firebaseAdmin.js") as {
  createAdminClient(): unknown;
};

const KEY = "sk-test-1234567890abcd";
let env: RulesTestEnvironment;
let admin = "";

beforeAll(async () => {
  env = await startRules();
  const email = `${crypto.randomUUID()}@example.test`;
  admin = (await createUserWithEmailAndPassword(firebaseAuth, email, "Test!2026pass")).user.uid;
});
afterAll(async () => {
  await signOut(firebaseAuth);
  await env.cleanup();
});

const provider = (extra = {}) => ({
  id: "p",
  org_id: "platform-org",
  display_name: "Main",
  provider: "openai",
  model_name: "test-model",
  is_active: true,
  created_at: NOW,
  ...extra,
});

const start = (row: Record<string, unknown>, role = "super_admin") =>
  seed(env, {
    "organizations/platform-org": organization("platform-org", "platform"),
    "company_settings/platform-org": { org_id: "platform-org", ai_enabled: true, created_at: NOW },
    "company_ai_providers/p": row,
    [`profiles/${admin}`]: profile(admin, role, "platform-org"),
  });

beforeEach(() => env.clearFirestore());

async function call(body: Record<string, unknown>) {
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
  const headers = { authorization: `Bearer ${token}` };
  await handleApiKeys({ method: "POST", headers, body }, res);
  return answer;
}

/** What is stored, read past the rules. */
async function stored() {
  let row: Record<string, unknown> | undefined;
  let keys: unknown[] = [];
  await env.withSecurityRulesDisabled(async (ctx) => {
    row = (await getDoc(doc(ctx.firestore(), "company_ai_providers/p"))).data();
    keys = (await getDocs(collection(ctx.firestore(), "emulated_ai_keys"))).docs.map((d) => d.get("key"));
  });
  return { row, keys };
}

const keyInUse = async () => (await resolvePlatformAiConfig(createAdminClient())).config?.apiKey;

it("a saved key is used by AI, and the provider's row holds only its last characters", async () => {
  await start(provider());
  expect(await keyInUse()).toBeUndefined();

  const answer = await call({ action: "save_ai_key", id: "p", key: ` ${KEY} ` });
  expect(answer).toEqual({ status: 200, body: { key_hint: "abcd" } });
  expect(await keyInUse()).toBe(KEY);
  const { row } = await stored();
  expect(row?.key_hint).toBe("abcd");
  expect(JSON.stringify(row)).not.toContain(KEY);
});

it("a new key replaces the old one, and removing it leaves none", async () => {
  await start(provider());
  await call({ action: "save_ai_key", id: "p", key: KEY });
  await call({ action: "save_ai_key", id: "p", key: "sk-test-the-new-one-wxyz" });
  expect(await keyInUse()).toBe("sk-test-the-new-one-wxyz");
  expect((await stored()).keys).toEqual(["sk-test-the-new-one-wxyz"]);

  await call({ action: "remove_ai_key", id: "p" });
  const { row, keys } = await stored();
  expect(keys).toEqual([]);
  expect(row).not.toHaveProperty("key_version");
  expect((await resolvePlatformAiConfig(createAdminClient())).error).toMatch(/key is missing/);
});

it("a key kept in the row before is moved the first time AI is used", async () => {
  await start(provider({ api_key: KEY }));
  expect(await Promise.all([keyInUse(), keyInUse()])).toEqual([KEY, KEY]);
  const { row, keys } = await stored();
  expect(row).not.toHaveProperty("api_key");
  expect(row?.key_hint).toBe("abcd");
  expect(keys).toEqual([KEY]);
  expect(await keyInUse()).toBe(KEY);
});

it("only a super admin saves a key, for a provider that exists", async () => {
  await start(provider(), "employee");
  expect((await call({ action: "save_ai_key", id: "p", key: KEY })).status).toBe(403);
  await start(provider());
  expect((await call({ action: "save_ai_key", id: "gone", key: KEY })).status).toBe(404);
  expect((await call({ action: "save_ai_key", id: "p", key: "two words" })).status).toBe(400);
  expect((await stored()).keys).toEqual([]);
});

it("the website cannot write or read a key", async () => {
  await start(provider({ api_key: KEY, key_version: "1", key_hint: "abcd" }));
  await seed(env, { "emulated_ai_keys/1": { key: KEY } });
  const db = env.authenticatedContext(admin, { email_verified: true }).firestore();
  const row = doc(db, "company_ai_providers/p");
  await assertFails(getDoc(doc(db, "emulated_ai_keys/1")));
  await assertFails(updateDoc(row, { api_key: "another" }));
  await assertFails(updateDoc(row, { key_version: "2" }));
  await assertFails(updateDoc(row, { api_key: deleteField() }));
  await assertSucceeds(updateDoc(row, { display_name: "Renamed", is_active: false }));
  await assertFails(
    setDoc(doc(db, "company_ai_providers/q"), provider({ id: "q", api_key: KEY })),
  );
  await assertSucceeds(setDoc(doc(db, "company_ai_providers/q"), provider({ id: "q" })));
});
