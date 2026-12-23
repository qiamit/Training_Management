#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="training-management-8b88e"
SUPER_ADMIN_EMAIL="qicoding1@gmail.com"

echo "=================================================="
echo " Quality International — Firebase Deploy Script"
echo " Project: ${PROJECT_ID}"
echo "=================================================="

git pull origin master || true

if command -v firebase >/dev/null 2>&1; then
  FIREBASE_CMD="firebase"
else
  FIREBASE_CMD="npx --yes firebase-tools"
fi

echo ""
echo "[1/5] Installing frontend & Cloud Functions dependencies..."
npm install
npm --prefix functions install

echo ""
echo "[2/5] Building frontend & Cloud Functions..."
npm run build
npm run build:functions

echo ""
echo "[3/5] Checking Firebase authentication..."
if [ "${CLOUD_SHELL:-}" = "true" ]; then
  echo "Detected Google Cloud Shell (pre-authenticated) — skipping manual login."
elif ${FIREBASE_CMD} projects:list >/dev/null 2>&1; then
  echo "Already authenticated with Firebase CLI."
else
  ${FIREBASE_CMD} login --no-localhost
fi

echo ""
echo "[4/5] Deploying Hosting, Firestore rules/indexes, and Storage rules..."
${FIREBASE_CMD} deploy \
  --only hosting,firestore,storage \
  --project "${PROJECT_ID}"

echo ""
echo "[4b/5] Deploying Cloud Functions (requires Blaze plan)..."
if command -v gcloud >/dev/null 2>&1; then
  PROJECT_NUMBER="$(gcloud projects describe "${PROJECT_ID}" --format='value(projectNumber)' 2>/dev/null || true)"
  if [ -n "${PROJECT_NUMBER}" ]; then
    BUILD_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
    echo "Ensuring Cloud Build IAM roles on ${BUILD_SA}..."
    for ROLE in \
      roles/cloudbuild.builds.builder \
      roles/artifactregistry.writer \
      roles/logging.logWriter \
      roles/storage.objectViewer; do
      gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
        --member="serviceAccount:${BUILD_SA}" \
        --role="${ROLE}" \
        --quiet >/dev/null 2>&1 || true
    done
  fi
fi
echo "If asked for an email or WhatsApp key you do not have yet, type: not-set"
if ! ${FIREBASE_CMD} deploy --only functions --force --project "${PROJECT_ID}"; then
  echo "Note: Cloud Functions deploy skipped/failed (check Blaze plan and Cloud Build IAM in Google Cloud Console)."
fi

echo ""
echo "[5/5] Provisioning Super Admin (${SUPER_ADMIN_EMAIL})..."
read -r -s -p "Enter Super Admin password (min 8 chars, press Enter to skip): " SUPER_ADMIN_PASSWORD
echo ""
if [ -n "${SUPER_ADMIN_PASSWORD}" ]; then
  SUPER_ADMIN_EMAIL="${SUPER_ADMIN_EMAIL}" \
  SUPER_ADMIN_PASSWORD="${SUPER_ADMIN_PASSWORD}" \
  node scripts/seed-super-admin.mjs
else
  echo "Skipped Super Admin creation. You can sign up in the app as ${SUPER_ADMIN_EMAIL}."
fi

echo ""
echo "=================================================="
echo " DONE! Live URLs:"
echo "   https://qictpl.com"
echo "   https://${PROJECT_ID}.web.app"
echo "=================================================="
