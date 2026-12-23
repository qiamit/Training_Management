import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import {
  adminDb,
  handlePreflightOrMethod,
  nowIso,
  sendJson,
} from "../firebaseAdmin";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Longest accepted value per field; the website form uses the same limits. */
const FIELDS = {
  name: { max: 200, required: true },
  organization: { max: 255, required: false },
  phone: { max: 40, required: true },
  email: { max: 255, required: true },
  service: { max: 255, required: false },
  standard: { max: 128, required: false },
  delivery_mode: { max: 64, required: false },
  message: { max: 5000, required: false },
} as const;

// The form is public, so one visitor may only save a few enquiries at a time.
// Kept in memory per server instance: no visitor address is ever stored.
const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 10;
const recent = new Map<string, number[]>();

function isRateLimited(key: string, now: number): boolean {
  for (const [k, times] of recent) {
    if (now - times[times.length - 1] > WINDOW_MS) recent.delete(k);
  }
  const times = (recent.get(key) ?? []).filter((t) => now - t <= WINDOW_MS);
  if (times.length >= MAX_PER_WINDOW) return true;
  recent.set(key, [...times, now]);
  return false;
}

/** Google appends the real caller last; earlier entries can be made up. */
function callerAddress(req: Request): string {
  const header = req.headers["x-forwarded-for"];
  const list = (Array.isArray(header) ? header.join(",") : (header ?? ""))
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return list[list.length - 1] ?? req.socket?.remoteAddress ?? "unknown";
}

/**
 * Public (no sign-in): saves an enquiry from the website's Contact page.
 * Visitors cannot write to or read the `enquiries` collection directly.
 * The browser sends the id, so a retry never saves the same enquiry twice.
 */
export async function handleSubmitEnquiry(
  req: Request,
  res: Response,
): Promise<void> {
  if (handlePreflightOrMethod(req, res)) return;

  const body = (req.body ?? {}) as Record<string, unknown>;
  const id = typeof body.id === "string" ? body.id.toLowerCase() : "";
  if (!UUID.test(id)) {
    sendJson(req, res, { error: "Invalid enquiry id." }, 400);
    return;
  }

  const values: Record<string, string | null> = {};
  for (const [field, rule] of Object.entries(FIELDS)) {
    const raw = body[field];
    const value = typeof raw === "string" ? raw.trim() : "";
    if (rule.required && !value) {
      sendJson(req, res, { error: `Enter your ${field}.` }, 400);
      return;
    }
    if (value.length > rule.max) {
      sendJson(req, res, { error: `The ${field} is too long.` }, 400);
      return;
    }
    values[field] = value || null;
  }
  if (!/^[^\s@]+@[^\s@]+$/.test(values.email ?? "")) {
    sendJson(req, res, { error: "Enter a valid email address." }, 400);
    return;
  }

  if (isRateLimited(callerAddress(req), Date.now())) {
    sendJson(
      req,
      res,
      { error: "Too many enquiries. Please try again in a few minutes." },
      429,
    );
    return;
  }

  try {
    const now = nowIso();
    await adminDb.collection("enquiries").doc(id).create({
      id,
      ...values,
      status: "new",
      handled_by: null,
      created_at: now,
      updated_at: now,
    });
    sendJson(req, res, { ok: true });
  } catch (err) {
    // 6 = ALREADY_EXISTS: this enquiry was saved by an earlier attempt.
    if ((err as { code?: unknown }).code === 6) {
      sendJson(req, res, { ok: true });
      return;
    }
    logger.error("Could not save enquiry", { err });
    sendJson(req, res, { error: "Could not save the enquiry." }, 500);
  }
}
