/**
 * Mumbai, next to the database. The website calls the same region:
 * VITE_FIREBASE_FUNCTIONS_REGION in src/lib/firebase/config.ts.
 */
export const REGION = "asia-south1";

/**
 * Uploaded files: the project's default bucket, in the US. Google's free
 * storage (5 GB, and 100 GB of downloads a month) exists only in three US
 * regions; a bucket in Mumbai is paid from the first file. The website's bucket
 * (`VITE_FIREBASE_STORAGE_BUCKET`) and `.firebaserc` must name the same one.
 */
export const STORAGE_BUCKET = "training-management-8b88e.firebasestorage.app";
