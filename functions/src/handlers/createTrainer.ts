import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import {
  adminAuth,
  adminDb,
  ensureSystemOrg,
  isApprovedQiStaff,
  nowIso,
  sendJson,
  setCorsHeaders,
  verifyBearerUser,
} from "../firebaseAdmin";

type CreateTrainerBody = {
  fullName?: string;
  email?: string;
  password?: string;
  mobile?: string;
  designation?: string;
  qualification?: string;
  education?: string;
  experience?: string;
  skills?: string;
  photoUrl?: string;
  city?: string;
  state?: string;
  country?: string;
  pinCode?: string;
  address?: string;
  staffRole?: "trainer" | "employee";
};

export async function handleCreateTrainer(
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
        { error: "Only Quality International staff can create trainers." },
        403,
      );
      return;
    }

    const body = (req.body ?? {}) as CreateTrainerBody;
    const fullName = body.fullName?.trim() ?? "";
    const email = body.email?.trim().toLowerCase() ?? "";
    const password = body.password ?? "";
    const staffRole = body.staffRole === "employee" ? "employee" : "trainer";
    const defaultDesignation =
      staffRole === "employee" ? "QI Staff" : "Trainer";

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
              : `Failed to create ${staffRole === "employee" ? "QI staff" : "trainer"} user.`,
        },
        400,
      );
      return;
    }

    const platformOrgId = await ensureSystemOrg(
      "platform",
      "Quality International",
    );
    const now = nowIso();

    await adminDb.collection("profiles").doc(createdUser.uid).set({
      id: createdUser.uid,
      org_id: platformOrgId,
      full_name: fullName,
      role: staffRole,
      approval_status: "approved",
      is_active: true,
      email,
      mobile: body.mobile?.trim() || null,
      designation: body.designation?.trim() || defaultDesignation,
      qualification: body.qualification?.trim() || null,
      education: body.education?.trim() || null,
      experience: body.experience?.trim() || null,
      skills: body.skills?.trim() || null,
      photo_url: body.photoUrl?.trim() || null,
      city: body.city?.trim() || null,
      state: body.state?.trim() || null,
      country: body.country?.trim() || null,
      pin_code: body.pinCode?.trim() || null,
      address: body.address?.trim() || null,
      occupation: null,
      date_of_birth: null,
      industry: null,
      employee_count: null,
      employee_code: null,
      department: null,
      created_at: now,
      updated_at: now,
    });

    sendJson(req, res, {
      ok: true,
      userId: createdUser.uid,
      email,
      role: staffRole,
    });
  } catch (err) {
    sendJson(
      req,
      res,
      { error: err instanceof Error ? err.message : "Unexpected error" },
      500,
    );
  }
}
