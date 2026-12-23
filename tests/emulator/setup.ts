import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";

// These tests wipe the database they run on. The hosts are fixed to this
// computer, and without the emulator variable they refuse to start at all.
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error("Run these with `npm run test:emulators`, never against a live project.");
}

export const PROJECT_ID = "training-management-8b88e";
export const NOW = "2026-12-23T06:00:00.000Z";

export function startRules(): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: "127.0.0.1",
      port: 8080,
      rules: readFileSync("firestore.rules", "utf8"),
    },
    storage: {
      host: "127.0.0.1",
      port: 9199,
      rules: readFileSync("storage.rules", "utf8"),
    },
  });
}

/** Writes documents past the rules, as the server would. Keys are paths. */
export async function seed(
  env: RulesTestEnvironment,
  docs: Record<string, Record<string, unknown>>,
) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (const [path, data] of Object.entries(docs)) {
      await setDoc(doc(ctx.firestore(), path), data);
    }
  });
}

export function profile(id: string, role: string, orgId: string | null, extra = {}) {
  return {
    id,
    org_id: orgId,
    full_name: `Test ${id}`,
    role,
    approval_status: "approved",
    is_active: true,
    email: `${id}@example.test`,
    created_at: NOW,
    ...extra,
  };
}

export function organization(id: string, type: string, extra = {}) {
  return { id, name: `Test ${id}`, type, status: "active", created_at: NOW, ...extra };
}

export function payment(id: string, userId: string, orgId: string | null, extra = {}) {
  return {
    id,
    training_request_id: "training",
    user_id: userId,
    org_id: orgId,
    amount_cents: 500_000,
    currency: "INR",
    payment_status: "link_sent",
    created_at: NOW,
    ...extra,
  };
}
