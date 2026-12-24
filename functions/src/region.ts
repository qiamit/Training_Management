/**
 * Mumbai, next to the database. The website calls the same region:
 * VITE_FIREBASE_FUNCTIONS_REGION in src/lib/firebase/config.ts.
 */
export const REGION = "asia-south1";

/**
 * Uploaded files. This bucket is in the same region as the functions; the
 * project's default bucket is in the US and is not used. The website's bucket
 * (`VITE_FIREBASE_STORAGE_BUCKET`) and `.firebaserc` must name the same one.
 */
export const STORAGE_BUCKET = "training-management-8b88e-mumbai";
