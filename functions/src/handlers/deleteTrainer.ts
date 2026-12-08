import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import {
  adminAuth,
  adminDb,
  handlePreflightOrMethod,
  isApprovedSuperAdmin,
  sendJson,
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
  if (handlePreflightOrMethod(req, res)) return;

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

    if (!isApprovedSuperAdmin(authResult.caller.profile)) {
      sendJson(
        req,
        res,
        { error: "Only Super Admin can manage trainer or staff accounts." },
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
      await adminAuth.revokeRefreshTokens(userId);
      sendJson(req, res, { ok: true });
      return;
    }

    try {
      await adminAuth.deleteUser(userId);
    } catch (authErr: unknown) {
      const code = (authErr as { code?: string })?.code;
      if (code !== "auth/user-not-found") {
        throw authErr;
      }
    }
    await adminDb.collection("profiles").doc(userId).delete();
    sendJson(req, res, { ok: true });
  } catch (err) {
    logger.error("handleDeleteTrainer failed", { err });
    sendJson(req, res, { error: "Failed to manage staff account." }, 500);
  }
}
