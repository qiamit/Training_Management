import type { TrainingParticipantPayment } from "@/lib/firebase/types";

/**
 * Whether a trainee's held certificate may be released:
 * "clear": every charge is paid, waived or zero.
 * "due": a charge is still open.
 * "not_charged": no charges were saved, so nobody has decided yet whether the
 * training is free. That must not release a certificate by accident.
 */
export type CertificatePaymentState = "clear" | "due" | "not_charged";

export function certificatePaymentState(
  payments: Array<
    Pick<TrainingParticipantPayment, "amount_cents" | "payment_status">
  >,
): CertificatePaymentState {
  if (payments.length === 0) return "not_charged";
  const due = payments.some(
    (p) =>
      (p.amount_cents ?? 0) > 0 &&
      p.payment_status !== "paid" &&
      p.payment_status !== "waived",
  );
  return due ? "due" : "clear";
}
