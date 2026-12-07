# Quality International Training Platform

Vite + React + TypeScript + Tailwind SPA backed by **Firebase** (Authentication, Cloud Firestore, Cloud Storage, Cloud Functions, Analytics) and deployed on **Firebase Hosting**.

## Roles

| Portal | Roles |
|--------|--------|
| Quality International | `super_admin`, `trainer`, `employee` |
| Organization | `org_admin`, `org_employee` (employees use learner dashboard) |
| Individual | `individual` |

- QI staff signups (except bootstrap emails) stay **pending** until a super admin approves them as Employee or Trainer.
- Organization signup creates a tenant + `org_admin` (auto-approved).
- Org admins create or invite employees; invitees become `org_employee`.
- Individual signup joins the Independent Learners org (auto-approved).
- Bootstrap super admin email (default `qicoding1@gmail.com`) is configured via `VITE_BOOTSTRAP_SUPER_ADMIN_EMAILS` and/or the `bootstrap_super_admins` Firestore collection.

## Firebase Project

- **Project ID:** `training-management-8b88e`
- **Auth Domain:** `training-management-8b88e.firebaseapp.com`
- **Storage Bucket:** `training-management-8b88e.firebasestorage.app`

## Local setup

1. In the [Firebase Console](https://console.firebase.google.com/project/training-management-8b88e), enable:
   - **Authentication** → Sign-in method → **Email/Password**
   - **Cloud Firestore** (in Production mode)
   - **Storage** (default bucket `training-management-8b88e.firebasestorage.app`)
   - **Hosting**
   - **Functions** (Blaze plan required for Cloud Functions)

2. Copy environment variables:

```bash
cp .env.example .env
```

3. Install dependencies (frontend + Cloud Functions):

```bash
npm install
npm --prefix functions install
```

4. Run the local dev server:

```bash
npm run dev
```

## Deploy on Firebase

1. Install and sign in to the Firebase CLI:

```bash
npm install -g firebase-tools
firebase login
```

2. Deploy security rules, indexes, Cloud Functions, and Firebase Hosting:

```bash
# Deploy everything (Hosting + Firestore rules/indexes + Storage rules + Cloud Functions)
npm run deploy

# Or deploy individually:
npm run deploy:rules
npm run deploy:functions
npm run deploy:hosting
```

3. Optional Cloud Function secrets (for email & WhatsApp invitations in `sendTrainingInvitation`):

```bash
firebase functions:secrets:set RESEND_API_KEY
firebase functions:secrets:set INVITE_FROM_EMAIL
firebase functions:secrets:set WHATSAPP_ACCESS_TOKEN
firebase functions:secrets:set WHATSAPP_PHONE_NUMBER_ID
```

`firebase.json` rewrites all Hosting routes to `/index.html` for SPA routing.

## Project structure

```
src/
  features/auth/     Firebase Auth provider + route guards
  lib/auth/          Role / portal config
  lib/firebase/      Firebase config, Firestore/Storage/Functions client, types, provisioning
  pages/             Landing, login, dashboards
  components/        Shell + brand
functions/
  src/               12 Firebase Cloud Functions v2 (Node.js 22 + TypeScript + firebase-admin)
firestore.rules      Role-based Firestore security rules
firestore.indexes.json
storage.rules        Firebase Storage rules (org-assets, training-assets, certificates)
firebase.json        Firebase Hosting, Firestore, Storage, and Functions configuration
.firebaserc          Default Firebase project alias (training-management-8b88e)
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Vite dev server (port 3000) |
| `npm run build` | Type-check (`tsc -b`) and production build (`dist/`) |
| `npm run build:functions` | Compile Firebase Cloud Functions (`functions/lib/`) |
| `npm run lint` | Lint with Oxlint |
| `npm run preview` | Preview production build |
| `npm run deploy` | Build and deploy everything to Firebase |
| `npm run deploy:hosting` | Build and deploy SPA to Firebase Hosting |
| `npm run deploy:functions` | Deploy Cloud Functions to Firebase |
| `npm run deploy:rules` | Deploy Firestore & Storage rules + indexes |
