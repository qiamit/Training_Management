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
- **Storage Bucket:** `training-management-8b88e.firebasestorage.app` (see [File storage](#file-storage))

## Local setup

1. In the [Firebase Console](https://console.firebase.google.com/project/training-management-8b88e), enable:
   - **Authentication** → Sign-in method → **Email/Password**
   - **Cloud Firestore** (in Production mode)
   - **Storage**, with the bucket from [File storage](#file-storage)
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

## File storage

Uploaded files are in the project's default bucket,
`training-management-8b88e.firebasestorage.app`. It is in the US, because Google
gives free storage only in `us-central1`, `us-east1` and `us-west1`: 5 GB, and
100 GB of downloads a month. A bucket in Mumbai is paid from the first file. The
bucket is named in `functions/src/region.ts`, `VITE_FIREBASE_STORAGE_BUCKET`
(`.env`, default in `src/lib/firebase/config.ts`) and `.firebaserc`, which
decides where `storage.rules` is deployed.

Set up once per project, **before** the first deploy that uses the bucket:

```bash
PROJECT=training-management-8b88e
BUCKET=$PROJECT.firebasestorage.app
ACCOUNT=1039820052211-compute@developer.gserviceaccount.com   # runs the functions

# 1. It must print one of the three free regions
gcloud storage buckets describe gs://$BUCKET --format="value(location)"

# 2. Let the website read files with fetch (certificates, slides, study material)
gcloud storage buckets update gs://$BUCKET --cors-file=storage.cors.json

# 3. Let the functions make links to study material
gcloud services enable iamcredentials.googleapis.com --project=$PROJECT
gcloud iam service-accounts add-iam-policy-binding $ACCOUNT --project=$PROJECT \
  --member="serviceAccount:$ACCOUNT" --role=roles/iam.serviceAccountTokenCreator

# 4. Let the storage rules look up who is asking in the database. Without it every
#    upload fails with storage/unauthorized. The Firebase CLI offers to do this
#    when it deploys the rules, but not when it runs without questions.
gcloud projects add-iam-policy-binding $PROJECT --condition=None \
  --member="serviceAccount:service-1039820052211@gcp-sa-firebasestorage.iam.gserviceaccount.com" \
  --role=roles/firebaserules.firestoreServiceAgent
```

Learners open study material through a link that `studyMaterial` makes after
checking their trainings. It opens one file, straight from storage, for five
minutes. Without step 3 the function sends the file itself: that works, but many
learners opening large files together would fill it up. AI slides always go
through the function, which removes the trainer notes.

## AI provider keys

A super admin pastes the key of an AI provider in Company Setting, AI Setting.
The `apiKeys` function puts it in Google Secret Manager, as a version of the
secret `ai-provider-keys`, and the database keeps only the version's number and
the last four characters. The key is not shown again, and database backups do
not hold it.

Set up once per project, **before** the first deploy that uses the secret:

```bash
PROJECT=training-management-8b88e
ACCOUNT=1039820052211-compute@developer.gserviceaccount.com   # runs the functions

gcloud secrets create ai-provider-keys --project=$PROJECT \
  --replication-policy=user-managed --locations=asia-south1
for ROLE in secretAccessor secretVersionManager; do
  gcloud secrets add-iam-policy-binding ai-provider-keys --project=$PROJECT \
    --member="serviceAccount:$ACCOUNT" --role=roles/secretmanager.$ROLE
done
```

A key saved before this was in the database. It keeps working, and the first use
of AI after the deploy moves it. Backups from before still hold it: make a new
key at the AI provider, paste it in the app, and delete the old one there.

On the emulators the keys are kept in the emulator's own database instead.

## 2-step login

QI staff turn it on for their own account in Company Setting, 2-Step Login: scan
a QR code with an authenticator app, enter the code it shows. From then on
Firebase itself asks for a code after the password, on every page and API.

Set up once per project. The first step moves the project to "Firebase
Authentication with Identity Platform", which has 50,000 people a month free for
email sign-in:

1. Firebase Console, Authentication, Settings: **Upgrade to Identity Platform**.
2. Switch on authenticator apps, and refuse passwords under 8 characters also
   on Firebase's own reset page:

```bash
PROJECT=training-management-8b88e
curl -X PATCH -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  -H "x-goog-user-project: $PROJECT" -H "Content-Type: application/json" \
  "https://identitytoolkit.googleapis.com/admin/v2/projects/$PROJECT/config?updateMask=mfa,passwordPolicyConfig" \
  -d '{
    "mfa": { "state": "ENABLED", "providerConfigs": [
      { "state": "ENABLED", "totpProviderConfig": { "adjacentIntervals": 1 } } ] },
    "passwordPolicyConfig": { "passwordPolicyEnforcementState": "ENFORCE",
      "forceUpgradeOnSignin": false,
      "passwordPolicyVersions": [
        { "customStrengthOptions": { "minPasswordLength": 8 } } ] }
  }'
```

Accounts with an older, shorter password can still sign in.

**Lost phone:** type the setup key into the app on the new phone. Without the
key, a project owner removes the second step, after making sure who is asking
(`USER_ID` is in Firebase Console, Authentication, Users):

```bash
curl -X POST -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  -H "x-goog-user-project: $PROJECT" -H "Content-Type: application/json" \
  "https://identitytoolkit.googleapis.com/v1/projects/$PROJECT/accounts:update" \
  -d '{ "localId": "USER_ID", "mfa": {} }'
```

## Staying free

The app needs the Blaze plan, because Cloud Functions and Storage do not run
without it. Blaze has these free amounts and bills only what is above them:

| Part | Free | Above it |
| --- | --- | --- |
| Sign-in | 50,000 people a month | not expected |
| Database | 50,000 reads, 20,000 writes a day, 1 GB | $0.03 for 100,000 reads |
| Website | 360 MB a day, about 1,000 first visits | $0.15 for 1 GB |
| Functions | 2 million calls, 180,000 CPU seconds a month | capped, see below |
| Files | 5 GB, 100 GB of downloads a month (US bucket only) | about $0.02 for 1 GB kept, $0.12 downloaded |
| Function images | 0.5 GB | $0.10 for 1 GB a month |
| Secret Manager | 6 active versions | $0.06 each a month |

Database backups have no free amount: $0.03 for 1 GB a month, which is nothing
that shows on a bill while the database is small. AI is billed by the AI
provider, not by Google Cloud.

Set up once per project:

```bash
PROJECT=training-management-8b88e

# 1. Must print True: only one database of a project has the free amounts
gcloud firestore databases describe --database="(default)" --project=$PROJECT --format="value(freeTier)"
# 2. Must print POINT_IN_TIME_RECOVERY_DISABLED: it has no free amount
gcloud firestore databases describe --database="(default)" --project=$PROJECT \
  --format="value(pointInTimeRecoveryEnablement)"
# 3. Delete old function images after a day, also where the functions were before
for REGION in asia-south1 us-central1; do
  firebase functions:artifacts:setpolicy --project $PROJECT --location $REGION --days 1 --force
done
# 4. At most 6 active secret versions in the whole project
for SECRET in $(gcloud secrets list --project=$PROJECT --format="value(name)"); do
  gcloud secrets versions list $SECRET --project=$PROJECT --filter="state=ENABLED" --format="value(name)" |
    sed "s|^|$SECRET |"
done
```

5. Firebase Console, Settings, Usage and Billing, Details & Settings,
   **Service-level spend caps**: a monthly cap for Cloud Functions. When it is
   reached, the functions stop until the next month; the website, sign-in and
   database go on. It counts the price before Google's discounts, so it can stop
   the functions while they are still free: raise it when the 80% email comes.
   Each function also runs in at most 3 copies (`functions/src/index.ts`).
   There is no such cap for the database, files and website: the budget emails
   are the warning there.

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
Venue or platform: {{4}}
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

## AI evaluation of a whole training

In Evaluation of Trainee, Evaluate All with AI adds one document per answer
sheet to `ai_evaluations`. The `evaluateQueuedAnswers` function marks five
sheets at a time and writes the proposed marks into the same document, so the
page can be closed. Trainees cannot read that collection: a result counts only
once staff save it, one by one or with Save AI Marks. A sheet with a question
the AI skipped has to be opened and marked by a person.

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
storage.cors.json    Websites that may read files from the storage bucket
firebase.json        Firebase Hosting, Firestore, Storage, and Functions configuration
.firebaserc          Default Firebase project and the bucket storage.rules is deployed to
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Vite dev server (port 3000) |
| `npm run build` | Type-check (`tsc -b`) and production build (`dist/`) |
| `npm run build:functions` | Compile Firebase Cloud Functions (`functions/lib/`) |
| `npm run lint` | Lint with Oxlint |
| `npm test` | Tests for GST, invoices, QR codes, payers, question papers and opening study material |
| `npm run test:emulators` | Tests for the database and file rules, payments, certificates, reminders, study material and AI marks, on local Firebase emulators (needs Java and the Firebase CLI; never touches live data) |
| `npm run preview` | Preview production build |
| `npm run deploy` | Build and deploy everything to Firebase |
| `npm run deploy:hosting` | Build and deploy SPA to Firebase Hosting |
| `npm run deploy:functions` | Deploy Cloud Functions to Firebase |
| `npm run deploy:rules` | Deploy Firestore & Storage rules + indexes |
