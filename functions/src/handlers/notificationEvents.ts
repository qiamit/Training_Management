import * as logger from "firebase-functions/logger";
import { onDocumentCreated, onDocumentWritten } from "firebase-functions/v2/firestore";
import { adminDb, nowIso } from "../firebaseAdmin";
import {
  plansForEvaluation,
  plansForNewEnquiry,
  plansForPayment,
  plansForTrainingRequest,
  type Audience,
  type NotificationPlan,
  type Row,
} from "../lib/notificationPlans";
import { REGION } from "../region";

// A part of a CPU is enough here, and it leaves room in Google's limit for the
// project (20 CPUs in Mumbai, of which a deploy takes one for every function).
// One event per copy at a time: less than a whole CPU allows no more.
const opts = {
  region: REGION,
  memory: "256MiB" as const,
  cpu: "gcf_gen1" as const,
  concurrency: 1,
  maxInstances: 5,
};

type Person = { id: string; role: string };

function activePerson(id: string, data: Row | undefined): Person | null {
  return data && data.is_active === true && data.approval_status === "approved"
    ? { id, role: String(data.role ?? "") }
    : null;
}

async function readRow(collection: string, id: unknown): Promise<Row | null> {
  if (typeof id !== "string" || !id || id.includes("/")) return null;
  const snap = await adminDb.collection(collection).doc(id).get();
  return snap.exists ? (snap.data() as Row) : null;
}

async function findPeople(audience: Audience): Promise<Person[]> {
  const profiles = adminDb.collection("profiles");
  if (audience.to === "office") {
    const snap = await profiles.where("role", "in", ["super_admin", "employee"]).get();
    return snap.docs
      .map((d) => activePerson(d.id, d.data()))
      .filter((p): p is Person => p !== null && p.id !== audience.except);
  }
  if (audience.to === "person") {
    const person = activePerson(
      audience.id,
      (await readRow("profiles", audience.id)) ?? undefined,
    );
    return person && audience.roles.includes(person.role) ? [person] : [];
  }
  if (audience.to === "learners") {
    const rows = await Promise.all(
      [...new Set(audience.ids)].map(async (id) =>
        activePerson(id, (await readRow("profiles", id)) ?? undefined),
      ),
    );
    return rows.filter((p): p is Person => p !== null);
  }
  const learner = await readRow("profiles", audience.learnerId);
  if (!learner) return [];
  if (learner.role !== "org_admin" && learner.role !== "org_employee") {
    const person = activePerson(audience.learnerId, learner);
    return person ? [person] : [];
  }
  if (typeof learner.org_id !== "string" || !learner.org_id) return [];
  const admins = await profiles.where("org_id", "==", learner.org_id).get();
  return admins.docs
    .map((d) => activePerson(d.id, d.data()))
    .filter((p): p is Person => p !== null && p.role === "org_admin");
}

/** Saves each notification once: a repeated event finds it already there. */
async function deliver(plans: NotificationPlan[]): Promise<void> {
  for (const plan of plans) {
    const people = await findPeople(plan.audience);
    await Promise.all(
      people.map(async (person) => {
        const id = `${plan.key}_${person.id}`.replace(/[^\w-]/g, "-");
        const now = nowIso();
        try {
          await adminDb.collection("app_notifications").doc(id).create({
            id,
            user_id: person.id,
            title: plan.title,
            body: plan.body,
            kind: plan.kind,
            link: plan.link(person.role),
            metadata: plan.metadata,
            read_at: null,
            created_at: now,
            updated_at: now,
          });
        } catch (err) {
          // 6 = ALREADY_EXISTS
          if ((err as { code?: unknown }).code !== 6) {
            logger.error("Could not save a notification", { kind: plan.kind, err });
          }
        }
      }),
    );
  }
}

export const notifyNewEnquiry = onDocumentCreated(
  { ...opts, document: "enquiries/{id}" },
  async (event) => {
    const enquiry = event.data?.data();
    if (enquiry) await deliver(plansForNewEnquiry(event.params.id, enquiry));
  },
);

export const notifyTrainingRequest = onDocumentWritten(
  { ...opts, document: "training_requests/{id}" },
  async (event) => {
    const after = event.data?.after.data();
    if (!after) return;
    await deliver(
      plansForTrainingRequest(
        event.params.id,
        event.data?.before.data() ?? null,
        after,
        event.id,
      ),
    );
  },
);

export const notifyPayment = onDocumentWritten(
  { ...opts, document: "training_participant_payments/{id}" },
  async (event) => {
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data();
    if (!after || before?.payment_status === after.payment_status) return;
    const request = await readRow("training_requests", after.training_request_id);
    await deliver(plansForPayment(before, after, request));
  },
);

export const notifyEvaluation = onDocumentWritten(
  { ...opts, document: "trainee_evaluations/{id}" },
  async (event) => {
    const before = event.data?.before.data() ?? null;
    const after = event.data?.after.data();
    if (!after || before?.status === after.status) return;
    const [request, learner] = await Promise.all([
      readRow("training_requests", after.training_request_id),
      readRow("profiles", after.user_id),
    ]);
    const learnerName = typeof learner?.full_name === "string" ? learner.full_name.trim() : "";
    await deliver(
      plansForEvaluation(event.params.id, before, after, request, learnerName, event.id),
    );
  },
);
