#!/usr/bin/env bash
set -euo pipefail

PROJECT_ID="training-management-8b88e"
SUPER_ADMIN_EMAIL="qicoding1@gmail.com"

echo "=================================================="
echo " Quality International — Firebase Deploy Script"
echo " Project: ${PROJECT_ID}"
echo "=================================================="

git pull origin master || true

echo ""
echo "[1/5] Installing frontend & Cloud Functions dependencies..."
npm install
npm --prefix functions install

echo ""
echo "[2/5] Building frontend & Cloud Functions..."
npm run build
npm run build:functions

echo ""
echo "[3/5] Signing in to Firebase CLI..."
npx --yes firebase-tools login --no-localhost

echo ""
echo "[4/5] Deploying Hosting, Firestore rules/indexes, and Storage rules..."
npx --yes firebase-tools deploy \
  --only hosting,firestore,storage \
  --project "${PROJECT_ID}"

echo ""
echo "[4b/5] Deploying Cloud Functions (requires Blaze plan)..."
if ! npx --yes firebase-tools deploy --only functions --project "${PROJECT_ID}"; then
  echo "Note: Cloud Functions deploy skipped/failed (check Blaze plan in Firebase Console)."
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
echo " DONE! Live URL: https://${PROJECT_ID}.web.app"
echo "=================================================="
