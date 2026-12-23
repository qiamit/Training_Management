import { useState } from "react";
import type { PaymentMethod, TrainingParticipantPayment } from "@/lib/firebase/types";
import { formatInr } from "@/lib/invoices/money";
import { openPaymentProof, submitPaymentProof } from "./payment-actions";
import {
  isSubmittable,
  PAYMENT_METHODS,
  PAYMENT_REFERENCE_MAX,
  paymentMethodLabel,
  payerState,
  payerStateClass,
  payerStateLabel,
  validateProofInput,
} from "./payer-group";
import { formatDate } from "@/lib/format-date";

function todayInIndia() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function formatDay(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : formatDate(d);
}

/**
 * Payer-side payment status and "Submit payment proof" form for one payer's
 * rows on one training. The payer can only move rows to "submitted"; marking
 * paid is done by Quality International staff after checking the proof.
 */
export function PaymentProofPanel({
  payments,
  payableCents,
  canSubmit,
  uploaderId,
  onSubmitted,
}: {
  payments: TrainingParticipantPayment[];
  /** Total the payer must transfer (charges + GST). */
  payableCents: number;
  canSubmit: boolean;
  uploaderId: string | null;
  onSubmitted: (message: string) => void | Promise<void>;
}) {
  const state = payerState(payments);
  const open = payments.filter(isSubmittable);
  const proofRow =
    payments.find((p) => p.payment_reference?.trim()) ?? payments[0] ?? null;
  const rejection = open.find((p) => p.rejection_reason?.trim())?.rejection_reason;

  const [reference, setReference] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [paidOn, setPaidOn] = useState(todayInIndia());
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!uploaderId) return;
    const problem = validateProofInput({
      reference,
      method,
      paidOn,
      file,
      today: todayInIndia(),
    });
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { submitted } = await submitPaymentProof({
        payments,
        uploaderId,
        reference,
        method,
        paidOn,
        file,
      });
      setReference("");
      setFile(null);
      await onSubmitted(
        submitted > 1
          ? `Payment proof submitted for ${submitted} participants. Quality International will verify it.`
          : "Payment proof submitted. Quality International will verify it.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not submit the payment proof.");
    } finally {
      setBusy(false);
    }
  }

  async function viewProof(path: string) {
    setError(null);
    try {
      await openPaymentProof(path);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open the proof file.");
    }
  }

  return (
    <div className="space-y-3">
      <div className={`rounded-xl border px-4 py-3 text-sm ${payerStateClass(state)}`}>
        <p className="font-semibold">{payerStateLabel(state)}</p>
        {state === "awaiting" ? (
          <p className="mt-0.5 text-xs">
            Pay {formatInr(payableCents)} using the details shown, then submit
            the transaction reference below.
          </p>
        ) : null}
        {state === "rejected" ? (
          <p className="mt-0.5 text-xs">
            Reason: {rejection}. Please check the payment and submit the proof
            again.
          </p>
        ) : null}
        {state === "submitted" ? (
          <p className="mt-0.5 text-xs">
            Quality International is checking the payment. You do not need to do
            anything.
          </p>
        ) : null}
        {state === "paid" ? (
          <p className="mt-0.5 text-xs">Payment received and verified. Thank you.</p>
        ) : null}
      </div>

      {(state === "submitted" || state === "paid") && proofRow?.payment_reference ? (
        <dl className="grid gap-2 rounded-xl border border-line p-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-ink-2">Reference (UTR)</dt>
            <dd className="break-all font-mono text-xs">{proofRow.payment_reference}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-2">Method</dt>
            <dd>{paymentMethodLabel(proofRow.payment_method)}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-2">Paid on</dt>
            <dd>{formatDay(proofRow.paid_on)}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-2">Proof file</dt>
            <dd>
              {proofRow.proof_storage_path &&
              proofRow.proof_submitted_by === uploaderId ? (
                <button
                  type="button"
                  onClick={() => void viewProof(proofRow.proof_storage_path!)}
                  className="text-xs font-semibold text-indigo-700 underline"
                >
                  View File
                </button>
              ) : proofRow.proof_storage_path ? (
                "Uploaded"
              ) : (
                "Not attached"
              )}
            </dd>
          </div>
        </dl>
      ) : null}

      {canSubmit && uploaderId && (state === "awaiting" || state === "rejected") ? (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
          <h3 className="text-sm font-semibold text-ink">
            {state === "rejected" ? "Resubmit Payment Proof" : "Submit Payment Proof"}
          </h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="block text-sm sm:col-span-3">
              <span className="mb-1 block text-xs font-medium text-ink-2">
                UTR / transaction reference *
              </span>
              <input
                type="text"
                value={reference}
                maxLength={PAYMENT_REFERENCE_MAX}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. 412345678901"
                className="w-full rounded-lg border border-line bg-white px-3 py-2"
                disabled={busy}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-ink-2">
                Payment method *
              </span>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-lg border border-line bg-white px-3 py-2"
                disabled={busy}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-ink-2">
                Date of payment *
              </span>
              <input
                type="date"
                value={paidOn}
                max={todayInIndia()}
                onChange={(e) => setPaidOn(e.target.value)}
                className="w-full rounded-lg border border-line bg-white px-3 py-2"
                disabled={busy}
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-ink-2">
                Screenshot / PDF (optional, max 5 MB)
              </span>
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs text-ink-2 file:mr-2 file:rounded-lg file:border-0 file:bg-fill file:text-accent-ink file:px-2.5 file:py-1.5 file:text-xs file:font-semibold"
                disabled={busy}
              />
            </label>
          </div>
          {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-2">
              Amount paid should be {formatInr(payableCents)}
              {open.length > 1 ? ` for ${open.length} participants` : ""}.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void submit()}
              className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
            >
              {busy ? "Submitting…" : "Submit Payment Proof"}
            </button>
          </div>
        </div>
      ) : error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : null}
    </div>
  );
}
