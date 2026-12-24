import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { EmptyState, PageHeader, Panel } from "@/components/dashboard-shell";
import { InvoiceViewer } from "@/features/invoices/InvoiceViewer";
import { TaxSummary } from "@/features/invoices/TaxSummary";
import {
  useWorkspaceActorId,
  useWorkspaceReadOnly,
  useWorkspaceScopedProfile as useAuth,
} from "@/features/workspace/WorkspacePreview";
import { firebaseClient } from "@/lib/firebase/client";
import type {
  Invoice,
  TrainingParticipantPayment,
  TrainingRequest,
} from "@/lib/firebase/types";
import { loadBillingSettings } from "@/lib/invoices/billing-settings";
import { formatInr } from "@/lib/invoices/money";
import {
  computeInvoiceTotals,
  individualBuyer,
  type BillingConfig,
} from "@/lib/invoices/snapshot";
import { PayeeDetails, type PlatformBankDetails } from "./PayeeDetails";
import { PaymentProofPanel } from "./PaymentProofPanel";
import {
  payerState,
  payerStateClass,
  payerStateLabel,
  type PayerState,
} from "./payer-group";
import { formatDate } from "@/lib/format-date";
import { plainTrainingTitle } from "@/lib/trainings/title";

type ChargeRow = {
  payment: TrainingParticipantPayment;
  title: string;
  trainingCode: string;
  trainingDate: string | null;
  invoice: Invoice | null;
};

/** An employee's charge is their organization's bill, not something they owe. */
function employeeStateLabel(state: PayerState): string {
  if (state === "paid") return "Paid by Your Organization";
  if (state === "waived") return payerStateLabel(state);
  return "Your Organization Pays";
}

/**
 * A learner's own training charges. Individual learners pay for themselves and
 * submit the proof here; an organization's employee sees the status only,
 * because their organization pays.
 */
export function IndividualPaymentPage() {
  const { profile } = useAuth();
  const actorId = useWorkspaceActorId();
  const readOnly = useWorkspaceReadOnly();
  const [searchParams] = useSearchParams();
  const focusTrainingId = searchParams.get("training");

  const selfPays = profile?.role === "individual" || !profile?.org_id;
  const canSubmit = Boolean(profile) && selfPays && !readOnly;

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<ChargeRow[]>([]);
  const [bank, setBank] = useState<PlatformBankDetails | null>(null);
  const [config, setConfig] = useState<BillingConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null);

  const userId = profile?.id ?? null;

  const load = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      // First filter is user_id: the only thing the security rules can prove
      // for a learner's list query.
      const [payRes, invRes, bankRes, billing] = await Promise.all([
        firebaseClient
          .from("training_participant_payments")
          .select("*")
          .eq("user_id", userId),
        firebaseClient.from("invoices").select("*").eq("user_id", userId),
        firebaseClient.rpc("get_platform_bank_details"),
        loadBillingSettings(),
      ]);
      if (payRes.error) throw new Error(payRes.error.message);
      if (bankRes.error) throw new Error(bankRes.error.message);
      setBank(((bankRes.data ?? []) as PlatformBankDetails[])[0] ?? null);
      setConfig(billing.config);

      const payments = ((payRes.data ?? []) as TrainingParticipantPayment[]).filter(
        (p) => p.amount_cents > 0 || p.payment_status !== "pending",
      );
      // Invoices are optional here: an organization's employee has none.
      const invoices = invRes.error ? [] : ((invRes.data ?? []) as Invoice[]);

      const requestIds = [...new Set(payments.map((p) => p.training_request_id))];
      const { data: requestRows } = requestIds.length
        ? await firebaseClient.from("training_requests").select("*").in("id", requestIds)
        : { data: [] };
      const requests = new Map(
        ((requestRows ?? []) as TrainingRequest[]).map((r) => [r.id, r]),
      );
      const programmeIds = [
        ...new Set(
          [...requests.values()]
            .map((r) => r.programme_id)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      // Titles are a nicety: an unreadable programme falls back to the request title.
      const programmeTitles = new Map<string, string>();
      await Promise.all(
        programmeIds.map(async (id) => {
          const { data } = await firebaseClient
            .from("training_programmes")
            .select("id, title")
            .eq("id", id)
            .maybeSingle();
          const title = (data as { title?: string } | null)?.title;
          if (title) programmeTitles.set(id, title);
        }),
      );

      const next: ChargeRow[] = payments
        .map((payment) => {
          const request = requests.get(payment.training_request_id);
          const active = invoices
            .filter((i) => i.training_request_id === payment.training_request_id)
            .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
          return {
            payment,
            title:
              (request?.programme_id && programmeTitles.get(request.programme_id)) ||
              plainTrainingTitle(request?.title ?? "") ||
              "Training",
            trainingCode: request?.training_code || "—",
            trainingDate: request?.training_date ?? null,
            invoice: active.find((i) => i.status !== "void") ?? null,
          };
        })
        .sort((a, b) =>
          String(b.payment.updated_at).localeCompare(String(a.payment.updated_at)),
        );
      setRows(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load payments.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!focusTrainingId) return;
    const match = rows.find((r) => r.payment.training_request_id === focusTrainingId);
    if (match) setOpenId(match.payment.id);
  }, [rows, focusTrainingId]);

  return (
    <div>
      <PageHeader
        title="Training Payment"
        description={
          profile && !selfPays
            ? "Your training charges are paid by your organization. This page shows their status."
            : undefined
        }
      />

      {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}
      {message ? <p className="mb-3 text-sm text-emerald-700">{message}</p> : null}

      {loading ? (
        <EmptyState message="Loading your training charges…" />
      ) : rows.length === 0 ? (
        <EmptyState message="You have no training charges yet." />
      ) : (
        <div className="space-y-3">
          {rows.map((row) => {
            const state = payerState([row.payment]);
            const owedByOrg = !selfPays && state !== "paid" && state !== "waived";
            const expanded = openId === row.payment.id;
            const totals =
              config && profile
                ? computeInvoiceTotals(
                    config,
                    individualBuyer(profile),
                    row.payment.amount_cents,
                  )
                : null;
            // Once an invoice exists it is the authority on what was charged.
            const payable = row.invoice?.amount_cents ?? totals?.totalCents ?? row.payment.amount_cents;
            return (
              <Panel key={row.payment.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-ink">{row.title}</p>
                    <p className="mt-0.5 text-xs text-ink-2">
                      <span className="font-mono">{row.trainingCode}</span>
                      {row.trainingDate
                        ? ` · ${formatDate(row.trainingDate)}`
                        : ""}
                      {row.invoice ? ` · Invoice ${row.invoice.invoice_number}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-ink">
                      {formatInr(payable)}
                    </span>
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${payerStateClass(owedByOrg ? "none" : state)}`}
                    >
                      {selfPays ? payerStateLabel(state) : employeeStateLabel(state)}
                    </span>
                    {row.invoice ? (
                      <button
                        type="button"
                        onClick={() => setViewInvoice(row.invoice)}
                        className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-ink-2 hover:bg-slate-50"
                      >
                        View Invoice
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setOpenId(expanded ? null : row.payment.id)}
                      aria-expanded={expanded}
                      className="rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      {expanded
                        ? "Hide"
                        : canSubmit && (state === "awaiting" || state === "rejected")
                          ? "Pay / Submit Proof"
                          : "Details"}
                    </button>
                  </div>
                </div>

                {expanded ? (
                  <div className="mt-4 space-y-4 border-t border-line pt-4">
                    {totals && !row.invoice ? (
                      <div className="rounded-xl border border-line bg-slate-50 p-4">
                        <TaxSummary totals={totals} className="max-w-sm" />
                        {totals.placeOfSupplyAssumed ? (
                          <p className="mt-2 text-xs text-ink-2">
                            Add your state in My Profile so the correct GST
                            (CGST/SGST or IGST) is shown on your invoice.
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                    {selfPays && (state === "awaiting" || state === "rejected") ? (
                      <PayeeDetails bank={bank} amountCents={payable} note={row.title} />
                    ) : null}
                    {selfPays ? (
                      <PaymentProofPanel
                        payments={[row.payment]}
                        payableCents={payable}
                        canSubmit={canSubmit}
                        uploaderId={actorId}
                        onSubmitted={async (text) => {
                          setMessage(text);
                          await load();
                        }}
                      />
                    ) : null}
                  </div>
                ) : null}
              </Panel>
            );
          })}
        </div>
      )}

      {viewInvoice ? (
        <InvoiceViewer invoice={viewInvoice} onClose={() => setViewInvoice(null)} />
      ) : null}
    </div>
  );
}
