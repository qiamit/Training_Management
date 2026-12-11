import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getAnalytics, isSupported, type Analytics } from "firebase/analytics";
import {
  browserLocalPersistence,
  getAuth,
  setPersistence,
  type Auth,
} from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import { getFunctions, type Functions } from "firebase/functions";

export const firebaseConfig = {
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY ||
    "AIzaSyA4pM6J2vFyf9lB8jBfG6uHMJ8evLpY7Pc",
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    "training-management-8b88e.firebaseapp.com",
  projectId:
    import.meta.env.VITE_FIREBASE_PROJECT_ID || "training-management-8b88e",
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    "training-management-8b88e.firebasestorage.app",
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "1039820052211",
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    "1:1039820052211:web:f0aba3ac65250df8048986",
  measurementId:
    import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-1X9R2NG687",
};

export const firebaseApp: FirebaseApp =
  getApps().find((a) => a.name === "[DEFAULT]") ??
  initializeApp(firebaseConfig);

export const firebaseAuth: Auth = getAuth(firebaseApp);
if (typeof window !== "undefined") {
  void setPersistence(firebaseAuth, browserLocalPersistence).catch(() => {
    /* fallback to default persistence */
  });
}
export const firestore: Firestore = getFirestore(firebaseApp);
export const firebaseStorage: FirebaseStorage = getStorage(firebaseApp);

export const firebaseFunctionsRegion =
  import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || "us-central1";

export const firebaseFunctions: Functions = getFunctions(
  firebaseApp,
  firebaseFunctionsRegion,
);

export const firebaseFunctionsBaseUrl =
  (import.meta.env.VITE_FIREBASE_FUNCTIONS_BASE_URL || "").replace(/\/+$/, "") ||
  `https://${firebaseFunctionsRegion}-${firebaseConfig.projectId}.cloudfunctions.net`;

export let firebaseAnalytics: Analytics | null = null;
if (typeof window !== "undefined") {
  void isSupported()
    .then((supported) => {
      if (supported) {
        firebaseAnalytics = getAnalytics(firebaseApp);
      }
    })
    .catch(() => {
      firebaseAnalytics = null;
    });
}

let secondaryApp: FirebaseApp | null = null;
export function getSecondaryAuth(): Auth {
  if (!secondaryApp) {
    secondaryApp =
      getApps().find((a) => a.name === "secondary-auth") ??
      initializeApp(firebaseConfig, "secondary-auth");
  }
  return getAuth(secondaryApp);
}

const envSiteUrl = (
  (import.meta.env.VITE_SITE_URL as string | undefined) || ""
)
  .trim()
  .replace(/\/+$/, "");

const browserOrigin =
  typeof window !== "undefined"
    ? window.location.origin.replace(/\/+$/, "")
    : "";

export const siteUrl =
  browserOrigin &&
  !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(browserOrigin)
    ? browserOrigin
    : envSiteUrl || browserOrigin || "https://qictpl.com";

export const bootstrapSuperAdminEmails: string[] = (
  import.meta.env.VITE_BOOTSTRAP_SUPER_ADMIN_EMAILS ||
  "qicoding1@gmail.com"
)
  .split(",")
  .map((e: string) => e.trim().toLowerCase())
  .filter(Boolean);
