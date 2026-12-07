import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import {
  adminAuth,
  adminDb,
  isApprovedQiStaff,
  sendJson,
  setCorsHeaders,
  verifyBearerUser,
} from "../firebaseAdmin";

type Body = {
  action?: "delete" | "updatePassword";
  userId?: string;
  password?: string;
};

export async function handleDeleteTrainer(
  req: Request,
  res: Response,
): Promise<void> {
  if (req.method === "OPTIONS") {
    setCorsHeaders(req, res);
    res.status(204).send("");
    return;
  }

  try {
    const authResult = await verifyBearerUser(req);
    if (!authResult.caller) {
      sendJson(
        req,
        res,
        { error: authResult.error ?? "Unauthorized" },
        authResult.status ?? 401,
      );
      return;
    }

    if (!isApprovedQiStaff(authResult.caller.profile)) {
      sendJson(
        req,
        res,
        { error: "Only Quality International staff can manage trainers." },
        403,
      );
      return;
    }

    const body = (req.body ?? {}) as Body;
    const userId = body.userId?.trim() ?? "";
    const action = body.action === "updatePassword" ? "updatePassword" : "delete";

    if (!userId) {
      sendJson(req, res, { error: "User ID is required." }, 400);
      return;
    }
    if (userId === authResult.caller.uid) {
      sendJson(
        req,
        res,
        { error: "You cannot manage your own account here." },
        400,
      );
      return;
    }

    const targetSnap = await adminDb.collection("profiles").doc(userId).get();
    const target = targetSnap.exists ? targetSnap.data() : null;
    if (!target || !["trainer", "employee"].includes(String(target.role))) {
      sendJson(req, res, { error: "Trainer / QI Staff profile not found." }, 404);
      return;
    }

    if (action === "updatePassword") {
      const password = body.password ?? "";
      if (password.length < 8) {
        sendJson(
          req,
          res,
          { error: "Password must be at least 8 characters." },
          400,
        );
        return;
      }
      await adminAuth.updateUser(userId, { password });
      sendJson(req, res, { ok: true });
      return;
    }

    await adminAuth.deleteUser(userId);
    await adminDb.collection("profiles").doc(userId).delete();
    sendJson(req, res, { ok: true });
  } catch (err) {
    sendJson(
      req,
      res,
      { error: err instanceof Error ? err.message : "Unexpected error" },
      500,
    );
  }
}
