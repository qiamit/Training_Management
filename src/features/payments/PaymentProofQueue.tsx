import { useCallback, useEffect, useState } from "react";
import { Panel } from "@/components/dashboard-shell";
import { InfoHint } from "@/components/info-hint";
import { firebaseClient } from "@/lib/firebase/client";
import type {
  Organization,
  Profile,
  TrainingParticipantPayment,
  TrainingRequest,
} from "@/lib/firebase/types";
import { loadBillingSettings } from "@/lib/invoices/billing-settings";
import { formatInr } from "@/lib/invoices/money";
import {
  computeInvoiceTotals,
  individualBuyer,
  organizationBuyer,
  type BillingConfig,
  type BuyerInput,
} from "@/lib/invoices/snapshot";
import { plainTrainingTitle } from "@/lib/trainings/title";
import {
  loadPayerGroup,
  openPaymentProof,
  rejectPayerGroup,
  verifyPayerGroup,
} from "./payment-actions";
import { isIndividualPayer, paymentMethodLabel, proofSubmissionKey } from "./payer-group";
import { formatDate } from "@/lib/format-date";

type Submission = {
  key: string;
  requestId: string;
  trainingLabel: string;
  /** The organization that pays, or the learner. */
  payerName: string;
  submittedBy: string;
  buyer: BuyerInput | null;
  rows: TrainingParticipantPayment[];
  totalCents: number;
};

/**
 * Staff queue of payment proofs awaiting verification. One entry per
 * submission (a payer's rows on one training share reference and submitter).
 */
export function PaymentProofQueue({
  actorId,
  onChanged,
}: {
  actorId: string | null;
  onChanged?: () => void | Promise<void>;
}) {
  const [items, setItems] = useState<Submission[]>([]);
  const [config, setConfig] = useState<BillingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Submission | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error: loadErr } = await firebaseClient
        .from("training_participant_payments")
        .select("*")
        .eq("payment_status", "submitted");
      if (loadErr) throw new Error(loadErr.message);
      const rows = (data ?? []) as TrainingParticipantPayment[];

      const requestIds = [...new Set(rows.map((r) => r.training_request_id))];
      const personIds = [
        ...new Set(rows.flatMap((r) => [r.proof_submitted_by || r.user_id, r.user_id])),
      ];
      const [{ data: requests }, { data: people }, billing] = await Promise.all([
        requestIds.length
          ? firebaseClient.from("training_requests").select("*").in("id", requestIds)
          : Promise.resolve({ data: [] }),
        personIds.length
          ? firebaseClient.from("profiles").select("*").in("id", personIds)
          : Promise.resolve({ data: [] }),
        rows.length ? loadBillingSettings() : null,
      ]);
      setConfig(billing?.config ?? null);
      const requestMap = new Map(
        ((requests ?? []) as TrainingRequest[]).map((r) => [r.id, r]),
      );
      const profiles = (people ?? []) as Profile[];
      const peopleMap = new Map(profiles.map((p) => [p.id, p]));
      const orgIds = [
        ...new Set(profiles.map((p) => p.org_id).filter((id): id is string => Boolean(id))),
      ];
      const { data: orgRows } = orgIds.length
        ? await firebaseClient.from("organizations").select("*").in("id", orgIds)
        : { data: [] };
      const orgMap = new Map(
        ((orgRows ?? []) as Organization[]).map((o) => [o.id, o]),
      );

      const grouped = new Map<string, Submission>();
      for (const row of rows) {
        const submitter = row.proof_submitted_by || row.user_id;
        const key = proofSubmissionKey(row);
        const request = requestMap.get(row.training_request_id);
        const person = peopleMap.get(submitter);
        const submittedBy = person?.full_name?.trim() || person?.email || "Payer";
        const trainee = peopleMap.get(row.user_id);
        const org = trainee?.org_id ? orgMap.get(trainee.org_id) : undefined;
        const paidByOrg = trainee && org && !isIndividualPayer(trainee, org.type);
        const entry = grouped.get(key) ?? {
          key,
          requestId: row.training_request_id,
          trainingLabel: [
            plainTrainingTitle(request?.title ?? "") || "Training",
            request?.training_code,
          ]
            .filter(Boolean)
            .join(" · "),
          payerName: paidByOrg ? org.name : submittedBy,
          submittedBy,
          buyer: paidByOrg
            ? organizationBuyer(org)
            : trainee
              ? individualBuyer(trainee)
              : null,
          rows: [],
          totalCents: 0,
        };
        entry.rows.push(row);
        entry.totalCents += row.amount_cents;
        grouped.set(key, entry);
      }
      setItems(
        [...grouped.values()].sort((a, b) =>
          String(a.rows[0].proof_submitted_at ?? "").localeCompare(
            String(b.rows[0].proof_submitted_at ?? ""),
          ),
        ),
      );
      // Keep an error from verify/reject visible: they clear it themselves
      // before acting, and this reload runs right after them.
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load payment proofs.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function verify(item: Submission) {
    setBusyKey(item.key);
    setError(null);
    setMessage(null);
    try {
      const group = await loadPayerGroup(item.requestId, item.rows[0].user_id);
      const result = await verifyPayerGroup(group, actorId);
      setMessage(
        `Payment from ${group.payerName} marked paid.${
          result.invoice
            ? ` Invoice ${result.invoice.invoice.invoice_number} ${
                result.invoice.created ? "issued" : "already existed"
              }.${result.invoice.warning ? ` ${result.invoice.warning}` : ""}`
            : ""
        }`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not verify the payment.");
    } finally {
      setBusyKey(null);
      await load();
      await onChanged?.();
    }
  }

  async function confirmReject() {
    if (!rejecting) return;
    if (!reason.trim()) {
      setError("Give the payer a reason for the rejection.");
      return;
    }
    setBusyKey(rejecting.key);
    setError(null);
    setMessage(null);
    try {
      const group = await loadPayerGroup(rejecting.requestId, rejecting.rows[0].user_id);
      const { notified } = await rejectPayerGroup(group, reason);
      setMessage(
        `Proof from ${group.payerName} rejected; ${notified} notification(s) sent.`,
      );
      setRejecting(null);
      setReason("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reject the proof.");
    } finally {
      setBusyKey(null);
      await load();
    }
  }

  async function viewFile(path: string) {
    try {
      await openPaymentProof(path);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open the proof file.");
    }
  }

  /** What must have reached the bank: the charges plus GST. */
  function payableCents(item: Submission): number | null {
    if (!config || !item.buyer) return null;
    return computeInvoiceTotals(config, item.buyer, item.totalCents).totalCents;
  }

  if (loading && items.length === 0) return null;
  if (!error && !message && items.length === 0) return null;

  return (
    <Panel className="mb-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
        Payment Proofs Awaiting Verification ({items.length})
        <InfoHint label="About verification">
          Check the reference and the amount, which includes GST, against the
          bank statement. “Verify & Mark Paid”
          marks only this payer's charges paid and issues their invoice;
          “Reject” sends it back to the payer with your reason.
        </InfoHint>
      </h2>
      {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
      {message ? <p className="mt-2 text-sm text-emerald-700">{message}</p> : null}
      {items.length > 0 ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-slate-50 text-xs text-ink-2">
              <tr>
                {["Training", "Payer", "Reference (UTR)", "Method", "Paid On", "Amount", "Proof", "Action"].map(
                  (h) => (
                    <th key={h} className="border border-line px-3 py-2 text-left">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const first = item.rows[0];
                const busy = busyKey === item.key;
                const payable = payableCents(item) ?? item.totalCents;
                return (
                  <tr key={item.key}>
                    <td className="border border-line px-3 py-2 text-ink">
                      {item.trainingLabel}
                    </td>
                    <td className="border border-line px-3 py-2 text-ink-2">
                      <span className="text-ink">{item.payerName}</span>
                      {item.payerName !== item.submittedBy ? (
                        <span className="block text-xs">
                          Sent by {item.submittedBy}
                        </span>
                      ) : null}
                      {item.rows.length > 1 ? (
                        <span className="block text-xs text-ink-2">
                          {item.rows.length} participants
                        </span>
                      ) : null}
                    </td>
                    <td className="border border-line px-3 py-2 font-mono text-xs">
                      {first.payment_reference || "—"}
                    </td>
                    <td className="border border-line px-3 py-2">
                      {paymentMethodLabel(first.payment_method)}
                    </td>
                    <td className="border border-line px-3 py-2">
                      {first.paid_on
                        ? formatDate(first.paid_on)
                        : "—"}
                    </td>
                    <td className="border border-line px-3 py-2 font-semibold">
                      {formatInr(payable)}
                      <span className="block text-xs font-normal text-ink-2">
                        {payable > item.totalCents
                          ? `${formatInr(item.totalCents)} + GST`
                          : "No GST added"}
                      </span>
                    </td>
                    <td className="border border-line px-3 py-2">
                      {first.proof_storage_path ? (
                        <button
                          type="button"
                          onClick={() => void viewFile(first.proof_storage_path!)}
                          className="text-xs font-semibold text-indigo-700 underline"
                        >
                          View File
                        </button>
                      ) : (
                        <span className="text-xs text-ink-2">No file</span>
                      )}
                    </td>
                    <td className="border border-line px-3 py-2">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void verify(item)}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {busy ? "…" : "Verify & Mark Paid"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setRejecting(item);
                            setReason("");
                            setError(null);
                          }}
                          className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {rejecting ? (
        <RejectProofDialog
          title={`${rejecting.trainingLabel} — ${rejecting.payerName}`}
          reason={reason}
          busy={busyKey === rejecting.key}
          onReason={setReason}
          onCancel={() => setRejecting(null)}
          onConfirm={() => void confirmReject()}
        />
      ) : null}
    </Panel>
  );
}

export function RejectProofDialog({
  title,
  reason,
  busy,
  onReason,
  onCancel,
  onConfirm,
}: {
  title: string;
  reason: string;
  busy: boolean;
  onReason: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reject-proof-title"
    >
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
        <h2
          id="reject-proof-title"
          className="flex items-center gap-2 text-base font-semibold text-ink"
        >
          Reject Payment Proof
          <InfoHint label="What rejecting does">
            The payment goes back to “awaiting payment” and the payer is
            notified with this reason so they can submit the proof again.
          </InfoHint>
        </h2>
        <p className="mt-1 text-sm text-ink-2">{title}</p>
        <label className="mt-3 block text-xs font-semibold text-ink-2">
          Reason (shown to the payer) *
          <textarea
            value={reason}
            onChange={(e) => onReason(e.target.value)}
            rows={3}
            maxLength={500}
            disabled={busy}
            placeholder="e.g. Amount received does not match / UTR not found in bank statement"
            className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm font-normal"
          />
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !reason.trim()}
            onClick={onConfirm}
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Rejecting…" : "Reject Proof"}
          </button>
        </div>
      </div>
    </div>
  );
}
