/**
 * Decides which reminders are due on a given day. Pure functions: reading and
 * writing the database is done in handlers/sendReminders.ts.
 */

/** Days before a training on which its learners are reminded. */
export const TRAINING_DAYS_BEFORE = [3, 1];
/** Days after a payment link was sent, while the payment is still open. */
export const PAYMENT_DAYS_AFTER = [3, 7, 14];
/** Days after a question paper was sent, while the answers are not submitted. */
export const TEST_DAYS_AFTER = [2, 5, 10];
/**
 * A reminder missed on its day (a failed run) may still go out this many days
 * later. Anything older is dropped, so switching reminders on never sends
 * messages about old, forgotten payments and tests.
 */
const LATE_DAYS = 2;

type Row = Record<string, any> & { id: string };

export type ReminderKind = "training_reminder" | "payment_reminder" | "test_reminder";

export type Reminder = {
  /** Same key, same reminder: it is only ever sent once. */
  key: string;
  userId: string;
  kind: ReminderKind;
  title: string;
  body: string;
  link: string;
  metadata: Record<string, string>;
};

export type ReminderData = {
  /** Every training request the rows below refer to. */
  requests: Map<string, Row>;
  sessions: Map<string, Row>;
  programmes: Map<string, Row>;
  profiles: Map<string, Row>;
  organizations: Map<string, Row>;
  /** Active admins of each organization, by organization id. */
  orgAdmins: Map<string, Row[]>;
  /** `<session id>_<user id>` of learners taken off a session. */
  dropped: Set<string>;
  payments: Row[];
  evaluations: Row[];
};

const istDayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });

function toDate(value: unknown): Date | null {
  if (!value) return null;
  const date =
    typeof (value as { toDate?: unknown }).toDate === "function"
      ? (value as { toDate(): Date }).toDate()
      : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Calendar day in India, YYYY-MM-DD. A plain date stays that date. */
export function istDay(value: unknown): string | null {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = toDate(value);
  return date ? istDayFormat.format(date) : null;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** The step due after `days` days, or null. */
export function stepAfter(steps: number[], days: number): number | null {
  const reached = steps.filter((step) => step <= days);
  if (!reached.length) return null;
  const step = Math.max(...reached);
  return days - step <= LATE_DAYS ? step : null;
}

/** The step due with `days` days left, or null. */
export function stepBefore(steps: number[], days: number): number | null {
  if (days < 0) return null;
  const reached = steps.filter((step) => step >= days);
  if (!reached.length) return null;
  const step = Math.min(...reached);
  return step - days <= LATE_DAYS ? step : null;
}

export function isActive(person: Row | undefined): person is Row {
  return Boolean(
    person && person.is_active === true && person.approval_status === "approved",
  );
}

/** Organization employees use the learner portal; organization admins do not. */
function learnerLink(person: Row, page: { admin: string; learner: string }): string {
  return person.role === "org_admin"
    ? `/dashboard/organization/${page.admin}`
    : `/dashboard/individual/${page.learner}`;
}

function trainingTitle(request: Row, data: ReminderData): string {
  const programme = data.programmes.get(String(request.programme_id ?? ""));
  const own = String(request.title ?? "").replace(/^(Assigned|Request):\s*/i, "");
  return (String(programme?.title ?? "").trim() || own.trim() || "Training").slice(0, 200);
}

const isClosed = (request: Row) =>
  request.status === "cancelled" || request.status === "rejected";

function trainingReminders(data: ReminderData, now: Date, today: string): Reminder[] {
  const out: Reminder[] = [];
  for (const request of data.requests.values()) {
    if (request.status !== "scheduled") continue;
    const session = data.sessions.get(String(request.session_id ?? ""));
    if (session?.status === "cancelled" || session?.status === "completed") continue;
    const startsAt = toDate(session?.starts_at);
    const sessionDay = istDay(session?.starts_at);
    // Moving a training to another day updates only the request, so when the
    // two disagree the request is right and the session's time is out of date.
    const day = istDay(request.training_date) ?? sessionDay;
    if (!day) continue;
    const time = startsAt && sessionDay === day ? startsAt : null;
    if (time && time <= now) continue;
    const daysLeft = daysBetween(today, day);
    const step = stepBefore(TRAINING_DAYS_BEFORE, daysLeft);
    if (step === null) continue;

    const title = trainingTitle(request, data);
    const soon =
      daysLeft === 0 ? "today" : daysLeft === 1 ? "tomorrow" : `in ${daysLeft} days`;
    const date = new Date(`${day}T00:00:00+05:30`).toLocaleDateString("en-IN", {
      dateStyle: "medium",
      timeZone: "Asia/Kolkata",
    });
    const clock = time
      ? ` at ${time.toLocaleTimeString("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" })}`
      : "";
    for (const userId of new Set<string>(request.employee_ids ?? [])) {
      const person = data.profiles.get(userId);
      if (!isActive(person)) continue;
      if (session && data.dropped.has(`${session.id}_${userId}`)) continue;
      out.push({
        key: `reminder_training_${request.id}_${day}_${userId}_${step}`,
        userId,
        kind: "training_reminder",
        title: `Training ${soon}: ${title}`,
        body: `Your training "${title}" is ${soon}, on ${date}${clock}. Open your trainings in the portal for details.`,
        link: learnerLink(person, {
          admin: "ongoing-trainings",
          learner: "assigned-trainings",
        }),
        metadata: { training_request_id: request.id },
      });
    }
  }
  return out;
}

function paymentReminders(data: ReminderData, today: string): Reminder[] {
  // One payer is one group: an organization pays for all its people together,
  // everyone else for themselves (the rule in the app's payer-group.ts).
  const groups = new Map<string, { request: Row; orgId: string | null; userId: string; rows: Row[] }>();
  for (const row of data.payments) {
    if (row.payment_status !== "link_sent" || !(Number(row.amount_cents) > 0)) continue;
    const request = data.requests.get(String(row.training_request_id));
    const person = data.profiles.get(String(row.user_id));
    if (!request || isClosed(request) || !person) continue;
    const orgPays =
      (person.role === "org_admin" || person.role === "org_employee") &&
      person.org_id &&
      !["independent", "platform"].includes(data.organizations.get(person.org_id)?.type);
    const orgId = orgPays ? String(person.org_id) : null;
    const id = `${request.id}_${orgId ?? person.id}`;
    const group = groups.get(id) ?? { request, orgId, userId: person.id, rows: [] };
    group.rows.push(row);
    groups.set(id, group);
  }

  const out: Reminder[] = [];
  for (const [id, { request, orgId, userId, rows }] of groups) {
    const sentDays = rows
      .map((row) => istDay(row.payment_link_sent_at))
      .filter((day): day is string => day !== null)
      .sort();
    const sent = sentDays[sentDays.length - 1];
    if (!sent) continue;
    const step = stepAfter(PAYMENT_DAYS_AFTER, daysBetween(sent, today));
    if (step === null) continue;

    const title = trainingTitle(request, data);
    const rejected = rows.some((row) => String(row.rejection_reason ?? "").trim());
    const payers = orgId
      ? (data.orgAdmins.get(orgId) ?? [])
      : [data.profiles.get(userId)].filter(isActive);
    for (const payer of payers) {
      out.push({
        key: `reminder_payment_${id}_${sent}_${payer.id}_${step}`,
        userId: payer.id,
        kind: "payment_reminder",
        title: `Payment pending: ${title}`,
        body: rejected
          ? `The payment proof for "${title}" could not be verified. Open Training Payment to see the reason and submit it again.`
          : `The payment for "${title}" is still pending. Open Training Payment to see the amount, pay and submit the payment proof. If you have already paid, submit the proof there.`,
        link: `${
          orgId ? "/dashboard/organization" : "/dashboard/individual"
        }/training-payment?training=${request.id}&pay=1`,
        metadata: { training_request_id: request.id },
      });
    }
  }
  return out;
}

function testReminders(data: ReminderData, today: string): Reminder[] {
  const out: Reminder[] = [];
  for (const row of data.evaluations) {
    if (row.status !== "link_sent" && row.status !== "in_progress") continue;
    const request = data.requests.get(String(row.training_request_id));
    const person = data.profiles.get(String(row.user_id));
    const sent = istDay(row.link_sent_at);
    if (!request || isClosed(request) || !isActive(person) || !sent) continue;
    const step = stepAfter(TEST_DAYS_AFTER, daysBetween(sent, today));
    if (step === null) continue;
    const title = trainingTitle(request, data);
    out.push({
      key: `reminder_test_${request.id}_${sent}_${person.id}_${step}`,
      userId: person.id,
      kind: "test_reminder",
      title: `Test not submitted: ${title}`,
      body: `Your test for "${title}" is waiting for you. Open My Evaluations to answer and submit it.`,
      link: learnerLink(person, { admin: "evaluations", learner: "evaluations" }),
      metadata: { training_request_id: request.id, evaluation_id: row.id },
    });
  }
  return out;
}

export function dueReminders(data: ReminderData, now: Date): Reminder[] {
  const today = istDay(now.toISOString())!;
  const all = [
    ...trainingReminders(data, now, today),
    ...paymentReminders(data, today),
    ...testReminders(data, today),
  ];
  return [...new Map(all.map((reminder) => [reminder.key, reminder])).values()];
}
