import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import {
  adminAuth,
  adminDb,
  generateUuid,
  isApprovedQiStaff,
  nowIso,
  sendJson,
  setCorsHeaders,
  verifyBearerUser,
} from "../firebaseAdmin";

type CreateOrgBody = {
  organizationName?: string;
  industry?: string;
  employeeCount?: string;
  city?: string;
  state?: string;
  country?: string;
  address?: string;
  pinCode?: string;
  gstNumber?: string;
  contactPersonName?: string;
  contactEmail?: string;
  contactPhone?: string;
  adminFullName?: string;
  adminEmail?: string;
  adminPassword?: string;
  adminDesignation?: string;
};

export async function handleCreateOrganization(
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
        { error: "Only Quality International staff can create organizations." },
        403,
      );
      return;
    }

    const body = (req.body ?? {}) as CreateOrgBody;
    const organizationName = body.organizationName?.trim() ?? "";
    const adminEmail = body.adminEmail?.trim().toLowerCase() ?? "";
    const adminPassword = body.adminPassword ?? "";
    const adminFullName = body.adminFullName?.trim() ?? "";

    if (!organizationName) {
      sendJson(req, res, { error: "Organization name is required." }, 400);
      return;
    }
    if (!adminEmail || !adminPassword) {
      sendJson(
        req,
        res,
        { error: "Admin User ID (email) and password are required." },
        400,
      );
      return;
    }
    if (adminPassword.length < 8) {
      sendJson(
        req,
        res,
        { error: "Password must be at least 8 characters." },
        400,
      );
      return;
    }
    if (!adminFullName) {
      sendJson(req, res, { error: "Admin full name is required." }, 400);
      return;
    }

    let createdUser;
    try {
      createdUser = await adminAuth.createUser({
        email: adminEmail,
        password: adminPassword,
        emailVerified: true,
        displayName: adminFullName,
      });
    } catch (createErr) {
      sendJson(
        req,
        res,
        {
          error:
            createErr instanceof Error
              ? createErr.message
              : "Failed to create admin user.",
        },
        400,
      );
      return;
    }

    const orgId = generateUuid();
    const now = nowIso();

    await adminDb.collection("organizations").doc(orgId).set({
      id: orgId,
      name: organizationName,
      type: "tenant",
      industry: body.industry?.trim() || null,
      employee_count: body.employeeCount?.trim() || null,
      iso_accreditations: [],
      city: body.city?.trim() || null,
      state: body.state?.trim() || null,
      country: body.country?.trim() || null,
      address: body.address?.trim() || null,
      pin_code: body.pinCode?.trim() || null,
      gst_number: body.gstNumber?.trim() || null,
      contact_email: body.contactEmail?.trim() || adminEmail,
      contact_phone: body.contactPhone?.trim() || null,
      contact_person_name: body.contactPersonName?.trim() || adminFullName,
      status: "active",
      notes: null,
      logo_url: null,
      created_at: now,
      updated_at: now,
    });

    await adminDb.collection("profiles").doc(createdUser.uid).set({
      id: createdUser.uid,
      org_id: orgId,
      full_name: adminFullName,
      role: "org_admin",
      approval_status: "approved",
      is_active: true,
      email: adminEmail,
      designation: body.adminDesignation?.trim() || null,
      mobile: body.contactPhone?.trim() || null,
      city: body.city?.trim() || null,
      state: body.state?.trim() || null,
      country: body.country?.trim() || null,
      address: body.address?.trim() || null,
      pin_code: body.pinCode?.trim() || null,
      industry: body.industry?.trim() || null,
      employee_count: body.employeeCount?.trim() || null,
      occupation: null,
      qualification: null,
      photo_url: null,
      education: null,
      experience: null,
      skills: null,
      date_of_birth: null,
      employee_code: null,
      department: null,
      created_at: now,
      updated_at: now,
    });

    sendJson(req, res, {
      ok: true,
      orgId,
      userId: createdUser.uid,
      adminEmail,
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
