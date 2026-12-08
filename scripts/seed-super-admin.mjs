/**
 * Creates (or updates) the Bootstrap Super Admin user in Firebase Auth
 * and provisions the Quality International platform org, Independent Learners org,
 * bootstrap_super_admins entry, and super_admin profile in Cloud Firestore using
 * the Firebase Admin SDK (bypasses client security rules safely).
 *
 * Prerequisites:
 *   - Run `npm --prefix functions install`
 *   - Authenticate with Google Application Default Credentials (`gcloud auth application-default login`,
 *     Google Cloud Shell, or set `GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json`)
 *
 * Usage:
 *   SUPER_ADMIN_EMAIL="qicoding1@gmail.com" SUPER_ADMIN_PASSWORD="<password>" node scripts/seed-super-admin.mjs
 */
import crypto from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const functionsRequire = createRequire(
  path.resolve(__dirname, "../functions/package.json"),
);

const { getApps, initializeApp } = functionsRequire("firebase-admin/app");
const { getAuth } = functionsRequire("firebase-admin/auth");
const { getFirestore } = functionsRequire("firebase-admin/firestore");

const projectId =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  "training-management-8b88e";

const email = (process.env.SUPER_ADMIN_EMAIL || "").trim().toLowerCase();
const password = process.env.SUPER_ADMIN_PASSWORD || "";

if (!email) {
  console.error("Error: Set SUPER_ADMIN_EMAIL before running this script.");
  process.exit(1);
}
if (!password || password.length < 8) {
  console.error(
    "Error: Set SUPER_ADMIN_PASSWORD (min 8 chars) before running this script.",
  );
  process.exit(1);
}

if (getApps().length === 0) {
  initializeApp({ projectId });
}

const adminAuth = getAuth();
const adminDb = getFirestore();

let userRecord;
try {
  userRecord = await adminAuth.getUserByEmail(email);
  await adminAuth.updateUser(userRecord.uid, {
    password,
    emailVerified: true,
    displayName: userRecord.displayName || "Super Admin",
  });
  console.log(`Updated existing Firebase Auth user: ${email} (uid=${userRecord.uid})`);
} catch (err) {
  if (err?.code === "auth/user-not-found") {
    userRecord = await adminAuth.createUser({
      email,
      password,
      emailVerified: true,
      displayName: "Super Admin",
    });
    console.log(`Created Firebase Auth user: ${email} (uid=${userRecord.uid})`);
  } else {
    console.error("Failed to create/update Super Admin:", err?.message || err);
    process.exit(1);
  }
}

const uid = userRecord.uid;
const now = new Date().toISOString();

async function ensureOrg(type, name) {
  const snap = await adminDb
    .collection("organizations")
    .where("type", "==", type)
    .limit(1)
    .get();
  if (!snap.empty) return snap.docs[0].id;
  const id = `system-${type}-${crypto.randomUUID().slice(0, 8)}`;
  await adminDb.collection("organizations").doc(id).set({
    id,
    name,
    type,
    industry: null,
    employee_count: null,
    iso_accreditations: [],
    city: null,
    country: null,
    contact_email: type === "platform" ? email : null,
    contact_phone: null,
    contact_person_name: type === "platform" ? "Super Admin" : null,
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

const platformOrgId = await ensureOrg("platform", "Quality International");
await ensureOrg("independent", "Independent Learners");

const batch = adminDb.batch();
batch.set(
  adminDb.collection("bootstrap_super_admins").doc(email),
  { email, created_at: now },
  { merge: true },
);
batch.set(
  adminDb.collection("profiles").doc(uid),
  {
    id: uid,
    org_id: platformOrgId,
    full_name: "Super Admin",
    role: "super_admin",
    approval_status: "approved",
    is_active: true,
    designation: "Super Admin",
    mobile: null,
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
    email,
    employee_code: null,
    department: null,
    created_at: now,
    updated_at: now,
  },
  { merge: true },
);
await batch.commit();

console.log(
  `Provisioned super_admin profile in Firestore (uid=${uid}, platformOrgId=${platformOrgId}).`,
);
process.exit(0);
