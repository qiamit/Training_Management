import * as logger from "firebase-functions/logger";
import { adminDb, nowIso } from "../firebaseAdmin";
import { escapeHtml } from "../lib/html";
import { mapLimited, sendEmail, type DeliveryConfig } from "../lib/messageDelivery";
import { dueReminders, isActive, type Reminder, type ReminderData } from "../lib/reminders";

type Row = Record<string, any> & { id: string };

const SITE_URL = "https://qictpl.com";
// Resend allows 10 requests a second per team; five at a time stays near it.
const PARALLEL_SENDS = 5;
const ALREADY_EXISTS = 6;

/**
 * Sends today's reminders, if a super admin has switched them on in Company
 * Setting. Safe to run again: `reminder_log` holds one document per reminder
 * ever sent. It is separate from the notification because people may delete
 * their notifications, and that must not bring the reminder back.
 */
export async function runReminders(
  now: Date,
  email: DeliveryConfig["email"],
): Promise<{ enabled: boolean; due: number; sent: number }> {
  if (!(await remindersEnabled())) {
    logger.info("Reminders are switched off in Company Setting.");
    return { enabled: false, due: 0, sent: 0 };
  }
  const data = await loadData();
  const due = dueReminders(data, now);
  const results = await mapLimited(due, PARALLEL_SENDS, async (reminder) => {
    if (!(await record(reminder))) return false;
    const to = String(data.profiles.get(reminder.userId)?.email ?? "").trim();
    if (email && to) {
      const result = await sendEmail(email, {
        to,
        subject: reminder.title,
        html: emailHtml(reminder),
        idempotencyKey: reminder.key,
      });
      if (!result.ok) {
        logger.warn("Reminder email not sent", { key: reminder.key, reason: result.reason });
      }
      await adminDb
        .collection("reminder_log")
        .doc(reminder.key)
        .update({ email: result.ok ? "sent" : result.reason });
    }
    return true;
  });
  const sent = results.filter(Boolean).length;
  logger.info("Reminders sent", { due: due.length, sent });
  return { enabled: true, due: due.length, sent };
}

async function remindersEnabled(): Promise<boolean> {
  const orgs = await adminDb
    .collection("organizations")
    .where("type", "==", "platform")
    .get();
  // The oldest one, as on the Company Setting page.
  const platform = rowsOf(orgs).sort((a, b) =>
    String(a.created_at).localeCompare(String(b.created_at)),
  )[0];
  if (!platform) return false;
  const settings = await adminDb.collection("company_settings").doc(platform.id).get();
  return settings.data()?.reminders_enabled === true;
}

/** Writes the notification and its log entry together; false if already sent. */
async function record(reminder: Reminder): Promise<boolean> {
  const now = nowIso();
  const batch = adminDb.batch();
  batch.create(adminDb.collection("reminder_log").doc(reminder.key), {
    id: reminder.key,
    user_id: reminder.userId,
    kind: reminder.kind,
    training_request_id: reminder.metadata.training_request_id,
    created_at: now,
  });
  batch.create(adminDb.collection("app_notifications").doc(reminder.key), {
    id: reminder.key,
    user_id: reminder.userId,
    title: reminder.title,
    body: reminder.body,
    kind: reminder.kind,
    link: reminder.link,
    metadata: reminder.metadata,
    read_at: null,
    created_at: now,
    updated_at: now,
  });
  try {
    await batch.commit();
    return true;
  } catch (err) {
    if ((err as { code?: unknown }).code === ALREADY_EXISTS) return false;
    throw err;
  }
}

async function loadData(): Promise<ReminderData> {
  const [scheduled, payments, evaluations] = await Promise.all([
    adminDb.collection("training_requests").where("status", "==", "scheduled").get(),
    adminDb
      .collection("training_participant_payments")
      .where("payment_status", "==", "link_sent")
      .get(),
    // Without the questions and answers, which make up most of the document.
    adminDb
      .collection("trainee_evaluations")
      .where("status", "in", ["link_sent", "in_progress"])
      .select("status", "training_request_id", "user_id", "link_sent_at")
      .get(),
  ]);
  const paymentRows = rowsOf(payments);
  const evaluationRows = rowsOf(evaluations);

  const requests = new Map(rowsOf(scheduled).map((row) => [row.id, row]));
  const others = await loadByIds(
    "training_requests",
    [...paymentRows, ...evaluationRows]
      .map((row) => row.training_request_id)
      .filter((id) => !requests.has(id)),
  );
  for (const [id, row] of others) requests.set(id, row);
  const requestRows = [...requests.values()];

  const [sessions, programmes, profiles] = await Promise.all([
    loadByIds("training_sessions", requestRows.map((row) => row.session_id)),
    loadByIds("training_programmes", requestRows.map((row) => row.programme_id)),
    loadByIds("profiles", [
      ...requestRows.flatMap((row) => row.employee_ids ?? []),
      ...paymentRows.map((row) => row.user_id),
      ...evaluationRows.map((row) => row.user_id),
    ]),
  ]);

  const payerOrgIds = paymentRows.map((row) => profiles.get(row.user_id)?.org_id);
  const [organizations, admins, enrollments] = await Promise.all([
    loadByIds("organizations", payerOrgIds),
    loadWhereIn("profiles", "org_id", payerOrgIds),
    loadWhereIn("enrollments", "session_id", [...sessions.keys()]),
  ]);
  const orgAdmins = new Map<string, Row[]>();
  for (const person of admins) {
    if (person.role !== "org_admin" || !isActive(person)) continue;
    profiles.set(person.id, person);
    orgAdmins.set(person.org_id, [...(orgAdmins.get(person.org_id) ?? []), person]);
  }

  return {
    requests,
    sessions,
    programmes,
    profiles,
    organizations,
    orgAdmins,
    dropped: new Set(
      enrollments
        .filter((row) => row.status === "dropped")
        .map((row) => `${row.session_id}_${row.user_id}`),
    ),
    payments: paymentRows,
    evaluations: evaluationRows,
  };
}

function rowsOf(snap: FirebaseFirestore.QuerySnapshot): Row[] {
  return snap.docs.map((doc) => ({ ...doc.data(), id: doc.id }));
}

function uniqueIds(values: unknown[]): string[] {
  return [
    ...new Set(values.filter((v): v is string => typeof v === "string" && v.length > 0)),
  ];
}

async function loadByIds(collection: string, values: unknown[]): Promise<Map<string, Row>> {
  const ids = uniqueIds(values);
  if (!ids.length) return new Map();
  const snaps = await adminDb.getAll(
    ...ids.map((id) => adminDb.collection(collection).doc(id)),
  );
  return new Map(
    snaps.filter((s) => s.exists).map((s) => [s.id, { ...s.data(), id: s.id }]),
  );
}

async function loadWhereIn(
  collection: string,
  field: string,
  values: unknown[],
): Promise<Row[]> {
  const ids = uniqueIds(values);
  const chunks: string[][] = [];
  // Firestore takes at most 30 values in one "in" filter.
  for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
  const snaps = await Promise.all(
    chunks.map((chunk) => adminDb.collection(collection).where(field, "in", chunk).get()),
  );
  return snaps.flatMap(rowsOf);
}

function emailHtml(reminder: Reminder): string {
  const url = escapeHtml(`${SITE_URL}${reminder.link}`);
  return `
    <div style="font-family:Segoe UI,Arial,sans-serif;line-height:1.5;color:#0f172a">
      <h2 style="margin:0 0 12px">${escapeHtml(reminder.title)}</h2>
      <p>${escapeHtml(reminder.body)}</p>
      <p><a href="${url}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 14px;border-radius:8px;text-decoration:none;font-weight:600">Open Portal</a></p>
    </div>
  `;
}
