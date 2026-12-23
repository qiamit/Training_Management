import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import {
  adminAuth,
  adminDb,
  ensureSystemOrg,
  handlePreflightOrMethod,
  isApprovedQiOffice,
  nowIso,
  sendJson,
  verifyBearerUser,
} from "../firebaseAdmin";
import { sanitizeHttpUrl } from "../lib/html";

type CreateIndividualBody = {
  fullName?: string;
  email?: string;
  password?: string;
  mobile?: string;
  occupation?: string;
  qualification?: string;
  education?: string;
  experience?: string;
  skills?: string;
  photoUrl?: string;
  dateOfBirth?: string;
  address?: string;
  city?: string;
  state?: string;
  pinCode?: string;
  country?: string;
};

export async function handleCreateIndividual(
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

    if (!isApprovedQiOffice(authResult.caller.profile)) {
      sendJson(
        req,
        res,
        { error: "Only Quality International staff can create individuals." },
        403,
      );
      return;
    }

    const body = (req.body ?? {}) as CreateIndividualBody;
    const fullName = body.fullName?.trim() ?? "";
    const email = body.email?.trim().toLowerCase() ?? "";
    const password = body.password ?? "";

    if (!fullName) {
      sendJson(req, res, { error: "Full name is required." }, 400);
      return;
    }
    if (!email || !password) {
      sendJson(
        req,
        res,
        { error: "User ID (email) and password are required." },
        400,
      );
      return;
    }
    if (password.length < 8) {
      sendJson(
        req,
        res,
        { error: "Password must be at least 8 characters." },
        400,
      );
      return;
    }

    let createdUser;
    try {
      createdUser = await adminAuth.createUser({
        email,
        password,
        emailVerified: true,
        displayName: fullName,
      });
    } catch (createErr) {
      sendJson(
        req,
        res,
        {
          error:
            createErr instanceof Error
              ? createErr.message
              : "Failed to create individual user.",
        },
        400,
      );
      return;
    }

    try {
      const independentOrgId = await ensureSystemOrg(
        "independent",
        "Independent Learners",
      );
      const now = nowIso();
      const safePhoto = sanitizeHttpUrl(body.photoUrl) || null;

      await adminDb.collection("profiles").doc(createdUser.uid).set({
        id: createdUser.uid,
        org_id: independentOrgId,
        full_name: fullName,
        role: "individual",
        approval_status: "approved",
        is_active: true,
        email,
        designation: null,
        mobile: body.mobile?.trim() || null,
        occupation: body.occupation?.trim() || null,
        qualification: body.qualification?.trim() || null,
        education: body.education?.trim() || null,
        experience: body.experience?.trim() || null,
        skills: body.skills?.trim() || null,
        photo_url: safePhoto,
        date_of_birth: body.dateOfBirth?.trim() || null,
        address: body.address?.trim() || null,
        city: body.city?.trim() || null,
        state: body.state?.trim() || null,
        pin_code: body.pinCode?.trim() || null,
        country: body.country?.trim() || null,
        industry: null,
        employee_count: null,
        employee_code: null,
        department: null,
        created_at: now,
        updated_at: now,
      });
    } catch (dbErr) {
      await adminAuth.deleteUser(createdUser.uid).catch(() => {});
      throw dbErr;
    }

    sendJson(req, res, {
      ok: true,
      userId: createdUser.uid,
      email,
    });
  } catch (err) {
    logger.error("handleCreateIndividual failed", { err });
    sendJson(req, res, { error: "Failed to create individual profile." }, 500);
  }
}
