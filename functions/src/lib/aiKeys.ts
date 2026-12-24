import { getApp } from "firebase-admin/app";
import { FieldValue } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { adminDb, generateUuid, nowIso } from "../firebaseAdmin";

/**
 * The AI providers' keys, in Google Secret Manager. Every key is one version of
 * the secret `ai-provider-keys`; the provider's row in `company_ai_providers`
 * holds only that version's number and the last four characters. Reading by
 * number, unlike `latest`, always finds a version that was just added.
 */
const SECRET = "ai-provider-keys";
const PROVIDERS = "company_ai_providers";

/** The emulators have no Secret Manager, and must never write to the real one. */
const EMULATED_KEYS = "emulated_ai_keys";
const emulated = () => Boolean(process.env.FIRESTORE_EMULATOR_HOST);

/** A version never changes, so a warm function reads each one once. */
const known = new Map<string, string>();

async function secretManager(path: string, body?: unknown): Promise<Record<string, any>> {
  const token = await getApp().options.credential?.getAccessToken();
  const project = process.env.GCLOUD_PROJECT;
  const res = await fetch(
    `https://secretmanager.googleapis.com/v1/projects/${project}/secrets/${SECRET}${path}`,
    {
      method: body ? "POST" : "GET",
      headers: { Authorization: `Bearer ${token?.access_token}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    },
  );
  // The answer to a failed call names the problem, never the key.
  if (!res.ok) throw new Error(`Secret Manager ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

async function addVersion(key: string): Promise<string> {
  if (emulated()) {
    const version = generateUuid();
    await adminDb.collection(EMULATED_KEYS).doc(version).set({ key });
    return version;
  }
  const added = await secretManager(":addVersion", {
    payload: { data: Buffer.from(key, "utf8").toString("base64") },
  });
  return String(added.name).split("/").pop() as string;
}

/** No row names this version any more, so a failure is logged and does not stop the save. */
async function destroyVersion(version: string): Promise<void> {
  known.delete(version);
  try {
    if (emulated()) await adminDb.collection(EMULATED_KEYS).doc(version).delete();
    else await secretManager(`/versions/${version}:destroy`, {});
  } catch (err) {
    logger.error("An unused AI key could not be destroyed", {
      version,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export async function readAiKey(version: string): Promise<string> {
  const cached = known.get(version);
  if (cached) return cached;
  let key: string;
  if (emulated()) {
    key = String((await adminDb.collection(EMULATED_KEYS).doc(version).get()).get("key") ?? "");
  } else {
    const { payload } = await secretManager(`/versions/${version}:access`);
    key = Buffer.from(String(payload?.data ?? ""), "base64").toString("utf8");
  }
  if (key) known.set(version, key);
  return key;
}

/**
 * Saves a provider's key and destroys the one it replaces. Returns the hint
 * shown in Company Setting, or null when there is no such provider.
 *
 * `fromRow`: the key was found in the provider's row, where it used to be kept.
 * It is then moved only if it is still there, so that a key saved in the
 * meantime is not overwritten.
 */
export async function saveAiKey(
  providerId: string,
  key: string,
  { fromRow = false } = {},
): Promise<string | null> {
  const hint = key.length >= 12 ? key.slice(-4) : "";
  const version = await addVersion(key);
  const ref = adminDb.collection(PROVIDERS).doc(providerId);
  const saved = await adminDb.runTransaction(async (tx) => {
    const row = await tx.get(ref);
    if (!row.exists || (fromRow && row.get("api_key") !== key)) return null;
    const before = row.get("key_version") as string | undefined;
    tx.update(ref, {
      key_version: version,
      key_hint: hint,
      api_key: FieldValue.delete(),
      updated_at: nowIso(),
    });
    return { before };
  });
  const unused = saved ? saved.before : version;
  if (unused) await destroyVersion(unused);
  return saved ? hint : null;
}

/** Destroys a provider's key; the row stays, without one. */
export async function removeAiKey(providerId: string): Promise<void> {
  const ref = adminDb.collection(PROVIDERS).doc(providerId);
  const version = await adminDb.runTransaction(async (tx) => {
    const row = await tx.get(ref);
    if (!row.exists) return undefined;
    const before = row.get("key_version") as string | undefined;
    tx.update(ref, {
      key_version: FieldValue.delete(),
      key_hint: FieldValue.delete(),
      api_key: FieldValue.delete(),
      updated_at: nowIso(),
    });
    return before;
  });
  if (version) await destroyVersion(version);
}
