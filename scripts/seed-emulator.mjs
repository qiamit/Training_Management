// Seeds the local Firebase emulators with the system organizations a live
// project already has. Refuses to run unless FIRESTORE_EMULATOR_HOST is set.
// Usage: FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node scripts/seed-emulator.mjs
import { createRequire } from "node:module";
const require = createRequire(new URL("../functions/package.json", import.meta.url));
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error("Emulator hosts are not set: refusing to touch a live database.");
  process.exit(1);
}
initializeApp({ projectId: "training-management-8b88e" });
const db = getFirestore();
const now = new Date().toISOString();
const base = {
  industry: null, employee_count: null, iso_accreditations: [], city: null,
  country: null, contact_email: null, contact_phone: null, contact_person_name: null,
  status: "active", notes: null, gst_number: null, address: null, pin_code: null,
  state: null, logo_url: null, created_at: now, updated_at: now,
};
for (const [id, name, type] of [
  ["platform-org", "Quality International", "platform"],
  ["independent-org", "Independent Learners", "independent"],
]) {
  await db.doc(`organizations/${id}`).set({ id, name, type, ...base });
}
console.log("Seeded platform and independent organizations.");

// The test super admin (see scripts/emulator-test-accounts.json). Rules never
// let anyone make themselves super admin, so it is created here, as on live.
const accounts = JSON.parse(
  (await import("node:fs")).readFileSync(new URL("./emulator-test-accounts.json", import.meta.url), "utf8"),
);
const email = accounts.accounts.superAdmin;
let user;
try {
  user = await getAuth().getUserByEmail(email);
} catch {
  user = await getAuth().createUser({ email, password: accounts.password, emailVerified: true });
}
await getAuth().updateUser(user.uid, { emailVerified: true });
const p = (v) => v ?? null;
await db.doc(`profiles/${user.uid}`).set({
  id: user.uid, org_id: "platform-org", full_name: "QA Super Admin", role: "super_admin",
  approval_status: "approved", is_active: true, designation: "QA Lead", mobile: "+91 9000000001",
  city: p(), country: p(), address: p(), state: p(), pin_code: p(), occupation: p(),
  qualification: p(), photo_url: p(), education: p(), experience: p(), skills: p(),
  date_of_birth: p(), industry: p(), employee_count: p(), email, employee_code: p(),
  department: p(), created_at: now, updated_at: now,
});
console.log("Seeded the test super admin profile.");
