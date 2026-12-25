import { firebaseClient } from "@/lib/firebase/client";
import type {
  Organization,
  OrgType,
  PaymentMethod,
  Profile,
  TrainingParticipantPayment,
  TrainingRequest,
} from "@/lib/firebase/types";
import { loadBillingSettings } from "@/lib/invoices/billing-settings";
import { formatInr } from "@/lib/invoices/money";
import { plainTrainingTitle } from "@/lib/trainings/title";
import {
  individualBuyer,
  organizationBuyer,
  type BuyerInput,
} from "@/lib/invoices/snapshot";
import {
  ensureTrainingPaymentInvoice,
  type EnsureTrainingInvoiceResult,
} from "@/lib/invoices/training-payment-invoice";
import {
  isIndividualPayer,
  isSubmittable,
  payerGroupUserIds,
  paymentEvents,
  validateProofInput,
} from "./payer-group";

const PROOF_BUCKET = "payment-proofs";

function todayInIndia(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

/* ------------------------------------------------------------------ payer */

/**
 * Payer submits proof of payment. Writes only the proof fields and moves the
 * rows to "submitted"; firestore.rules reject anything else (amount, paid,
 * verified_*). The optional file goes to payment-proofs/<uploader uid>/.
 */
export async function submitPaymentProof(input: {
  payments: TrainingParticipantPayment[];
  uploaderId: string;
  reference: string;
  method: PaymentMethod;
  paidOn: string;
  file: File | null;
}): Promise<{ submitted: number }> {
  const problem = validateProofInput({ ...input, today: todayInIndia() });
  if (problem) throw new Error(problem);
  const targets = input.payments.filter(isSubmittable);
  if (targets.length === 0) throw new Error("There is no payment awaiting proof.");

  let proofPath: string | null = null;
  if (input.file) {
    const ext = (input.file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const name = `${targets[0].training_request_id}-${Date.now()}${ext ? `.${ext}` : ""}`;
    const { error } = await firebaseClient.storage
      .from(PROOF_BUCKET)
      .upload(`${input.uploaderId}/${name}`, input.file, { contentType: input.file.type });
    if (error) throw new Error(`Could not upload the proof file: ${error.message}`);
    proofPath = `${PROOF_BUCKET}/${input.uploaderId}/${name}`;
  }

  const now = new Date().toISOString();
  const results = await Promise.all(
    targets.map((p) =>
      firebaseClient
        .from("training_participant_payments")
        .update({
          payment_status: "submitted",
          payment_reference: input.reference.trim(),
          payment_method: input.method,
          paid_on: input.paidOn,
          proof_storage_path: proofPath,
          proof_submitted_at: now,
          proof_submitted_by: input.uploaderId,
        })
        .eq("id", p.id),
    ),
  );
  const failed = results.find((r) => r.error)?.error;
  if (failed) throw new Error(failed.message);
  return { submitted: targets.length };
}

/** Download URL of an uploaded proof (uploader or QI staff only, by storage rules). */
export async function getPaymentProofUrl(storagePath: string): Promise<string> {
  const prefix = `${PROOF_BUCKET}/`;
  const path = storagePath.startsWith(prefix) ? storagePath.slice(prefix.length) : storagePath;
  const { data, error } = await firebaseClient.storage.from(PROOF_BUCKET).getDownloadUrl(path);
  if (error || !data) throw new Error(error?.message ?? "Could not open the proof file.");
  return data.publicUrl;
}

export async function openPaymentProof(storagePath: string): Promise<void> {
  const url = await getPaymentProofUrl(storagePath);
  window.open(url, "_blank", "noopener,noreferrer");
}

/* ------------------------------------------------------------------ staff */

export type PayerGroup = {
  request: TrainingRequest;
  programmeTitle: string;
  kind: "organization" | "individual";
  /** Set for an organization payer. */
  orgId: string | null;
  /** Set for an individual payer. */
  userId: string | null;
  payerName: string;
  buyer: BuyerInput;
  members: Profile[];
  /** The payer's payment rows on this training. */
  payments: TrainingParticipantPayment[];
};

/** Everything staff need to verify or reject one payer's payment for a training. */
export async function loadPayerGroup(
  trainingRequestId: string,
  userId: string,
): Promise<PayerGroup> {
  const { data: requestRow, error: reqErr } = await firebaseClient
    .from("training_requests")
    .select("*")
    .eq("id", trainingRequestId)
    .maybeSingle();
  if (reqErr) throw new Error(reqErr.message);
  if (!requestRow) throw new Error("Training request not found.");
  const request = requestRow as TrainingRequest;

  const participantIds = [...new Set([...(request.employee_ids ?? []), userId])];
  const [{ data: people, error: peopleErr }, { data: payRows, error: payErr }, programme] =
    await Promise.all([
      firebaseClient.from("profiles").select("*").in("id", participantIds),
      firebaseClient
        .from("training_participant_payments")
        .select("*")
        .eq("training_request_id", trainingRequestId),
      request.programme_id
        ? firebaseClient
            .from("training_programmes")
            .select("id, title")
            .eq("id", request.programme_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
  if (peopleErr) throw new Error(peopleErr.message);
  if (payErr) throw new Error(payErr.message);

  const participants = (people ?? []) as Profile[];
  const payer = participants.find((p) => p.id === userId);
  if (!payer) throw new Error("The participant's profile was not found.");

  let org: Organization | null = null;
  if (payer.org_id) {
    const { data: orgRow, error: orgErr } = await firebaseClient
      .from("organizations")
      .select("*")
      .eq("id", payer.org_id)
      .maybeSingle();
    if (orgErr) throw new Error(orgErr.message);
    org = (orgRow as Organization | null) ?? null;
  }
  const orgTypes = new Map<string, OrgType>();
  if (org) orgTypes.set(org.id, org.type);

  const individual = isIndividualPayer(payer, org?.type ?? null);
  const groupIds = new Set(payerGroupUserIds(userId, participants, orgTypes));
  const members = participants.filter((p) => groupIds.has(p.id));
  const payments = ((payRows ?? []) as TrainingParticipantPayment[]).filter((p) =>
    groupIds.has(p.user_id),
  );
  const programmeTitle =
    (programme.data as { title?: string } | null)?.title?.trim() ||
    plainTrainingTitle(request.title) ||
    "Training";

  return {
    request,
    programmeTitle,
    kind: individual ? "individual" : "organization",
    orgId: individual ? null : payer.org_id,
    userId: individual ? userId : null,
    payerName: individual
      ? payer.full_name?.trim() || payer.email || "Learner"
      : org?.name || "Organization",
    buyer: individual || !org ? individualBuyer(payer) : organizationBuyer(org),
    members,
    payments,
  };
}

export type VerifyResult = {
  payments: TrainingParticipantPayment[];
  invoice: EnsureTrainingInvoiceResult | null;
};

/**
 * Staff confirm the money arrived: the payer's rows become "paid" and the
 * invoice is issued. Affects only this payer's rows.
 *
 * Billing settings are checked and the invoice is issued BEFORE the payment
 * rows are written, so a payment is never marked paid without its invoice.
 */
export async function verifyPayerGroup(
  group: PayerGroup,
  actorId: string | null,
): Promise<VerifyResult> {
  const rows = group.payments.filter((p) => p.payment_status !== "waived");
  if (rows.length === 0) throw new Error("There is no payment to mark as paid.");
  const chargeable = rows.filter((p) => p.amount_cents > 0);

  let config;
  if (chargeable.length > 0) {
    const billing = await loadBillingSettings();
    if (billing.problems.length > 0) {
      throw new Error(
        `Cannot mark as paid until invoice settings are complete (Company Setting → Invoice & GST): ${billing.problems.join(" ")}`,
      );
    }
    config = billing.config;
  }

  // Invoice first, then the payment rows. If the invoice cannot be issued
  // nothing is marked paid, so the proof stays in the verification queue and
  // "Verify & Mark Paid" can simply be pressed again. The invoice id is
  // deterministic, so a retry after a later failure finds the same invoice.
  let invoice: EnsureTrainingInvoiceResult | null = null;
  if (chargeable.length > 0) {
    const proof = rows.find((p) => p.payment_reference?.trim());
    try {
      invoice = await ensureTrainingPaymentInvoice({
        trainingRequestId: group.request.id,
        trainingCode: group.request.training_code,
        programmeTitle: group.programmeTitle,
        trainingDate: group.request.training_date,
        orgId: group.orgId,
        userId: group.userId,
        buyer: group.buyer,
        payments: chargeable,
        paymentReference: proof?.payment_reference ?? null,
        paymentMethod: proof?.payment_method ?? null,
        paidOn: proof?.paid_on ?? null,
        config,
      });
    } catch (e) {
      throw new Error(
        `The invoice could not be issued, so the payment was not marked paid: ${
          e instanceof Error ? e.message : "unknown error"
        }`,
      );
    }
  }

  const now = new Date().toISOString();
  const updated: TrainingParticipantPayment[] = [];
  for (const row of rows) {
    const { data, error } = await firebaseClient
      .from("training_participant_payments")
      .update({
        payment_status: "paid",
        verified_at: now,
        verified_by: actorId,
        rejection_reason: null,
      })
      .eq("id", row.id)
      .select("*")
      .single();
    if (error) {
      throw new Error(
        `${invoice ? `Invoice ${invoice.invoice.invoice_number} is issued, but ` : ""}the payment could not be marked paid: ${error.message} Press "Verify & Mark Paid" again.`,
      );
    }
    updated.push(data as TrainingParticipantPayment);
  }

  paymentEvents.dispatchEvent(new Event("updated"));
  return { payments: updated, invoice };
}

/**
 * Staff reject a submitted proof: the rows go back to "link_sent" with the
 * reason, and the payer is notified so they can resubmit.
 */
export async function rejectPayerGroup(
  group: PayerGroup,
  reason: string,
): Promise<{ payments: TrainingParticipantPayment[]; notified: number }> {
  const text = reason.trim();
  if (!text) throw new Error("Give the payer a reason for the rejection.");
  const rows = group.payments.filter((p) => p.payment_status === "submitted");
  if (rows.length === 0) throw new Error("There is no submitted proof to reject.");

  const updated: TrainingParticipantPayment[] = [];
  for (const row of rows) {
    const { data, error } = await firebaseClient
      .from("training_participant_payments")
      .update({
        payment_status: "link_sent",
        rejection_reason: text.slice(0, 500),
        verified_at: null,
        verified_by: null,
      })
      .eq("id", row.id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    updated.push(data as TrainingParticipantPayment);
  }
  paymentEvents.dispatchEvent(new Event("updated"));

  const recipientIds = new Set<string>();
  for (const row of rows) {
    if (row.proof_submitted_by) recipientIds.add(row.proof_submitted_by);
  }
  if (group.kind === "individual" && group.userId) {
    recipientIds.add(group.userId);
  } else if (group.orgId) {
    const { data: admins } = await firebaseClient
      .from("profiles")
      .select("id, role, is_active, approval_status")
      .eq("org_id", group.orgId)
      .eq("role", "org_admin")
      .eq("is_active", true)
      .eq("approval_status", "approved");
    for (const admin of (admins ?? []) as Array<Pick<Profile, "id">>) {
      recipientIds.add(admin.id);
    }
  }

  const payPath =
    group.kind === "individual"
      ? "/dashboard/individual/training-payment"
      : "/dashboard/organization/training-payment";
  const total = rows.reduce((sum, p) => sum + p.amount_cents, 0);
  const notifyRows = [...recipientIds].map((id) => ({
    user_id: id,
    kind: "payment_rejected",
    title: `Payment proof rejected: ${group.programmeTitle}`,
    body: [
      `The payment proof submitted for "${group.programmeTitle}"${
        group.request.training_code ? ` (${group.request.training_code})` : ""
      } could not be verified.`,
      "",
      `Reason: ${text}`,
      `Training charges: ${formatInr(total)} (before tax)`,
      "",
      "Please open Training Payment and submit the proof again.",
    ].join("\n"),
    link: `${payPath}?training=${group.request.id}&pay=1`,
    metadata: {
      training_request_id: group.request.id,
      payment_ids: rows.map((p) => p.id),
      org_id: group.orgId,
      is_individual: group.kind === "individual",
    },
  }));
  if (notifyRows.length > 0) {
    const { error } = await firebaseClient.from("app_notifications").insert(notifyRows);
    if (error) {
      throw new Error(
        `Proof rejected, but the payer could not be notified: ${error.message}`,
      );
    }
  }
  return { payments: updated, notified: notifyRows.length };
}
