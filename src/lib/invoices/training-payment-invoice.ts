import { doc, runTransaction } from "firebase/firestore";
import { firebaseClient, firestore } from "@/lib/firebase/client";
import type {
  Invoice,
  InvoiceStatus,
  PaymentMethod,
  Profile,
  TrainingParticipantPayment,
} from "@/lib/firebase/types";
import { loadBillingSettings } from "./billing-settings";
import { groupChargesIntoLines, type LineInput } from "./money";
import {
  financialYearOf,
  formatInvoiceNumber,
  invoiceCounterId,
  payerKeyFor,
  trainingInvoiceDocId,
} from "./numbering";
import {
  buildInvoiceSnapshot,
  trainingLineDescription,
  type BillingConfig,
  type BuyerInput,
  type InvoiceSnapshot,
} from "./snapshot";

/** Highest number of void-and-reissue rounds for one training and payer. */
const MAX_REVISIONS = 25;
/** Tries when several staff issue invoices at the same moment. */
const MAX_NUMBER_ATTEMPTS = 5;

function newId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

type IssueInput = {
  snapshot: InvoiceSnapshot;
  prefix: string;
  status: InvoiceStatus;
  orgId: string | null;
  userId: string | null;
  notes: string | null;
  /** Set for a training invoice: makes the document id deterministic. */
  training?: { requestId: string; payerKey: string; paymentIds: string[] };
};

/**
 * Writes one invoice with the next number of the current financial year.
 *
 * The counter (`counters/invoice_<fy>`) and the invoice are read and written
 * in a single Firestore transaction, so two staff issuing at the same moment
 * cannot receive the same number and a number is only consumed when its
 * invoice is actually stored.
 *
 * A training invoice uses the id `<requestId>_<payerKey>`: a retry or double
 * click finds the existing document and returns it instead of creating a
 * second invoice. Only when that invoice was voided is a new revision
 * (`..._r2`) issued, with a new number — a voided number is never reused.
 */
async function issueInvoice(
  input: IssueInput,
): Promise<{ invoice: Invoice; created: boolean }> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await issueInvoiceOnce(input);
    } catch (error) {
      // When someone else takes the next number first, the rules refuse this
      // one as already used. Nothing was stored, so read the counter again.
      const code = (error as { code?: string } | null)?.code ?? "";
      const lostTheNumber = ["permission-denied", "aborted", "failed-precondition"].includes(code);
      if (!lostTheNumber || attempt >= MAX_NUMBER_ATTEMPTS) throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, attempt * 150 + Math.random() * 300),
      );
    }
  }
}

async function issueInvoiceOnce(
  input: IssueInput,
): Promise<{ invoice: Invoice; created: boolean }> {
  return runTransaction(firestore, async (tx) => {
    const now = new Date();
    const nowIso = now.toISOString();
    const fy = financialYearOf(now);

    let targetId: string | null = null;
    if (input.training) {
      for (let revision = 1; revision <= MAX_REVISIONS; revision += 1) {
        const id = trainingInvoiceDocId(
          input.training.requestId,
          input.training.payerKey,
          revision,
        );
        const snap = await tx.get(doc(firestore, "invoices", id));
        if (!snap.exists()) {
          targetId = id;
          break;
        }
        const existing = { ...snap.data(), id: snap.id } as Invoice;
        if (existing.status !== "void") {
          return { invoice: existing, created: false };
        }
      }
      if (!targetId) {
        throw new Error("This training has been re-invoiced too many times.");
      }
    } else {
      targetId = newId();
    }

    const counterRef = doc(firestore, "counters", invoiceCounterId(fy));
    const counterSnap = await tx.get(counterRef);
    const last = counterSnap.exists() ? Number(counterSnap.data().last_number) : 0;
    if (!Number.isInteger(last) || last < 0) {
      throw new Error("Invoice counter is corrupted; contact the administrator.");
    }
    const sequence = last + 1;

    const invoice: Invoice = {
      ...input.snapshot,
      id: targetId,
      org_id: input.orgId,
      user_id: input.userId,
      invoice_number: formatInvoiceNumber(input.prefix, fy, sequence),
      financial_year: fy.key,
      sequence_number: sequence,
      status: input.status,
      issued_at: nowIso,
      due_at: null,
      notes: input.notes,
      training_request_id: input.training?.requestId ?? null,
      payer_key: input.training?.payerKey ?? null,
      payment_ids: input.training?.paymentIds ?? null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    tx.set(counterRef, {
      id: counterRef.id,
      financial_year: fy.key,
      last_number: sequence,
      updated_at: nowIso,
    });
    tx.set(doc(firestore, "invoices", targetId), invoice);
    return { invoice, created: true };
  });
}

function requireBillingReady(problems: string[]) {
  if (problems.length > 0) {
    throw new Error(
      `Invoice settings are incomplete (Company Setting → Invoice & GST): ${problems.join(" ")}`,
    );
  }
}

export type EnsureTrainingInvoiceInput = {
  trainingRequestId: string;
  trainingCode?: string | null;
  programmeTitle?: string | null;
  trainingDate?: string | null;
  /** Exactly one of orgId / userId: who pays. */
  orgId?: string | null;
  userId?: string | null;
  buyer: BuyerInput;
  /** The payer's payment rows for this training (tax-exclusive charges). */
  payments: Array<Pick<TrainingParticipantPayment, "id" | "amount_cents">>;
  paymentReference?: string | null;
  paymentMethod?: PaymentMethod | null;
  paidOn?: string | null;
  /** Pass when already loaded to avoid a second read. */
  config?: BillingConfig;
};

export type EnsureTrainingInvoiceResult = {
  invoice: Invoice;
  created: boolean;
  /** Set when an existing invoice was returned although the charges differ. */
  warning: string | null;
};

/**
 * Issue (or return the existing) invoice for one payer of one training.
 * Returns null when nothing is chargeable.
 */
export async function ensureTrainingPaymentInvoice(
  input: EnsureTrainingInvoiceInput,
): Promise<EnsureTrainingInvoiceResult | null> {
  const orgId = input.orgId || null;
  const userId = orgId ? null : input.userId || null;
  const payerKey = payerKeyFor({ orgId, userId });
  if (!payerKey) throw new Error("Invoice needs an organization or a learner to bill.");

  const description = trainingLineDescription(input);
  const lines = groupChargesIntoLines(
    description,
    input.payments.map((p) => p.amount_cents),
  );
  if (lines.length === 0) return null;
  const taxableCents = lines.reduce((sum, l) => sum + l.quantity * l.rateCents, 0);

  const mismatchWarning = (existing: Invoice) => {
    const existingTaxable = existing.taxable_cents ?? existing.amount_cents;
    return existingTaxable === taxableCents
      ? null
      : `Invoice ${existing.invoice_number} was already issued for a different amount. ` +
          "Void it in Finance (sending the payment back for re-verification) to issue a corrected invoice.";
  };

  // Invoices created before deterministic ids (or by the API) have random ids.
  const { data: forRequest, error: listErr } = await firebaseClient
    .from("invoices")
    .select("*")
    .eq("training_request_id", input.trainingRequestId);
  if (listErr) throw new Error(listErr.message);
  const samePayer = ((forRequest ?? []) as Invoice[]).filter(
    (inv) =>
      inv.status !== "void" &&
      (orgId ? inv.org_id === orgId : !inv.org_id && inv.user_id === userId),
  );
  const existing = samePayer[0];
  if (existing) {
    // The live invoice must cover every charge being marked paid now. A charge
    // added after it was issued (e.g. one more employee) would otherwise be
    // marked paid with no invoice line, so refuse and let staff reissue.
    const covered = new Set(existing.payment_ids ?? []);
    const uncovered =
      covered.size > 0
        ? input.payments.filter((p) => !covered.has(p.id))
        : [];
    if (uncovered.length > 0 || mismatchWarning(existing)) {
      throw new Error(
        `Invoice ${existing.invoice_number} was already issued for this payer and does not cover all of these charges. ` +
          "Void it in Finance Management (choose to send the payments back for verification), then verify again to issue one invoice for all of them.",
      );
    }
    let invoice = existing;
    if (existing.status !== "paid") {
      const { data, error } = await firebaseClient
        .from("invoices")
        .update({
          status: "paid",
          payment_reference: input.paymentReference?.trim() || existing.payment_reference || null,
          payment_method: input.paymentMethod ?? existing.payment_method ?? null,
          paid_on: input.paidOn ?? existing.paid_on ?? null,
        })
        .eq("id", existing.id)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      invoice = data as Invoice;
    }
    return { invoice, created: false, warning: mismatchWarning(invoice) };
  }

  let config = input.config;
  if (!config) {
    const billing = await loadBillingSettings();
    requireBillingReady(billing.problems);
    config = billing.config;
  }

  const snapshot = buildInvoiceSnapshot({
    config,
    buyer: input.buyer,
    lines,
    paymentReference: input.paymentReference,
    paymentMethod: input.paymentMethod,
    paidOn: input.paidOn,
  });
  const { invoice, created } = await issueInvoice({
    snapshot,
    prefix: config.prefix,
    status: "paid",
    orgId,
    userId,
    notes: `Training fee: ${description}`,
    training: {
      requestId: input.trainingRequestId,
      payerKey,
      paymentIds: input.payments.map((p) => p.id),
    },
  });
  return { invoice, created, warning: created ? null : mismatchWarning(invoice) };
}

/** Manually raised invoice (Finance page). Always gets the next number. */
export async function createManualInvoice(input: {
  buyer: BuyerInput;
  orgId: string | null;
  lines: LineInput[];
  status: Exclude<InvoiceStatus, "void">;
  notes: string | null;
}): Promise<Invoice> {
  const billing = await loadBillingSettings();
  requireBillingReady(billing.problems);
  const snapshot = buildInvoiceSnapshot({
    config: billing.config,
    buyer: input.buyer,
    lines: input.lines,
  });
  const { invoice } = await issueInvoice({
    snapshot,
    prefix: billing.config.prefix,
    status: input.status,
    orgId: input.orgId,
    userId: null,
    notes: input.notes,
  });
  return invoice;
}

/** Payment rows an invoice was raised for that are currently marked paid. */
export async function findPaidPaymentsForInvoice(
  invoice: Invoice,
): Promise<TrainingParticipantPayment[]> {
  if (!invoice.training_request_id) return [];
  const { data, error } = await firebaseClient
    .from("training_participant_payments")
    .select("*")
    .eq("training_request_id", invoice.training_request_id);
  if (error) throw new Error(error.message);
  const rows = ((data ?? []) as TrainingParticipantPayment[]).filter(
    (p) => p.payment_status === "paid",
  );
  if (invoice.payment_ids && invoice.payment_ids.length > 0) {
    const ids = new Set(invoice.payment_ids);
    return rows.filter((p) => ids.has(p.id));
  }
  // Legacy invoice: work out the payer's rows.
  if (!invoice.org_id) {
    return rows.filter((p) => p.user_id === invoice.user_id);
  }
  if (rows.length === 0) return [];
  const { data: people, error: peopleErr } = await firebaseClient
    .from("profiles")
    .select("id, org_id, role")
    .in(
      "id",
      rows.map((p) => p.user_id),
    );
  if (peopleErr) throw new Error(peopleErr.message);
  const inOrg = new Set(
    ((people ?? []) as Array<Pick<Profile, "id" | "org_id" | "role">>)
      .filter((p) => p.org_id === invoice.org_id && p.role !== "individual")
      .map((p) => p.id),
  );
  return rows.filter((p) => inOrg.has(p.user_id));
}

/**
 * Void an invoice. The number stays on the voided document and is never
 * reused. The caller must decide what happens to the payments it covered:
 * `reopenPayments` sends them back to "submitted" so staff verify again (which
 * issues a fresh invoice); otherwise they stay paid without a valid invoice.
 */
export async function voidInvoice(input: {
  invoice: Invoice;
  reason: string;
  actorId: string | null;
  reopenPayments: boolean;
}): Promise<{ reopenedPayments: number }> {
  const reason = input.reason.trim();
  if (!reason) throw new Error("Give a reason for voiding the invoice.");
  if (input.invoice.status === "void") throw new Error("This invoice is already void.");

  const related = input.reopenPayments
    ? await findPaidPaymentsForInvoice(input.invoice)
    : [];

  const now = new Date().toISOString();
  const { error } = await firebaseClient
    .from("invoices")
    .update({
      status: "void",
      voided_at: now,
      voided_by: input.actorId,
      void_reason: reason.slice(0, 500),
    })
    .eq("id", input.invoice.id);
  if (error) throw new Error(error.message);

  const results = await Promise.all(
    related.map((p) =>
      firebaseClient
        .from("training_participant_payments")
        .update({ payment_status: "submitted", verified_at: null, verified_by: null })
        .eq("id", p.id),
    ),
  );
  const failed = results.find((r) => r.error)?.error;
  if (failed) {
    throw new Error(
      `Invoice ${input.invoice.invoice_number} is now void, but its payments could not be moved back to "Proof submitted": ${failed.message}`,
    );
  }
  return { reopenedPayments: related.length };
}
