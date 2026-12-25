import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  EmptyState,
  PageHeader,
  Panel,
} from "@/components/dashboard-shell";
import {
  useIsWorkspacePreview,
  useWorkspaceReadOnly,
  useWorkspaceScopedProfile as useAuth,
} from "@/features/workspace/WorkspacePreview";
import { InvoiceViewer } from "@/features/invoices/InvoiceViewer";
import { TaxSummary } from "@/features/invoices/TaxSummary";
import { UpiQr } from "@/features/payments/UpiQr";
import { PaymentProofPanel } from "@/features/payments/PaymentProofPanel";
import {
  payerState,
  payerStateClass,
  payerStateLabel,
  type PayerState,
} from "@/features/payments/payer-group";
import { firebaseClient } from "@/lib/firebase/client";
import type {
  Invoice,
  Organization,
  Profile,
  TrainingParticipantPayment,
  TrainingParticipantPaymentStatus,
  TrainingRequest,
} from "@/lib/firebase/types";
import { loadBillingSettings } from "@/lib/invoices/billing-settings";
import { formatInrShort } from "@/lib/invoices/money";
import {
  computeInvoiceTotals,
  organizationBuyer,
  type BillingConfig,
  type InvoiceTotals,
} from "@/lib/invoices/snapshot";
import { Icon } from "@/components/icon";
import { formatDate, formatDateTime } from "@/lib/format-date";
import { plainTrainingTitle } from "@/lib/trainings/title";

type BankDetails = {
  bank_name: string | null;
  bank_account_name: string | null;
  bank_account_number: string | null;
  bank_ifsc: string | null;
  bank_branch: string | null;
  bank_upi_id: string | null;
  company_name: string | null;
};

type PaymentParticipant = {
  userId: string;
  name: string;
  email: string;
  payment: TrainingParticipantPayment;
};

type TrainingPaymentRow = {
  requestId: string;
  trainingCode: string;
  title: string;
  trainingDate: string | null;
  status: string;
  participants: PaymentParticipant[];
  perPersonCents: number;
  /** Sum of the charges that are not waived, before tax. */
  totalCents: number;
  payerState: PayerState;
  linkSentAt: string | null;
  invoice: Invoice | null;
};

function statusLabel(status: TrainingParticipantPaymentStatus) {
  switch (status) {
    case "pending":
      return "Pending";
    case "link_sent":
      return "Awaiting payment";
    case "submitted":
      return "Proof submitted";
    case "paid":
      return "Paid";
    case "waived":
      return "Waived";
    default:
      return status;
  }
}

function statusClass(status: TrainingParticipantPaymentStatus) {
  switch (status) {
    case "paid":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "submitted":
      return "bg-sky-50 text-sky-800 border-sky-200";
    case "link_sent":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "waived":
      return "bg-slate-100 text-slate-600 border-slate-200";
    default:
      return "bg-slate-50 text-slate-600 border-slate-200";
  }
}

export function OrgTrainingPaymentPage() {
  const { profile } = useAuth();
  const readOnly = useWorkspaceReadOnly();
  const isPreview = useIsWorkspacePreview();
  const canUpdate =
    profile?.role === "org_admin" && !readOnly && !isPreview;
  const [searchParams, setSearchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<TrainingPaymentRow[]>([]);
  const [bank, setBank] = useState<BankDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [billing, setBilling] = useState<BillingConfig | null>(null);
  const [ownOrg, setOwnOrg] = useState<Organization | null>(null);
  const [viewInvoice, setViewInvoice] = useState<Invoice | null>(null);

  const load = useCallback(async () => {
    if (!profile?.org_id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [
        { data: requests, error: reqErr },
        { data: sharedRequests, error: sharedErr },
        { data: bankRows, error: bankErr },
        billingSettings,
        { data: orgRow },
      ] =
        await Promise.all([
          firebaseClient
            .from("training_requests")
            .select("*")
            .eq("org_id", profile.org_id)
            .in("status", ["approved", "hold", "scheduled", "completed"])
            .order("updated_at", { ascending: false }),
          // Trainings of a mixed group, where this organization pays its share.
          firebaseClient
            .from("training_requests")
            .select("*")
            .contains("payer_org_ids", [profile.org_id]),
          firebaseClient.rpc("get_platform_bank_details"),
          loadBillingSettings(),
          firebaseClient
            .from("organizations")
            .select("*")
            .eq("id", profile.org_id)
            .maybeSingle(),
        ]);
      if (reqErr) throw new Error(reqErr.message);
      if (sharedErr) throw new Error(sharedErr.message);
      if (bankErr) throw new Error(bankErr.message);
      setBilling(billingSettings.config);
      setOwnOrg((orgRow as Organization | null) ?? null);

      const bankList = (bankRows ?? []) as BankDetails[];
      setBank(bankList[0] ?? null);

      const ownRequests = (requests ?? []) as TrainingRequest[];
      const ownIds = new Set(ownRequests.map((r) => r.id));
      const requestList = [
        ...ownRequests,
        ...((sharedRequests ?? []) as TrainingRequest[]).filter(
          (r) =>
            !ownIds.has(r.id) &&
            ["approved", "hold", "scheduled", "completed"].includes(r.status),
        ),
      ];
      if (requestList.length === 0) {
        setRows([]);
        return;
      }

      const requestIds = requestList.map((r) => r.id);
      const programmeIds = [
        ...new Set(
          requestList
            .map((r) => r.programme_id)
            .filter((id): id is string => Boolean(id)),
        ),
      ];

      const [paymentResults, { data: programmes }, { data: invoices }] =
        await Promise.all([
          Promise.all(
            requestIds.map((reqId) => {
              const payments = firebaseClient
                .from("training_participant_payments")
                .select("*")
                .eq("training_request_id", reqId);
              // On a shared training only this organization's own rows.
              return ownIds.has(reqId)
                ? payments
                : payments.eq("org_id", profile.org_id!);
            }),
          ),
          programmeIds.length
            ? firebaseClient
                .from("training_programmes")
                .select("id, title")
                .in("id", programmeIds)
            : Promise.resolve({
                data: [] as Array<{ id: string; title: string }>,
              }),
          // org_id must stay the first filter: it is the one the security
          // rules can prove for an organization admin's list query.
          firebaseClient
            .from("invoices")
            .select("*")
            .eq("org_id", profile.org_id)
            .in("training_request_id", requestIds),
        ]);

      const paymentList = paymentResults.flatMap(
        (res) => (res.data ?? []) as TrainingParticipantPayment[],
      );
      const paymentsByRequest = new Map<string, TrainingParticipantPayment[]>();
      for (const pay of paymentList) {
        const list = paymentsByRequest.get(pay.training_request_id) ?? [];
        list.push(pay);
        paymentsByRequest.set(pay.training_request_id, list);
      }

      // Latest invoice that is not void, per training.
      const invoiceByRequest = new Map<string, Invoice>();
      for (const inv of ((invoices ?? []) as Invoice[])
        .filter((i) => i.status !== "void" && i.training_request_id)
        .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) {
        invoiceByRequest.set(inv.training_request_id!, inv);
      }

      const userIds = [...new Set(paymentList.map((p) => p.user_id))];
      const { data: people } = userIds.length
        ? await firebaseClient
            .from("profiles")
            .select("id, full_name, email")
            .in("id", userIds)
        : { data: [] as Array<Pick<Profile, "id" | "full_name" | "email">> };
      const peopleMap = new Map(
        ((people ?? []) as Array<Pick<Profile, "id" | "full_name" | "email">>).map(
          (p) => [p.id, p],
        ),
      );
      const programmeMap = new Map(
        ((programmes ?? []) as Array<{ id: string; title: string }>).map((p) => [
          p.id,
          p.title,
        ]),
      );

      const next: TrainingPaymentRow[] = [];
      for (const r of requestList) {
        const pays = paymentsByRequest.get(r.id) ?? [];
        if (pays.length === 0) continue;
        const participants: PaymentParticipant[] = pays.map((pay) => {
          const person = peopleMap.get(pay.user_id);
          return {
            userId: pay.user_id,
            name: person?.full_name?.trim() || person?.email || "Participant",
            email: person?.email || "—",
            payment: pay,
          };
        });
        participants.sort((a, b) => a.name.localeCompare(b.name));
        const amounts = pays.map((p) => p.amount_cents);
        const perPersonCents = amounts[0] ?? 0;
        const totalCents = pays
          .filter((p) => p.payment_status !== "waived")
          .reduce((sum, p) => sum + p.amount_cents, 0);
        const linkSentAt =
          pays
            .map((p) => p.payment_link_sent_at)
            .filter(Boolean)
            .sort()
            .at(-1) ?? null;

        const invoice = invoiceByRequest.get(r.id);
        next.push({
          requestId: r.id,
          trainingCode: r.training_code || "—",
          title:
            (r.programme_id && programmeMap.get(r.programme_id)) ||
            plainTrainingTitle(r.title) ||
            "Training",
          trainingDate: r.training_date,
          status: r.status,
          participants,
          perPersonCents,
          totalCents,
          payerState: payerState(pays),
          linkSentAt,
          invoice: invoice ?? null,
        });
      }

      setRows(next);
      setSelectedIds((prev) =>
        prev.filter((id) => next.some((r) => r.requestId === id)),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load payments.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [profile?.org_id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const trainingId = searchParams.get("training");
    const pay = searchParams.get("pay");
    if (!trainingId || !pay) return;
    if (rows.some((r) => r.requestId === trainingId)) {
      setActiveRequestId(trainingId);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("training");
          next.delete("pay");
          return next;
        },
        { replace: true },
      );
    }
  }, [rows, searchParams, setSearchParams]);

  const activeRow = useMemo(
    () => rows.find((r) => r.requestId === activeRequestId) ?? null,
    [rows, activeRequestId],
  );

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleSelectAll() {
    if (rows.length > 0 && selectedIds.length === rows.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(rows.map((r) => r.requestId));
    }
  }

  const hasBank =
    Boolean(bank?.bank_name) ||
    Boolean(bank?.bank_account_number) ||
    Boolean(bank?.bank_upi_id);

  /** Charges + GST for a training, as the invoice will show them. */
  function totalsFor(row: TrainingPaymentRow): InvoiceTotals | null {
    if (!billing) return null;
    return computeInvoiceTotals(
      billing,
      ownOrg ? organizationBuyer(ownOrg) : { gstin: null, state: null },
      row.totalCents,
    );
  }

  /** What the organization has to transfer: the invoice once issued, else the estimate. */
  function payableFor(row: TrainingPaymentRow): number {
    return row.invoice?.amount_cents ?? totalsFor(row)?.totalCents ?? row.totalCents;
  }

  function openView(requestId: string) {
    setActiveRequestId(requestId);
    setError(null);
    setMessage(null);
  }

  return (
    <div>
      <PageHeader title="Training Payment" />

      {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}
      {message ? <p className="mb-3 text-sm text-emerald-700">{message}</p> : null}

      {loading ? (
        <EmptyState message="Loading payment requests…" />
      ) : rows.length === 0 ? (
        <EmptyState message="No training payment requests for your organization yet." />
      ) : (
        <Panel className="!p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="w-12 border border-slate-200 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={
                        rows.length > 0 && selectedIds.length === rows.length
                      }
                      onChange={toggleSelectAll}
                      aria-label="Select all payment rows"
                      className="h-4 w-4"
                    />
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-left">
                    Training ID
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-left">
                    Training
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-center">
                    Date
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-center">
                    Persons
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-right">
                    Per Person
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-right">
                    Total Payable
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-center">
                    Payment Status
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-center">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.requestId} className="hover:bg-slate-50/80">
                    <td className="border border-slate-200 px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(row.requestId)}
                        onChange={() => toggleSelect(row.requestId)}
                        aria-label={`Select ${row.title}`}
                        className="h-4 w-4"
                      />
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 font-mono text-xs text-slate-700">
                      {row.trainingCode}
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 font-medium text-slate-900">
                      {row.title}
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 text-center text-slate-700">
                      {row.trainingDate
                        ? formatDate(row.trainingDate)
                        : "—"}
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 text-center text-slate-700">
                      {row.participants.length}
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 text-right text-slate-800">
                      {formatInrShort(row.perPersonCents)}
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 text-right font-semibold text-slate-900">
                      {formatInrShort(payableFor(row))}
                      {payableFor(row) !== row.totalCents ? (
                        <span className="block text-[10px] font-normal text-slate-500">
                          incl. GST
                        </span>
                      ) : null}
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 text-center">
                      <div className="inline-flex flex-col items-center gap-1">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${payerStateClass(row.payerState)}`}
                        >
                          {payerStateLabel(row.payerState)}
                        </span>
                        {row.invoice ? (
                          <button
                            type="button"
                            onClick={() => setViewInvoice(row.invoice)}
                            className="max-w-[170px] truncate font-mono text-[10px] font-semibold text-indigo-700 underline"
                            title={`View invoice ${row.invoice.invoice_number}`}
                          >
                            {row.invoice.invoice_number}
                          </button>
                        ) : null}
                      </div>
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => openView(row.requestId)}
                        className="rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        {canUpdate &&
                        (row.payerState === "awaiting" ||
                          row.payerState === "rejected")
                          ? "Pay / Submit Proof"
                          : "View"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {activeRow ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="training-payment-title"
        >
          <div className="max-h-[90dvh] w-full max-w-3xl overflow-auto rounded-2xl bg-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div>
                <h2
                  id="training-payment-title"
                  className="text-base font-semibold text-slate-900"
                >
                  {activeRow.title}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {activeRow.trainingCode}
                  {activeRow.linkSentAt
                    ? ` · Link sent ${formatDateTime(activeRow.linkSentAt)}`
                    : ""}
                  {activeRow.invoice
                    ? ` · Invoice ${activeRow.invoice.invoice_number}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveRequestId(null)}
                className="modal-close"
               title="Close" aria-label="Close">
                  <Icon name="close" />
                </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full border-collapse text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      <th className="border-b border-slate-200 px-3 py-2 text-left">
                        Name
                      </th>
                      <th className="border-b border-slate-200 px-3 py-2 text-center">
                        Email
                      </th>
                      <th className="border-b border-slate-200 px-3 py-2 text-center">
                        Charges (Before Tax)
                      </th>
                      <th className="border-b border-slate-200 px-3 py-2 text-center">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeRow.participants.map((p) => (
                      <tr key={p.userId}>
                        <td className="border-b border-slate-100 px-3 py-2">
                          {p.name}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-2 text-center text-slate-600">
                          {p.email}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-2 text-center">
                          {formatInrShort(p.payment.amount_cents)}
                        </td>
                        <td className="border-b border-slate-100 px-3 py-2 text-center">
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${statusClass(p.payment.payment_status)}`}
                          >
                            {statusLabel(p.payment.payment_status)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold text-slate-900">
                      <td
                        className="border-t border-slate-200 px-3 py-2.5 text-left"
                        colSpan={2}
                      >
                        Total ({activeRow.participants.length} persons)
                      </td>
                      <td className="border-t border-slate-200 px-3 py-2.5 text-center text-indigo-700">
                        {formatInrShort(activeRow.totalCents)}
                      </td>
                      <td className="border-t border-slate-200 px-3 py-2.5 text-center text-slate-500">
                        —
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {hasBank ? (
                <div className="grid gap-4 sm:grid-cols-2 sm:items-stretch">
                  <div className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Bank Details for Payment
                    </h3>
                    <dl className="mt-3 grid gap-2 text-sm">
                      <div>
                        <dt className="text-xs text-slate-500">Account Name</dt>
                        <dd>
                          {bank?.bank_account_name || bank?.company_name || "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">Account Number</dt>
                        <dd>{bank?.bank_account_number || "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">IFSC Code</dt>
                        <dd>{bank?.bank_ifsc || "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">
                          Bank & Branch Details
                        </dt>
                        <dd>
                          {[bank?.bank_name, bank?.bank_branch]
                            .filter(Boolean)
                            .join(", ") || "—"}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-col items-center text-center">
                      {bank?.bank_upi_id?.trim() ? (
                        <UpiQr
                          upiId={bank.bank_upi_id}
                          payeeName={
                            bank.bank_account_name?.trim() ||
                            bank.company_name?.trim() ||
                            "Quality International"
                          }
                          amountCents={payableFor(activeRow)}
                          note={activeRow.title}
                        />
                      ) : (
                        <p className="max-w-[11rem] py-10 text-sm text-slate-500">
                          UPI ID missing — QR not available.
                        </p>
                      )}
                      {bank?.bank_upi_id ? (
                        <p className="mt-2 text-sm font-bold text-slate-800">
                          UPI: {bank.bank_upi_id}
                        </p>
                      ) : null}
                      <p className="mt-1 text-xs text-slate-500">
                        Amount: {formatInrShort(payableFor(activeRow))}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  Bank details are not configured yet.
                </p>
              )}

              {(() => {
                const totals = totalsFor(activeRow);
                return (
                  <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    {activeRow.invoice ? (
                      <p className="text-sm text-slate-700">
                        Invoice{" "}
                        <span className="font-mono font-semibold">
                          {activeRow.invoice.invoice_number}
                        </span>{" "}
                        · Total {formatInrShort(activeRow.invoice.amount_cents)}
                      </p>
                    ) : totals ? (
                      <div className="w-full max-w-sm">
                        <TaxSummary totals={totals} />
                        {totals.placeOfSupplyAssumed ? (
                          <p className="mt-2 text-xs text-slate-500">
                            Add your organization's state / GSTIN in
                            Organization Details so the correct GST (CGST/SGST
                            or IGST) appears on your invoice.
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                    {activeRow.invoice ? (
                      <button
                        type="button"
                        onClick={() => setViewInvoice(activeRow.invoice)}
                        className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        View / Download Invoice
                      </button>
                    ) : null}
                  </div>
                );
              })()}

              <PaymentProofPanel
                payments={activeRow.participants.map((p) => p.payment)}
                payableCents={payableFor(activeRow)}
                canSubmit={canUpdate}
                uploaderId={profile?.id ?? null}
                onSubmitted={async (text) => {
                  setMessage(text);
                  await load();
                }}
              />
            </div>
          </div>
        </div>
      ) : null}

      {viewInvoice ? (
        <InvoiceViewer
          invoice={viewInvoice}
          fallback={{ supplierName: bank?.company_name, buyerName: ownOrg?.name }}
          onClose={() => setViewInvoice(null)}
        />
      ) : null}
    </div>
  );
}
