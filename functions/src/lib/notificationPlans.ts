/**
 * Decides who is told about a change in the database, and in which words.
 * Nothing here reads or writes data, so every rule can be tested on its own;
 * handlers/notificationEvents.ts finds the people and saves the notifications.
 *
 * Amounts are left out on purpose, and nothing about payments is ever
 * addressed to a trainer.
 */

export type Row = Record<string, unknown>;

export type Audience =
  /** Super admins and QI employees, never trainers. */
  | { to: "office"; except?: string | null }
  /** One person, only while they hold one of these roles. */
  | { to: "person"; id: string; roles: readonly string[] }
  /** The learners of a training, whichever portal they use. */
  | { to: "learners"; ids: readonly string[] }
  /** Whoever pays for this learner: the learner, or their organization's admins. */
  | { to: "payer"; learnerId: string };

export type NotificationPlan = {
  audience: Audience;
  /** Same key + same person = same notification, however often it is sent. */
  key: string;
  kind: string;
  title: string;
  body: string;
  link: (role: string) => string;
  metadata: Row;
};

const QI = "/dashboard/quality-international";
const CUSTOMER_ROLES = ["org_admin", "org_employee", "individual"] as const;
const TRAINER_ROLES = ["trainer", "super_admin", "employee"] as const;

/** Organization employees use the learner portal; only admins have their own. */
function portal(role: string): string {
  return role === "org_admin" ? "/dashboard/organization" : "/dashboard/individual";
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** "Request: ISO 17025" and "Assigned: ISO 17025" are both "ISO 17025". */
export function trainingName(request: Row | null): string {
  const title = text(request?.title).replace(/^(Request|Assigned):\s*/i, "");
  return title.slice(0, 180) || "Training";
}

/** "2026-12-28" -> "28 Dec 2026"; anything else gives "". */
export function plainDate(value: unknown): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(value));
  if (!match) return "";
  const date = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function plansForNewEnquiry(id: string, enquiry: Row): NotificationPlan[] {
  const about = text(enquiry.service) || text(enquiry.standard);
  const from = [text(enquiry.name), text(enquiry.organization)].filter(Boolean).join(", ");
  return [
    {
      audience: { to: "office" },
      key: `enquiry_${id}`,
      kind: "website_enquiry",
      title: `New website enquiry: ${from.slice(0, 200) || "Visitor"}`,
      body: about ? `They are asking about ${about}.` : "Open Website Enquiries to reply.",
      link: () => `${QI}/enquiries`,
      metadata: { enquiry_id: id },
    },
  ];
}

/** `before` is null for a new request. `eventId` stays the same on a retry. */
export function plansForTrainingRequest(
  id: string,
  before: Row | null,
  after: Row,
  eventId: string,
): NotificationPlan[] {
  const plans: NotificationPlan[] = [];
  const name = trainingName(after);
  const requester = text(after.requested_by);
  const trainer = text(after.trainer_id);
  const date = plainDate(after.training_date);
  const status = after.status;
  const metadata = { training_request_id: id };
  const statusChanged = before !== null && before.status !== status;

  if (before === null && status === "pending") {
    plans.push({
      audience: { to: "office", except: requester || null },
      key: `request_${id}`,
      kind: "training_request",
      title: `New training request: ${name}`,
      body: "Open Training Requests to approve or reject it.",
      link: () => `${QI}/training-requests`,
      metadata,
    });
  }

  if (requester && statusChanged && before?.status === "pending" && status === "approved") {
    plans.push({
      audience: { to: "person", id: requester, roles: CUSTOMER_ROLES },
      key: `approved_${eventId}`,
      kind: "request_approved",
      title: `Training request approved: ${name}`,
      body: "Quality International will now fix the trainer and the date.",
      link: (role) => `${portal(role)}/training-plan`,
      metadata,
    });
  }
  if (requester && statusChanged && status === "rejected") {
    plans.push({
      audience: { to: "person", id: requester, roles: CUSTOMER_ROLES },
      key: `rejected_${eventId}`,
      kind: "request_rejected",
      title: `Training request not approved: ${name}`,
      body: "Please contact Quality International if you would like to know more.",
      link: (role) => `${portal(role)}/training-plan`,
      metadata,
    });
  }

  // While a training is on hold its trainer and date are still being tried
  // out, so people hear about them only once it is scheduled.
  if (status !== "scheduled") return plans;
  const newlyScheduled = before === null || statusChanged;
  const dateChanged = !newlyScheduled && before?.training_date !== after.training_date;

  if (requester && (newlyScheduled || dateChanged)) {
    plans.push({
      audience: { to: "person", id: requester, roles: CUSTOMER_ROLES },
      key: `scheduled_${eventId}`,
      kind: "training_scheduled",
      title: `${dateChanged ? "Training date changed" : "Training scheduled"}: ${name}`,
      body: date ? `The training is on ${date}.` : "Open Assigned Trainings for details.",
      link: (role) => `${portal(role)}/assigned-trainings`,
      metadata,
    });
  }
  // Invited learners hold an invitation with the old date, so they hear of a
  // new one too, also when it was moved while on hold. Before they are invited,
  // the invitation itself brings them the date.
  const learners = (Array.isArray(after.employee_ids) ? after.employee_ids : []).filter(
    (id): id is string => typeof id === "string" && id !== "" && id !== requester,
  );
  const dayMoved = before !== null && before.training_date !== after.training_date;
  const backFromHold = before !== null && before.status === "hold";
  if (learners.length && (dayMoved || backFromHold) && text(before?.invitation_sent_at)) {
    plans.push({
      audience: { to: "learners", ids: learners },
      key: `moved_${eventId}`,
      kind: "training_scheduled",
      title: `${dayMoved ? "Training date changed" : "Training scheduled"}: ${name}`,
      body: `${date ? `The training is now on ${date}. ` : ""}Open Assigned Trainings for the time and meeting link.`,
      link: (role) => `${portal(role)}/assigned-trainings`,
      metadata,
    });
  }
  const newTrainer = newlyScheduled || text(before?.trainer_id) !== trainer;
  if (trainer && (newTrainer || dateChanged)) {
    plans.push({
      audience: { to: "person", id: trainer, roles: TRAINER_ROLES },
      key: `trainer_${eventId}`,
      kind: "trainer_assigned",
      title: `${newTrainer ? "You are the trainer for" : "Training date changed"}: ${name}`,
      body: date ? `The training is on ${date}.` : "Open Assign Programmes for details.",
      link: () => `${QI}/assign-programmes`,
      metadata,
    });
  }
  return plans;
}

/**
 * One payer's rows for a training are saved together with the same time stamp,
 * so an organization paying for twenty people gives one notification.
 */
export function plansForPayment(
  before: Row | null,
  after: Row,
  request: Row | null,
): NotificationPlan[] {
  if (before?.payment_status === after.payment_status) return [];
  const requestId = text(after.training_request_id);
  const learnerId = text(after.user_id);
  if (!requestId || !learnerId) return [];
  const name = trainingName(request);
  const metadata = { training_request_id: requestId };

  if (after.payment_status === "submitted") {
    return [
      {
        audience: { to: "office" },
        key: `proof_${requestId}_${text(after.proof_submitted_by)}_${text(after.proof_submitted_at)}`,
        kind: "payment_submitted",
        title: `Payment proof to check: ${name}`,
        body: "Open Finance Management to verify or reject it.",
        link: () => `${QI}/finance`,
        metadata,
      },
    ];
  }
  if (after.payment_status === "paid") {
    return [
      {
        audience: { to: "payer", learnerId },
        key: `paid_${requestId}_${text(after.verified_at)}`,
        kind: "payment_verified",
        title: `Payment received: ${name}`,
        body: "Thank you. Your payment is verified; the invoice is under Training Payment.",
        link: (role) => `${portal(role)}/training-payment`,
        metadata,
      },
    ];
  }
  return [];
}

export function plansForEvaluation(
  id: string,
  before: Row | null,
  after: Row,
  request: Row | null,
  learnerName: string,
  eventId: string,
): NotificationPlan[] {
  if (before?.status === after.status) return [];
  const name = trainingName(request);
  const metadata = {
    evaluation_id: id,
    training_request_id: text(after.training_request_id) || null,
  };

  if (after.status === "submitted") {
    const trainer = text(request?.trainer_id);
    return [
      {
        audience: trainer
          ? { to: "person", id: trainer, roles: TRAINER_ROLES }
          : { to: "office" },
        key: `answers_${eventId}`,
        kind: "test_submitted",
        title: `Test to check: ${name}`,
        body: `${learnerName || "A learner"} has submitted the answers.`,
        link: () => `${QI}/evaluation`,
        metadata,
      },
    ];
  }
  const learner = text(after.user_id);
  if (after.status === "evaluated" && learner) {
    return [
      {
        audience: { to: "person", id: learner, roles: CUSTOMER_ROLES },
        key: `result_${eventId}`,
        kind: "test_result",
        title: `Test result ready: ${name}`,
        body: "Your answers have been checked. Open your evaluations to see the score.",
        link: (role) => `${portal(role)}/evaluations`,
        metadata,
      },
    ];
  }
  return [];
}
