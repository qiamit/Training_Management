import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import {
  adminDb,
  generateUuid,
  handlePreflightOrMethod,
  isApprovedSuperAdmin,
  nowIso,
  sendJson,
  verifyBearerUser,
} from "../firebaseAdmin";
import {
  API_KEYS_COLLECTION,
  API_SCOPES,
  generateApiKey,
  hashApiKey,
  normalizeScopes,
} from "../mcp/keys";
import { ID_PATTERN } from "../mcp/validate";
import { removeAiKey, saveAiKey } from "../lib/aiKeys";

const MAX_ACTIVE_KEYS = 25;
const NAME_PATTERN = /^[\p{L}\p{N} ._()&/-]{1,80}$/u;

type Body = {
  action?: unknown;
  name?: unknown;
  scopes?: unknown;
  id?: unknown;
  key?: unknown;
};

/** Never includes key_hash (or the key, which is not stored at all). */
function publicKey(id: string, row: FirebaseFirestore.DocumentData) {
  return {
    id,
    name: typeof row.name === "string" ? row.name : "",
    key_prefix: typeof row.key_prefix === "string" ? row.key_prefix : "",
    scopes: normalizeScopes(row.scopes),
    created_by: typeof row.created_by === "string" ? row.created_by : null,
    acts_as_user_id: typeof row.acts_as_user_id === "string" ? row.acts_as_user_id : null,
    created_at: typeof row.created_at === "string" ? row.created_at : null,
    last_used_at: typeof row.last_used_at === "string" ? row.last_used_at : null,
    revoked_at: typeof row.revoked_at === "string" ? row.revoked_at : null,
  };
}

/**
 * Manage agent API keys. Firebase ID token required; caller must be an
 * approved, active super admin. Body: { action: "create" | "list" | "revoke" }.
 *
 * Also saves and removes the key of an AI provider ("save_ai_key",
 * "remove_ai_key", with the provider's id). That is here and not in a function
 * of its own because of the CPU limit in notificationEvents.ts.
 */
export async function handleApiKeys(req: Request, res: Response): Promise<void> {
  if (handlePreflightOrMethod(req, res)) return;
  res.set("Cache-Control", "no-store");

  try {
    const authResult = await verifyBearerUser(req);
    if (!authResult.caller) {
      sendJson(req, res, { error: authResult.error ?? "Unauthorized" }, authResult.status ?? 401);
      return;
    }
    if (!isApprovedSuperAdmin(authResult.caller.profile)) {
      sendJson(req, res, { error: "Only a super admin can manage API keys." }, 403);
      return;
    }
    const uid = authResult.caller.uid;
    const body = (req.body ?? {}) as Body;
    const keys = adminDb.collection(API_KEYS_COLLECTION);

    if (body.action === "list") {
      const snap = await keys.limit(200).get();
      const rows = snap.docs
        .map((d) => publicKey(d.id, d.data()))
        .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
      sendJson(req, res, { keys: rows });
      return;
    }

    if (body.action === "create") {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!NAME_PATTERN.test(name)) {
        sendJson(
          req,
          res,
          { error: "Give the key a name of 1–80 letters, numbers, spaces or . _ - ( ) & /." },
          400,
        );
        return;
      }
      const requested = Array.isArray(body.scopes) ? body.scopes : [];
      if (requested.some((s) => !(API_SCOPES as readonly unknown[]).includes(s))) {
        sendJson(req, res, { error: 'Scopes must be "read" and/or "write".' }, 400);
        return;
      }
      const scopes = normalizeScopes(requested);
      if (!scopes.includes("read")) {
        sendJson(req, res, { error: 'Every key needs the "read" scope.' }, 400);
        return;
      }

      const existing = await keys.limit(200).get();
      const active = existing.docs.filter((d) => !d.data().revoked_at).length;
      if (active >= MAX_ACTIVE_KEYS) {
        sendJson(
          req,
          res,
          { error: `There are already ${MAX_ACTIVE_KEYS} active keys. Revoke one first.` },
          400,
        );
        return;
      }

      const key = generateApiKey();
      const id = generateUuid();
      const record = {
        id,
        name,
        key_prefix: key.slice(0, 8),
        key_hash: hashApiKey(key),
        created_by: uid,
        acts_as_user_id: uid,
        scopes,
        created_at: nowIso(),
        last_used_at: null,
        revoked_at: null,
      };
      await keys.doc(id).create(record);
      logger.info("api key created", { keyId: id, createdBy: uid, scopes });
      // The full key is returned exactly once and is not recoverable afterwards.
      sendJson(req, res, { key, record: publicKey(id, record) });
      return;
    }

    if (body.action === "revoke") {
      const id = typeof body.id === "string" ? body.id : "";
      if (!ID_PATTERN.test(id)) {
        sendJson(req, res, { error: "A valid key id is required." }, 400);
        return;
      }
      const ref = keys.doc(id);
      const snap = await ref.get();
      if (!snap.exists) {
        sendJson(req, res, { error: "API key not found." }, 404);
        return;
      }
      const row = snap.data() ?? {};
      if (!row.revoked_at) {
        await ref.update({ revoked_at: nowIso(), revoked_by: uid });
        logger.info("api key revoked", { keyId: id, revokedBy: uid });
      }
      const after = await ref.get();
      sendJson(req, res, { record: publicKey(id, after.data() ?? {}) });
      return;
    }

    if (body.action === "save_ai_key" || body.action === "remove_ai_key") {
      const id = typeof body.id === "string" ? body.id : "";
      if (!ID_PATTERN.test(id)) {
        sendJson(req, res, { error: "A valid AI provider id is required." }, 400);
        return;
      }
      if (body.action === "remove_ai_key") {
        await removeAiKey(id);
        logger.info("AI key removed", { providerId: id, by: uid });
        sendJson(req, res, { removed: true });
        return;
      }
      const key = typeof body.key === "string" ? body.key.trim() : "";
      if (!key || key.length > 2048 || /\s/.test(key)) {
        sendJson(req, res, { error: "Paste the API key without spaces." }, 400);
        return;
      }
      const hint = await saveAiKey(id, key);
      if (hint === null) {
        sendJson(req, res, { error: "AI provider not found." }, 404);
        return;
      }
      logger.info("AI key saved", { providerId: id, by: uid });
      sendJson(req, res, { key_hint: hint });
      return;
    }

    sendJson(req, res, { error: 'Unknown action. Use "create", "list" or "revoke".' }, 400);
  } catch (err) {
    logger.error("apiKeys handler failed", {
      error: err instanceof Error ? err.message : "unknown error",
    });
    sendJson(req, res, { error: "Could not complete the API key request." }, 500);
  }
}
