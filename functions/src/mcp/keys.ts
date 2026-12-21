import crypto from "node:crypto";
import type { DataLayer, Row } from "./data";

export const API_KEYS_COLLECTION = "api_keys";
export const API_KEY_PREFIX = "qictpl_";
export const API_KEY_PATTERN = /^qictpl_[A-Za-z0-9_-]{40}$/;
export const API_SCOPES = ["read", "write"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

/** `qictpl_` + 40 url-safe random characters (240 bits of entropy). */
export function generateApiKey(): string {
  return API_KEY_PREFIX + crypto.randomBytes(30).toString("base64url");
}

export function hashApiKey(key: string): string {
  return crypto.createHash("sha256").update(key, "utf8").digest("hex");
}

export function normalizeScopes(input: unknown): ApiScope[] {
  if (!Array.isArray(input)) return [];
  return API_SCOPES.filter((s) => input.includes(s));
}

export type ApiPrincipal = {
  keyId: string;
  keyName: string;
  scopes: ApiScope[];
  /** Profile id of the super admin this key acts as. */
  userId: string;
  userName: string;
  userEmail: string | null;
  userRole: string;
};

export type AuthFailure = { status: 401 | 403 | 429; message: string };

function extractBearer(header: unknown): string | null {
  if (typeof header !== "string") return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return match ? match[1] : null;
}

/**
 * Resolves an `Authorization: Bearer <api key>` header to a principal.
 * The key is only ever hashed here — never logged, stored or echoed.
 */
export async function authenticateApiKey(
  data: DataLayer,
  authorizationHeader: unknown,
): Promise<{ principal: ApiPrincipal } | { failure: AuthFailure }> {
  const key = extractBearer(authorizationHeader);
  if (!key || !API_KEY_PATTERN.test(key)) {
    return { failure: { status: 401, message: "Missing or invalid API key." } };
  }

  const rows = await data.list(API_KEYS_COLLECTION, {
    filters: [{ field: "key_hash", op: "==", value: hashApiKey(key) }],
    limit: 1,
  });
  const record: Row | undefined = rows[0];
  if (!record || typeof record.id !== "string") {
    return { failure: { status: 401, message: "Missing or invalid API key." } };
  }
  if (record.revoked_at) {
    return { failure: { status: 401, message: "This API key has been revoked." } };
  }

  const userId = typeof record.acts_as_user_id === "string" ? record.acts_as_user_id : "";
  const profile = userId ? await data.get("profiles", userId) : null;
  if (
    !profile ||
    profile.role !== "super_admin" ||
    profile.approval_status !== "approved" ||
    profile.is_active !== true
  ) {
    return {
      failure: {
        status: 403,
        message: "The account this API key acts as is no longer an active super admin.",
      },
    };
  }

  // Best effort; never blocks or fails the request.
  void data
    .update(API_KEYS_COLLECTION, record.id, { last_used_at: data.now() })
    .catch(() => undefined);

  return {
    principal: {
      keyId: record.id,
      keyName: typeof record.name === "string" ? record.name : "",
      scopes: normalizeScopes(record.scopes),
      userId,
      userName: typeof profile.full_name === "string" ? profile.full_name : "",
      userEmail: typeof profile.email === "string" ? profile.email : null,
      userRole: "super_admin",
    },
  };
}

// --- In-memory, per-instance rate limit ------------------------------------
export const RATE_LIMIT_PER_MINUTE = 60;
const WINDOW_MS = 60_000;
const buckets = new Map<string, { windowStart: number; count: number }>();

/** Returns seconds to wait when over the limit, or 0 when the call is allowed. */
export function consumeRateLimit(
  keyId: string,
  cost = 1,
  nowMs: number = Date.now(),
): number {
  if (buckets.size > 5000) buckets.clear();
  const bucket = buckets.get(keyId);
  if (!bucket || nowMs - bucket.windowStart >= WINDOW_MS) {
    buckets.set(keyId, { windowStart: nowMs, count: cost });
    return 0;
  }
  if (bucket.count + cost > RATE_LIMIT_PER_MINUTE) {
    return Math.max(1, Math.ceil((bucket.windowStart + WINDOW_MS - nowMs) / 1000));
  }
  bucket.count += cost;
  return 0;
}

/** Test helper. */
export function resetRateLimits(): void {
  buckets.clear();
}
