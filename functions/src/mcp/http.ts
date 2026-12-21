import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import { firestoreData } from "./firestoreData";
import {
  RATE_LIMIT_PER_MINUTE,
  authenticateApiKey,
  consumeRateLimit,
  type ApiPrincipal,
} from "./keys";
import type { ToolContext } from "./tools";

/** Largest request body accepted by the agent endpoints. */
export const MAX_BODY_BYTES = 64 * 1024;

export function bodyTooLarge(req: Request): boolean {
  const declared = Number(req.headers["content-length"] ?? 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return true;
  return (req.rawBody?.length ?? 0) > MAX_BODY_BYTES;
}

/** Agent endpoints return live business data: never cache, never sniff. */
export function setApiHeaders(res: Response): void {
  res.set("Cache-Control", "no-store");
  res.set("X-Content-Type-Options", "nosniff");
}

/**
 * Authenticates the Bearer API key and applies the per-key rate limit.
 * On failure the response has been sent and `null` is returned.
 * `sendError` lets each transport shape its own error body.
 */
export async function authenticateRequest(
  req: Request,
  res: Response,
  cost: number,
  sendError: (status: number, message: string) => void,
): Promise<ApiPrincipal | null> {
  let outcome: Awaited<ReturnType<typeof authenticateApiKey>>;
  try {
    outcome = await authenticateApiKey(firestoreData, req.headers.authorization);
  } catch (err) {
    // Never log the Authorization header or the key.
    logger.error("api key lookup failed", {
      error: err instanceof Error ? err.message : "unknown error",
    });
    sendError(503, "Authentication is temporarily unavailable.");
    return null;
  }

  if ("failure" in outcome) {
    if (outcome.failure.status === 401) {
      res.set("WWW-Authenticate", 'Bearer realm="qictpl-api", error="invalid_token"');
    }
    sendError(outcome.failure.status, outcome.failure.message);
    return null;
  }

  const retryAfter = consumeRateLimit(outcome.principal.keyId, cost);
  if (retryAfter > 0) {
    res.set("Retry-After", String(retryAfter));
    sendError(429, `Rate limit exceeded (${RATE_LIMIT_PER_MINUTE} calls per minute). Retry later.`);
    return null;
  }
  return outcome.principal;
}

export function buildToolContext(
  principal: ApiPrincipal,
  transport: "mcp" | "rest",
): ToolContext {
  return {
    data: firestoreData,
    principal,
    transport,
    logError: (message, details) => logger.error(message, details),
  };
}
