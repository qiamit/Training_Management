import {
  createUserWithEmailAndPassword,
  deleteUser,
  signOut as firebaseSignOut,
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  deleteDoc,
} from "firebase/firestore";
import {
  bootstrapSuperAdminEmails,
  firestore,
  getSecondaryAuth,
} from "./config";
import type { AppRole, ApprovalStatus, Profile } from "./types";
import type { LoginRole } from "@/lib/auth/roles";

function nowIso(): string {
  return new Date().toISOString();
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function ensureSystemOrg(
  type: "platform" | "independent",
  defaultName: string,
): Promise<string> {
  const snap = await getDocs(
    query(collection(firestore, "organizations"), where("type", "==", type)),
  );
  if (!snap.empty) {
    return snap.docs[0].id;
  }
  const id = generateId();
  const now = nowIso();
  await setDoc(doc(firestore, "organizations", id), {
    id,
    name: defaultName,
    type,
    industry: null,
    employee_count: null,
    iso_accreditations: [],
    city: null,
    country: null,
    contact_email: null,
    contact_phone: null,
    contact_person_name: null,
    status: "active",
    notes: null,
    gst_number: null,
    address: null,
    pin_code: null,
    state: null,
    logo_url: null,
    created_at: now,
    updated_at: now,
  });
  return id;
}

async function isBootstrapSuperAdmin(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  if (bootstrapSuperAdminEmails.includes(normalized)) return true;
  try {
    const snap = await getDocs(
      query(
        collection(firestore, "bootstrap_super_admins"),
        where("email", "==", normalized),
      ),
    );
    return !snap.empty;
  } catch {
    return false;
  }
}

export type SignupMetadata = {
  portal: LoginRole;
  full_name?: string;
  designation?: string;
  mobile?: string;
  city?: string;
  country?: string;
  organization_name?: string;
  industry?: string;
  employee_count?: string;
  occupation?: string;
  qualification?: string;
  date_of_birth?: string;
  invite_token?: string;
  gst_number?: string;
  address?: string;
  pin_code?: string;
  state?: string;
  employee_code?: string;
  department?: string;
};

/**
 * Signup details are parked here until the new user verifies their email.
 * The profile (and, for an organization, the tenant) is only created on the
 * first sign-in after verification — see AuthProvider.signIn.
 */
export async function savePendingSignup(
  uid: string,
  meta: SignupMetadata,
): Promise<void> {
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (typeof value === "string" && value.trim()) {
      clean[key] = value.trim().slice(0, 500);
    }
  }
  await setDoc(doc(firestore, "pending_signups", uid), {
    ...clean,
    created_at: nowIso(),
  });
}

export async function loadPendingSignup(
  uid: string,
): Promise<SignupMetadata | null> {
  const snap = await getDoc(doc(firestore, "pending_signups", uid));
  if (!snap.exists()) return null;
  const { created_at: _createdAt, ...meta } = snap.data();
  return meta as SignupMetadata;
}

export async function clearPendingSignup(uid: string): Promise<void> {
  await deleteDoc(doc(firestore, "pending_signups", uid)).catch(() => {});
}

export async function provisionUserProfile(
  uid: string,
  rawEmail: string,
  meta: SignupMetadata,
): Promise<Profile> {
  const existing = await getDoc(doc(firestore, "profiles", uid));
  if (existing.exists()) {
    return { id: existing.id, ...existing.data() } as Profile;
  }

  const email = rawEmail.trim().toLowerCase();
  const now = nowIso();
  const fullName = (meta.full_name ?? "").trim();
  const inviteToken = (meta.invite_token ?? "").trim();

  const platformOrgId = await ensureSystemOrg(
    "platform",
    "Quality International",
  );
  const independentOrgId = await ensureSystemOrg(
    "independent",
    "Independent Learners",
  );

  // 1. Bootstrap Super Admin
  if (await isBootstrapSuperAdmin(email)) {
    const profile: Profile = {
      id: uid,
      org_id: platformOrgId,
      full_name: fullName || "Super Admin",
      role: "super_admin",
      approval_status: "approved",
      is_active: true,
      designation: meta.designation?.trim() || "Super Admin",
      mobile: meta.mobile?.trim() || null,
      city: meta.city?.trim() || null,
      country: meta.country?.trim() || null,
      address: meta.address?.trim() || null,
      state: meta.state?.trim() || null,
      pin_code: meta.pin_code?.trim() || null,
      occupation: null,
      qualification: null,
      photo_url: null,
      education: null,
      experience: null,
      skills: null,
      date_of_birth: null,
      industry: null,
      employee_count: null,
      email,
      employee_code: null,
      department: null,
      created_at: now,
      updated_at: now,
    };
    await setDoc(doc(firestore, "profiles", uid), profile);
    return profile;
  }

  // 2. Organization invite token
  if (inviteToken) {
    const inviteSnap = await getDocs(
      query(
        collection(firestore, "org_invites"),
        where("email", "==", email),
      ),
    );
    const validInvite = inviteSnap.docs.find((d) => {
      const data = d.data();
      const tokenMatches = String(data.token ?? "") === inviteToken;
      const notAccepted = !data.accepted_at;
      const notExpired = !data.expires_at || String(data.expires_at) > now;
      return tokenMatches && notAccepted && notExpired;
    });

    if (!validInvite) {
      throw new Error("Invalid or expired organization invite.");
    }

    const invite = validInvite.data();
    const profile: Profile = {
      id: uid,
      org_id: String(invite.org_id),
      full_name: fullName || String(invite.full_name ?? ""),
      role: "org_employee",
      approval_status: "approved",
      is_active: true,
      // The security rules use this to prove an org admin invited this email.
      invite_id: validInvite.id,
      designation: meta.designation?.trim() || invite.designation || null,
      mobile: meta.mobile?.trim() || invite.mobile || null,
      city: meta.city?.trim() || null,
      country: meta.country?.trim() || null,
      address: meta.address?.trim() || null,
      state: meta.state?.trim() || null,
      pin_code: meta.pin_code?.trim() || null,
      occupation: null,
      qualification: null,
      photo_url: null,
      education: null,
      experience: null,
      skills: null,
      date_of_birth: null,
      industry: null,
      employee_count: null,
      email,
      employee_code: meta.employee_code?.trim() || invite.employee_code || null,
      department: meta.department?.trim() || invite.department || null,
      created_at: now,
      updated_at: now,
    };

    await setDoc(doc(firestore, "profiles", uid), profile);
    await updateDoc(doc(firestore, "org_invites", validInvite.id), {
      accepted_at: now,
    });
    return profile;
  }

  // 3. Portal-based provisioning
  let role: AppRole;
  let approvalStatus: ApprovalStatus;
  let orgId: string;

  if (meta.portal === "quality-international" || meta.portal === "trainer") {
    role = "employee";
    approvalStatus = "pending";
    orgId = platformOrgId;
  } else if (meta.portal === "organization") {
    role = "org_admin";
    approvalStatus = "approved";
    const domain = email.split("@")[1] || "tenant";
    const orgName =
      (meta.organization_name ?? "").trim() || `Organization - ${domain}`;
    orgId = generateId();
    await setDoc(doc(firestore, "organizations", orgId), {
      id: orgId,
      name: orgName,
      type: "tenant",
      industry: meta.industry?.trim() || null,
      employee_count: meta.employee_count?.trim() || null,
      iso_accreditations: [],
      city: meta.city?.trim() || null,
      country: meta.country?.trim() || null,
      contact_email: email,
      contact_phone: meta.mobile?.trim() || null,
      contact_person_name: fullName || null,
      status: "active",
      notes: null,
      gst_number: meta.gst_number?.trim() || null,
      address: meta.address?.trim() || null,
      pin_code: meta.pin_code?.trim() || null,
      state: meta.state?.trim() || null,
      logo_url: null,
      created_at: now,
      updated_at: now,
    });
  } else {
    role = "individual";
    approvalStatus = "approved";
    orgId = independentOrgId;
  }

  const profile: Profile = {
    id: uid,
    org_id: orgId,
    full_name: fullName,
    role,
    approval_status: approvalStatus,
    is_active: true,
    designation: meta.designation?.trim() || null,
    mobile: meta.mobile?.trim() || null,
    city: meta.city?.trim() || null,
    country: meta.country?.trim() || null,
    address: meta.address?.trim() || null,
    state: meta.state?.trim() || null,
    pin_code: meta.pin_code?.trim() || null,
    occupation: meta.occupation?.trim() || null,
    qualification: meta.qualification?.trim() || null,
    photo_url: null,
    education: null,
    experience: null,
    skills: null,
    date_of_birth: meta.date_of_birth?.trim() || null,
    industry: meta.industry?.trim() || null,
    employee_count: meta.employee_count?.trim() || null,
    email,
    employee_code: meta.employee_code?.trim() || null,
    department: meta.department?.trim() || null,
    created_at: now,
    updated_at: now,
  };

  await setDoc(doc(firestore, "profiles", uid), profile);
  return profile;
}

export async function createOrgEmployeeWithSecondaryAuth(params: {
  email: string;
  password: string;
  orgId: string;
  /** The invite record to mark as accepted, when one was made. */
  inviteId?: string;
  fullName: string;
  designation: string;
  mobile: string;
  employeeCode: string;
  department: string;
}): Promise<{ userId: string }> {
  const secondaryAuth = getSecondaryAuth();
  try {
    const cred = await createUserWithEmailAndPassword(
      secondaryAuth,
      params.email,
      params.password,
    );
    const uid = cred.user.uid;
    const now = nowIso();
    const profile: Profile = {
      id: uid,
      org_id: params.orgId,
      full_name: params.fullName,
      role: "org_employee",
      approval_status: "approved",
      is_active: true,
      designation: params.designation || null,
      mobile: params.mobile || null,
      city: null,
      country: null,
      address: null,
      state: null,
      pin_code: null,
      occupation: null,
      qualification: null,
      photo_url: null,
      education: null,
      experience: null,
      skills: null,
      date_of_birth: null,
      industry: null,
      employee_count: null,
      email: params.email,
      employee_code: params.employeeCode || null,
      department: params.department || null,
      created_at: now,
      updated_at: now,
    };
    try {
      await setDoc(doc(firestore, "profiles", uid), profile);
    } catch (err) {
      // A login without a profile cannot be used, and would block this email
      // from being added again.
      await deleteUser(cred.user).catch(() => {});
      throw err;
    }
    if (params.inviteId) {
      await updateDoc(doc(firestore, "org_invites", params.inviteId), {
        accepted_at: now,
      });
    }
    return { userId: uid };
  } finally {
    await firebaseSignOut(secondaryAuth).catch(() => {});
  }
}
