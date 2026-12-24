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

3. Turn on email and WhatsApp invitations (see [below](#email-and-whatsapp-invitations)).

`firebase.json` rewrites all Hosting routes to `/index.html` for SPA routing.

The database and the Cloud Functions are both in Mumbai (`asia-south1`). The
functions' region is set in `functions/src/region.ts`, the one the website calls
in `VITE_FIREBASE_FUNCTIONS_REGION` (default in `src/lib/firebase/config.ts`):
change them together. A database's location can never be changed.

## Email and WhatsApp invitations

`sendTrainingInvitation` uses four secrets. Firebase will not deploy the
function until each has a value, and asks for any that are missing. For a
channel you are not using yet, enter `not-set`: the app then shows that channel
as "Not Set Up" and offers a button to send each WhatsApp message by hand.

```bash
firebase functions:secrets:set RESEND_API_KEY
firebase functions:secrets:set INVITE_FROM_EMAIL
firebase functions:secrets:set WHATSAPP_ACCESS_TOKEN
firebase functions:secrets:set WHATSAPP_PHONE_NUMBER_ID
npm run deploy:functions   # a new value only takes effect after a deploy
```

If any of these names is already in `functions/.env`, remove it there first: the
same name cannot be both a plain variable and a secret.

**Email (Resend).** Verify the sender's domain in Resend, then set
`INVITE_FROM_EMAIL` to an address on it, such as
`Quality International <training@qictpl.com>`. Until a domain is verified,
Resend only delivers to the account owner's own address.

**WhatsApp (Meta Cloud API).** WhatsApp delivers a first message only when it
uses an approved template. In WhatsApp Manager create a Utility template named
`training_invitation`, language English (`en`), with this body:

```
Hello {{1}}, you are invited to a training by Quality International.

Programme: {{2}}
Date and time: {{3}}
Platform: {{4}}
Trainer: {{5}}
Join link: {{6}}
Meeting password: {{7}}

This training is also in your portal under Assigned Trainings.
```

Use a permanent System User access token; the token on Meta's test page expires
within a day. To use another template or API version, set
`WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE` or
`WHATSAPP_GRAPH_VERSION` in `functions/.env`.

`npm --prefix functions test` checks the sending code against fake email and
WhatsApp services; it never sends a real message.

## Automatic reminders

`sendReminders` runs every day at 9 AM India time and reminds learners of a
training (3 days and 1 day before), payers of an open payment (3, 7 and 14 days
after the payment link) and learners of an unfinished test (2, 5 and 10 days
after the question paper). The days are at the top of
`functions/src/lib/reminders.ts`.

- **Off until switched on** in Company Setting → Reminders.
- Goes to the portal, and by email once the email secrets above are set.
  WhatsApp is not used: it needs approved templates of its own.
- Each reminder is recorded in the `reminder_log` collection and never sent twice.
- The deploy creates one Cloud Scheduler job (Blaze plan, which Cloud Functions
  already need; Google includes three jobs free per billing account).

## Notification bell

Every signed-in page has a bell with the person's own notifications, stored one
document per person in `app_notifications`. The Cloud Functions in
`functions/src/handlers/notificationEvents.ts` add them when a website enquiry,
training request, payment or test changes; who is told and in which words is in
`functions/src/lib/notificationPlans.ts`. Anything whose `kind` starts with
`payment` is hidden from trainers and in Trainer Mode.

## Project structure

```
src/
  features/auth/     Firebase Auth provider + route guards
  lib/auth/          Role / portal config
  lib/firebase/      Firebase config, Firestore/Storage/Functions client, types, provisioning
  pages/             Landing, login, dashboards
  components/        Shell + brand
functions/
  src/               Firebase Cloud Functions v2 (Node.js 22 + TypeScript + firebase-admin)
tests/               Automatic tests (unit, and rules and flows on emulators)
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
| `npm test` | Tests for GST, invoices, QR codes, payers and question papers |
| `npm run test:emulators` | Tests for the database and file rules, payments, certificates and reminders, on local Firebase emulators (needs Java and the Firebase CLI; never touches live data) |
| `npm run preview` | Preview production build |
| `npm run deploy` | Build and deploy everything to Firebase |
| `npm run deploy:hosting` | Build and deploy SPA to Firebase Hosting |
| `npm run deploy:functions` | Deploy Cloud Functions to Firebase |
| `npm run deploy:rules` | Deploy Firestore & Storage rules + indexes |
