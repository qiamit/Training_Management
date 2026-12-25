/**
 * Who pays for a participant's training charge. Pure functions (type-only
 * imports) so the grouping rule can be tested without Firebase.
 *
 * - An organization pays, as ONE payer, for all of its own employees on a
 *   training.
 * - An individual learner pays only for themselves. Individual learners all
 *   sit in one shared system organization (type "independent"); that must
 *   never make them a group.
 */
import type {
  OrgType,
  PaymentMethod,
  Profile,
  TrainingParticipantPayment,
} from "../../lib/firebase/types";

type PayerProfile = Pick<Profile, "id" | "org_id" | "role">;

export function isIndividualPayer(
  person: Pick<Profile, "org_id" | "role">,
  orgType: OrgType | null | undefined,
): boolean {
  if (person.role === "individual") return true;
  if (!person.org_id) return true;
  // Unknown organization type is only trusted for organization roles.
  if (orgType === "independent" || orgType === "platform") return true;
  return person.role !== "org_admin" && person.role !== "org_employee";
}

/** User ids billed together with `userId` on one training. */
export function payerGroupUserIds(
  userId: string,
  participants: PayerProfile[],
  orgTypeById: ReadonlyMap<string, OrgType> | Record<string, OrgType | undefined>,
): string[] {
  const typeOf = (orgId: string | null) =>
    !orgId
      ? null
      : orgTypeById instanceof Map
        ? (orgTypeById.get(orgId) ?? null)
        : ((orgTypeById as Record<string, OrgType | undefined>)[orgId] ?? null);
  const source = participants.find((p) => p.id === userId);
  if (!source || isIndividualPayer(source, typeOf(source.org_id))) return [userId];
  return participants
    .filter(
      (p) => p.org_id === source.org_id && !isIndividualPayer(p, typeOf(p.org_id)),
    )
    .map((p) => p.id);
}

export const PAYMENT_METHODS: ReadonlyArray<{ value: PaymentMethod; label: string }> = [
  { value: "upi", label: "UPI" },
  { value: "neft", label: "NEFT" },
  { value: "imps", label: "IMPS" },
  { value: "rtgs", label: "RTGS" },
  { value: "cheque", label: "Cheque" },
  { value: "cash", label: "Cash" },
  { value: "other", label: "Other" },
];

export function paymentMethodLabel(method: string | null | undefined): string {
  return PAYMENT_METHODS.find((m) => m.value === method)?.label ?? "—";
}

export const PAYMENT_REFERENCE_MAX = 64;
export const PROOF_MAX_BYTES = 5 * 1024 * 1024;

/** The rows a payer sent one proof for share this key. */
export function proofSubmissionKey(
  row: Pick<
    TrainingParticipantPayment,
    "training_request_id" | "proof_submitted_by" | "user_id" | "payment_reference"
  >,
): string {
  return [
    row.training_request_id,
    row.proof_submitted_by || row.user_id,
    row.payment_reference ?? "",
  ].join("|");
}

/** Sends "updated" after staff verify or reject a payment, so counts follow. */
export const paymentEvents = new EventTarget();

export type PayerState =
  | "none"
  | "awaiting"
  | "rejected"
  | "submitted"
  | "paid"
  | "waived";

type StateRow = Pick<
  TrainingParticipantPayment,
  "payment_status" | "rejection_reason" | "amount_cents"
>;

/** A row the payer may still submit proof for. */
export function isSubmittable(row: StateRow): boolean {
  return (
    (row.payment_status === "pending" || row.payment_status === "link_sent") &&
    row.amount_cents > 0
  );
}

/** One state for a payer's rows on a training, as shown to the payer. */
export function payerState(rows: StateRow[]): PayerState {
  const chargeable = rows.filter((r) => r.payment_status !== "waived");
  if (rows.length === 0) return "none";
  if (chargeable.length === 0) return "waived";
  const open = chargeable.filter(isSubmittable);
  if (open.length > 0) {
    return open.some((r) => Boolean(r.rejection_reason?.trim())) ? "rejected" : "awaiting";
  }
  if (chargeable.some((r) => r.payment_status === "submitted")) return "submitted";
  if (chargeable.every((r) => r.payment_status === "paid")) return "paid";
  return "awaiting";
}

export function payerStateLabel(state: PayerState): string {
  switch (state) {
    case "awaiting":
      return "Awaiting payment";
    case "rejected":
      return "Proof rejected";
    case "submitted":
      return "Proof submitted — under verification";
    case "paid":
      return "Paid";
    case "waived":
      return "Waived";
    default:
      return "No charge";
  }
}

export function payerStateClass(state: PayerState): string {
  switch (state) {
    case "paid":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "submitted":
      return "border-sky-200 bg-sky-50 text-sky-800";
    case "rejected":
      return "border-rose-200 bg-rose-50 text-rose-700";
    case "awaiting":
      return "border-amber-200 bg-amber-50 text-amber-800";
    default:
      return "border-slate-200 bg-slate-100 text-slate-600";
  }
}

/** Validation shared by the proof form and its submit action. */
export function validateProofInput(input: {
  reference: string;
  method: string;
  paidOn: string;
  file?: { size: number; type: string } | null;
  today?: string;
}): string | null {
  const reference = input.reference.trim();
  if (!reference) return "Enter the UTR / transaction reference.";
  if (reference.length > PAYMENT_REFERENCE_MAX) {
    return `Reference must be ${PAYMENT_REFERENCE_MAX} characters or fewer.`;
  }
  if (!PAYMENT_METHODS.some((m) => m.value === input.method)) {
    return "Choose how the payment was made.";
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.paidOn) || Number.isNaN(Date.parse(input.paidOn))) {
    return "Enter the date of payment.";
  }
  if (input.today && input.paidOn > input.today) {
    return "Date of payment cannot be in the future.";
  }
  if (input.file) {
    if (input.file.size > PROOF_MAX_BYTES) return "Proof file must be 5 MB or smaller.";
    if (!(input.file.type.startsWith("image/") || input.file.type === "application/pdf")) {
      return "Proof must be an image or a PDF.";
    }
  }
  return null;
}
