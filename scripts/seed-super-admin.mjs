/**
 * Creates (or signs in to) the Bootstrap Super Admin user in Firebase Auth
 * and provisions the Quality International platform org + super_admin profile
 * in Cloud Firestore.
 *
 * Usage:
 *   SUPER_ADMIN_EMAIL="qicoding1@gmail.com" SUPER_ADMIN_PASSWORD="<password>" node scripts/seed-super-admin.mjs
 */
import crypto from "node:crypto";
import { initializeApp } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
} from "firebase/auth";
import {
  collection,
  doc,
  getDocs,
  getFirestore,
  query,
  setDoc,
  where,
} from "firebase/firestore";

const email = (process.env.SUPER_ADMIN_EMAIL || "qicoding1@gmail.com")
  .trim()
  .toLowerCase();
const password = process.env.SUPER_ADMIN_PASSWORD || "";

if (!password || password.length < 8) {
  console.error(
    "Error: Set SUPER_ADMIN_PASSWORD (min 8 chars) before running this script.",
  );
  process.exit(1);
}

const app = initializeApp({
  apiKey:
    process.env.VITE_FIREBASE_API_KEY ||
    "AIzaSyA4pM6J2vFyf9lB8jBfG6uHMJ8evLpY7Pc",
  authDomain:
    process.env.VITE_FIREBASE_AUTH_DOMAIN ||
    "training-management-8b88e.firebaseapp.com",
  projectId: process.env.VITE_FIREBASE_PROJECT_ID || "training-management-8b88e",
  storageBucket:
    process.env.VITE_FIREBASE_STORAGE_BUCKET ||
    "training-management-8b88e.firebasestorage.app",
  messagingSenderId:
    process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "1039820052211",
  appId:
    process.env.VITE_FIREBASE_APP_ID ||
    "1:1039820052211:web:f0aba3ac65250df8048986",
});

const auth = getAuth(app);
const db = getFirestore(app);

let cred;
try {
  cred = await createUserWithEmailAndPassword(auth, email, password);
  console.log(`Created Firebase Auth user: ${email} (uid=${cred.user.uid})`);
} catch (err) {
  if (err?.code === "auth/email-already-in-use") {
    cred = await signInWithEmailAndPassword(auth, email, password);
    console.log(`Signed in existing Firebase Auth user: ${email} (uid=${cred.user.uid})`);
  } else {
    console.error("Failed to create/sign in Super Admin:", err?.code || err?.message || err);
    process.exit(1);
  }
}

const uid = cred.user.uid;
const now = new Date().toISOString();

async function ensureOrg(type, name) {
  const snap = await getDocs(
    query(collection(db, "organizations"), where("type", "==", type)),
  );
  if (!snap.empty) return snap.docs[0].id;
  const id = crypto.randomUUID();
  await setDoc(doc(db, "organizations", id), {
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

await setDoc(
  doc(db, "bootstrap_super_admins", email),
  { email, created_at: now },
  { merge: true },
);

await setDoc(
  doc(db, "profiles", uid),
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

console.log(
  `Provisioned super_admin profile in Firestore (uid=${uid}, platformOrgId=${platformOrgId}).`,
);
process.exit(0);
