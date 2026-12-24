import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState, PageHeader, Panel, StatCard } from "@/components/dashboard-shell";
import { InfoHint } from "@/components/info-hint";
import { useAuth } from "@/features/auth/AuthProvider";
import { PaymentProofQueue } from "@/features/payments/PaymentProofQueue";
import { triggerBlobDownload } from "@/lib/certificates/html-to-pdf";
import { firebaseClient } from "@/lib/firebase/client";
import {
  countRows,
  fetchPage,
  sumRows,
  useLocalPages,
  useReadLimit,
  type PagedSource,
} from "@/lib/firebase/paging";
import type { Invoice, InvoiceStatus, Organization } from "@/lib/firebase/types";
import { loadBillingSettings, type BillingSettings } from "@/lib/invoices/billing-settings";
import { hasInvoiceSnapshot } from "@/lib/invoices/invoice-html";
import { invoiceDay, invoiceWorkbook } from "@/lib/invoices/invoice-excel";
import { formatInr, parseRupeesToPaise } from "@/lib/invoices/money";
import { computeInvoiceTotals, organizationBuyer } from "@/lib/invoices/snapshot";
import {
  createManualInvoice,
  findPaidPaymentsForInvoice,
  voidInvoice,
} from "@/lib/invoices/training-payment-invoice";
import { InvoiceViewer } from "./InvoiceViewer";
import { TaxSummary } from "./TaxSummary";
import { Icon } from "@/components/icon";
import { TablePager } from "@/components/table-pager";
import { formatDate } from "@/lib/format-date";

type InvoiceRow = Invoice & { buyer_name: string };

const emptyForm = {
  org_id: "",
  buyer_name: "",
  description: "",
  quantity: "1",
  rate: "",
  notes: "",
  status: "sent" as Exclude<InvoiceStatus, "void">,
};

function statusPillClass(status: string) {
  if (status === "paid") return "border-emerald-300 bg-emerald-50 text-emerald-800";
  if (status === "sent") return "border-amber-300 bg-amber-50 text-amber-800";
  if (status === "void") return "border-rose-300 bg-rose-50 text-rose-800";
  return "border-line bg-slate-50 text-ink-2";
}

function invoiceDate(inv: Invoice) {
  const d = new Date(inv.issued_at ?? inv.created_at);
  return Number.isNaN(d.getTime()) ? "—" : formatDate(d);
}

function withBuyerNames(
  invoices: Invoice[],
  orgNameById: Map<string, string>,
): InvoiceRow[] {
  return invoices.map((i) => ({
    ...i,
    buyer_name:
      i.buyer?.name ||
      (i.org_id ? orgNameById.get(i.org_id) : undefined) ||
      (i.user_id ? "Individual learner" : "—"),
  }));
}

export function QiFinancePage() {
  const { profile } = useAuth();
  const actorId = profile?.id ?? null;

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [listState, setListState] = useState({
    hasOlder: false,
    total: null as number | null,
  });
  const [stats, setStats] = useState({ paid: 0, gstPaid: 0, issued: 0, unpaid: 0 });
  const [allOrgs, setAllOrgs] = useState<Organization[]>([]);
  const [billing, setBilling] = useState<BillingSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [tableSearch, setTableSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | InvoiceStatus>("all");
  const [orgFilter, setOrgFilter] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [exporting, setExporting] = useState(false);

  const [viewing, setViewing] = useState<InvoiceRow | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [voiding, setVoiding] = useState<InvoiceRow | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidPaidCount, setVoidPaidCount] = useState<number | null>(null);
  const [voidChoice, setVoidChoice] = useState<"" | "reopen" | "keep">("");
  const [voidBusy, setVoidBusy] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);

  // Text, dates and "no organization" are filtered here, so they need every
  // invoice; the status and one organization are filtered by the server.
  const narrowed =
    tableSearch.trim() !== "" || Boolean(from || to) || orgFilter === "__none__";
  const { limit: readLimit, readMore } = useReadLimit(narrowed);
  const loadTicket = useRef(0);
  const source = useMemo<PagedSource>(
    () => ({
      table: "invoices",
      where: {
        ...(statusFilter !== "all" ? { status: statusFilter } : {}),
        ...(orgFilter && orgFilter !== "__none__" ? { org_id: orgFilter } : {}),
      },
      orderBy: "created_at",
    }),
    [statusFilter, orgFilter],
  );

  const load = useCallback(async () => {
    const ticket = ++loadTicket.current;
    const paidOnly = { table: "invoices", where: { status: "paid" } };
    setError(null);
    setLoading(true);
    try {
      const [list, total, paid, gstPaid, issued, unpaid] = await Promise.all([
        fetchPage<Invoice>(source, readLimit),
        countRows(source),
        sumRows(paidOnly, "amount_cents"),
        sumRows(paidOnly, "tax_total_cents"),
        countRows({ table: "invoices" }),
        countRows({ table: "invoices", where: { status: ["draft", "sent"] } }),
      ]);
      // The filters changed, or more rows were asked for, meanwhile.
      if (ticket !== loadTicket.current) return;
      setInvoices(list.rows);
      setListState({ hasOlder: list.next !== null, total });
      setStats({ paid, gstPaid, issued: issued ?? 0, unpaid: unpaid ?? 0 });
    } catch (e) {
      if (ticket !== loadTicket.current) return;
      setError(e instanceof Error ? e.message : "Could not load invoices.");
    }
    setLoading(false);
  }, [source, readLimit]);

  const { orgs, nameById, rows } = useMemo(() => {
    const nameById = new Map(allOrgs.map((o) => [o.id, o.name]));
    return {
      orgs: allOrgs
        .filter((o) => o.type === "tenant")
        .sort((a, b) => a.name.localeCompare(b.name)),
      nameById,
      rows: withBuyerNames(invoices, nameById),
    };
  }, [allOrgs, invoices]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void firebaseClient
      .from("organizations")
      .select("*")
      .then(({ data, error: orgError }) => {
        if (orgError) setError(orgError.message);
        else setAllOrgs((data ?? []) as Organization[]);
      });
    loadBillingSettings()
      .then(setBilling)
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "Could not load invoice settings."),
      );
  }, []);

  /* ----------------------------------------------------------- create */

  const formOrg = orgs.find((o) => o.id === form.org_id) ?? null;
  const formRate = parseRupeesToPaise(form.rate);
  const formQty = /^\d+$/.test(form.quantity.trim()) ? Number(form.quantity) : NaN;
  const formTotals = useMemo(() => {
    if (!billing || formRate === null || !Number.isInteger(formQty) || formQty < 1) return null;
    try {
      return computeInvoiceTotals(
        billing.config,
        formOrg ? organizationBuyer(formOrg) : { gstin: null, state: null },
        formRate * formQty,
      );
    } catch {
      return null;
    }
  }, [billing, formOrg, formRate, formQty]);

  async function createInvoice() {
    setCreateError(null);
    if (!formOrg && !form.buyer_name.trim()) {
      setCreateError("Choose an organization or enter the buyer's name.");
      return;
    }
    if (!form.description.trim()) {
      setCreateError("Enter a description of the service.");
      return;
    }
    if (!Number.isInteger(formQty) || formQty < 1) {
      setCreateError("Quantity must be a whole number of 1 or more.");
      return;
    }
    if (formRate === null || formRate <= 0) {
      setCreateError("Enter the rate in rupees, e.g. 5000 or 5000.50.");
      return;
    }
    setCreateBusy(true);
    try {
      const invoice = await createManualInvoice({
        buyer: formOrg
          ? organizationBuyer(formOrg)
          : { kind: "individual", name: form.buyer_name.trim() },
        orgId: formOrg?.id ?? null,
        lines: [{ description: form.description.trim(), quantity: formQty, rateCents: formRate }],
        status: form.status,
        notes: form.notes.trim() || null,
      });
      setMessage(`Invoice ${invoice.invoice_number} created.`);
      setForm(emptyForm);
      setShowCreate(false);
      await load();
    } catch (e) {
      // Keep the modal open so nothing typed is lost.
      setCreateError(e instanceof Error ? e.message : "Could not create the invoice.");
    } finally {
      setCreateBusy(false);
    }
  }

  /* ----------------------------------------------------------- status */

  async function setStatus(inv: InvoiceRow, status: Exclude<InvoiceStatus, "void">) {
    setError(null);
    setMessage(null);
    const { error: updErr } = await firebaseClient
      .from("invoices")
      .update({ status })
      .eq("id", inv.id);
    if (updErr) {
      setError(`Could not update ${inv.invoice_number}: ${updErr.message}`);
      return;
    }
    await load();
  }

  async function openVoid(inv: InvoiceRow) {
    setVoiding(inv);
    setVoidReason("");
    setVoidChoice("");
    setVoidError(null);
    setVoidPaidCount(null);
    try {
      const paid = await findPaidPaymentsForInvoice(inv);
      setVoidPaidCount(paid.length);
    } catch (e) {
      setVoidError(e instanceof Error ? e.message : "Could not check related payments.");
    }
  }

  async function confirmVoid() {
    if (!voiding) return;
    setVoidError(null);
    if (!voidReason.trim()) {
      setVoidError("Give a reason for voiding the invoice.");
      return;
    }
    if (voidPaidCount === null) {
      setVoidError("Related payments could not be checked. Close and try again.");
      return;
    }
    if (voidPaidCount > 0 && !voidChoice) {
      setVoidError("Choose what happens to the related payments.");
      return;
    }
    setVoidBusy(true);
    try {
      const { reopenedPayments } = await voidInvoice({
        invoice: voiding,
        reason: voidReason,
        actorId,
        reopenPayments: voidChoice === "reopen",
      });
      setMessage(
        `Invoice ${voiding.invoice_number} voided.${
          reopenedPayments > 0
            ? ` ${reopenedPayments} payment(s) moved back to "Proof submitted" for re-verification.`
            : voidPaidCount > 0
              ? ` ${voidPaidCount} payment(s) remain marked Paid without a valid invoice.`
              : ""
        }`,
      );
      setVoiding(null);
      await load();
    } catch (e) {
      setVoidError(e instanceof Error ? e.message : "Could not void the invoice.");
      await load();
    } finally {
      setVoidBusy(false);
    }
  }

  /* ------------------------------------------------------------ table */

  const filteredRows = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (orgFilter === "__none__" ? Boolean(r.org_id) : orgFilter && r.org_id !== orgFilter) {
        return false;
      }
      const issuedOn = invoiceDay(r);
      if ((from && issuedOn < from) || (to && issuedOn > to)) return false;
      if (!q) return true;
      return [r.invoice_number, r.buyer_name, r.notes, r.status, r.payment_reference]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [rows, tableSearch, statusFilter, orgFilter, from, to]);
  const pages = useLocalPages(filteredRows, {
    resetKey: [tableSearch, statusFilter, orgFilter, from, to].join("|"),
    loading,
    readMore,
    ...listState,
  });

  async function downloadExcel() {
    setError(null);
    setExporting(true);
    try {
      // Without a text or date filter only the newest invoices are on screen.
      const complete = listState.hasOlder
        ? withBuyerNames((await fetchPage<Invoice>(source, Infinity)).rows, nameById)
        : filteredRows;
      const period = [from, to && `to-${to}`].filter(Boolean).join("-");
      triggerBlobDownload(
        await invoiceWorkbook(complete),
        `invoices${period ? `-${period}` : ""}.xlsx`,
      );
    } catch {
      setError("Could not prepare the Excel file. Check your connection and try again.");
    } finally {
      setExporting(false);
    }
  }

  const inputClass = "rounded-lg border border-line px-3 py-2 text-sm";

  return (
    <div>
      <PageHeader
        title="Finance Management"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={tableSearch}
              onChange={(e) => setTableSearch(e.target.value)}
              placeholder="Search number, buyer, UTR…"
              aria-label="Search invoices"
              className="w-full min-w-[200px] rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink sm:w-60"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | InvoiceStatus)}
              aria-label="Filter by status"
              className="rounded-lg border border-line bg-white px-2 py-2 text-sm text-ink-2"
            >
              <option value="all">All statuses</option>
              <option value="draft">Draft</option>
              <option value="sent">Sent</option>
              <option value="paid">Paid</option>
              <option value="void">Void</option>
            </select>
            <select
              value={orgFilter}
              onChange={(e) => setOrgFilter(e.target.value)}
              aria-label="Filter by organization"
              className="max-w-[12rem] rounded-lg border border-line bg-white px-2 py-2 text-sm text-ink-2"
            >
              <option value="">All buyers</option>
              <option value="__none__">Individuals / no organization</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setShowCreate(true);
              }}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
            >
              Create Invoice
            </button>
          </div>
        }
      />

      {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}
      {message ? <p className="mb-3 text-sm text-emerald-700">{message}</p> : null}
      {billing && billing.problems.length > 0 ? (
        <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Invoices cannot be issued yet — complete Company Setting → Invoice &
          GST: {billing.problems.join(" ")}
        </p>
      ) : null}

      <PaymentProofQueue actorId={actorId} onChanged={load} />

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <StatCard label="Paid (incl. GST)" value={formatInr(stats.paid)} />
        <StatCard label="GST in Paid Invoices" value={formatInr(stats.gstPaid)} />
        <StatCard label="Invoices Issued" value={stats.issued} />
        <StatCard label="Unpaid (Draft / Sent)" value={stats.unpaid} />
      </div>

      {stats.issued > 0 ? (
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <label className="flex-1 text-xs font-medium text-ink-2 sm:flex-none">
            From
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="mt-1 block w-full border px-3 py-2 text-sm"
            />
          </label>
          <label className="flex-1 text-xs font-medium text-ink-2 sm:flex-none">
            To
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="mt-1 block w-full border px-3 py-2 text-sm"
            />
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void downloadExcel()}
              disabled={exporting || loading || filteredRows.length === 0}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
            >
              {exporting ? "Preparing…" : "Download for Excel"}
            </button>
            <InfoHint label="About the Excel download">
              Downloads the invoices in the list below, with the buyer's GSTIN
              and CGST, SGST and IGST in separate columns. Choose the dates
              first for one month or quarter. Draft and void invoices go on a
              second sheet and are not counted in the totals.
            </InfoHint>
          </div>
        </div>
      ) : null}

      {filteredRows.length === 0 ? (
        <EmptyState
          message={
            loading
              ? "Loading invoices…"
              : stats.issued === 0
                ? "No invoices yet."
                : "No invoices match your search or filters."
          }
        />
      ) : (
        <Panel className="!p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs text-ink-2">
                <tr>
                  <th className="border border-line px-3 py-2.5 text-left">Invoice No.</th>
                  <th className="border border-line px-3 py-2.5 text-left">Date</th>
                  <th className="border border-line px-3 py-2.5 text-left">Buyer</th>
                  <th className="border border-line px-3 py-2.5 text-right">Taxable Value</th>
                  <th className="border border-line px-3 py-2.5 text-right">GST</th>
                  <th className="border border-line px-3 py-2.5 text-right">Total</th>
                  <th className="border border-line px-3 py-2.5 text-center">Status</th>
                  <th className="border border-line px-3 py-2.5 text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                {pages.rows.map((inv) => {
                  const snapshot = hasInvoiceSnapshot(inv);
                  // Only manually raised invoices change status by hand; a
                  // training invoice follows its payment.
                  const editable = inv.status !== "void" && !inv.training_request_id;
                  return (
                    <tr
                      key={inv.id}
                      className={`hover:bg-slate-50/80 ${inv.status === "void" ? "text-slate-400" : ""}`}
                    >
                      <td className="border border-line px-3 py-2.5 text-left font-medium text-ink">
                        <span className={inv.status === "void" ? "line-through" : ""}>
                          {inv.invoice_number}
                        </span>
                        {!snapshot ? (
                          <span className="ml-1.5 rounded border border-line px-1 text-[10px] font-semibold text-ink-2">
                            Legacy
                          </span>
                        ) : null}
                      </td>
                      <td className="border border-line px-3 py-2.5 text-left">
                        {invoiceDate(inv)}
                      </td>
                      <td className="border border-line px-3 py-2.5 text-left">
                        {inv.buyer_name}
                        {inv.buyer?.gstin ? (
                          <span className="block font-mono text-[10px] text-ink-2">
                            {inv.buyer.gstin}
                          </span>
                        ) : null}
                      </td>
                      <td className="border border-line px-3 py-2.5 text-right tabular-nums">
                        {formatInr(snapshot ? (inv.taxable_cents ?? inv.amount_cents) : inv.amount_cents)}
                      </td>
                      <td className="border border-line px-3 py-2.5 text-right tabular-nums">
                        {snapshot && inv.gst_applicable
                          ? formatInr(inv.tax_total_cents ?? 0)
                          : "—"}
                      </td>
                      <td className="border border-line px-3 py-2.5 text-right font-semibold tabular-nums">
                        {formatInr(inv.amount_cents)}
                      </td>
                      <td className="border border-line px-3 py-2.5 text-center">
                        {editable ? (
                          <select
                            value={inv.status}
                            aria-label={`Status for ${inv.invoice_number}`}
                            onChange={(e) =>
                              void setStatus(inv, e.target.value as Exclude<InvoiceStatus, "void">)
                            }
                            className={`rounded-lg border px-2 py-1.5 text-xs font-semibold capitalize ${statusPillClass(inv.status)}`}
                          >
                            <option value="draft">Draft</option>
                            <option value="sent">Sent</option>
                            <option value="paid">Paid</option>
                          </select>
                        ) : (
                          <span
                            className={`inline-flex rounded-lg border px-2 py-1 text-xs font-semibold capitalize ${statusPillClass(inv.status)}`}
                          >
                            {inv.status}
                          </span>
                        )}
                      </td>
                      <td className="border border-line px-3 py-2.5 text-center">
                        <div className="flex flex-wrap justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewing(inv)}
                            className="rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            View / Print
                          </button>
                          {inv.status !== "void" ? (
                            <button
                              type="button"
                              onClick={() => void openVoid(inv)}
                              className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                            >
                              Void
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePager label="Invoices" list={pages} />
        </Panel>
      )}

      {viewing ? (
        <InvoiceViewer
          invoice={viewing}
          fallback={{
            supplierName: billing?.config.supplier.name,
            buyerName: viewing.buyer_name,
          }}
          onClose={() => setViewing(null)}
        />
      ) : null}

      {showCreate ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-invoice-title"
        >
          <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2
                  id="create-invoice-title"
                  className="flex items-center gap-2 text-lg font-semibold text-ink"
                >
                  Create Invoice
                  <InfoHint label="About invoice numbers">
                    The invoice number is allocated automatically (next number
                    of the current financial year). Training invoices are issued
                    automatically when a payment is verified. Enter the rate
                    before tax; GST is added on top.
                  </InfoHint>
                </h2>
              </div>
              <button
                type="button"
                disabled={createBusy}
                className="modal-close"
                onClick={() => setShowCreate(false)}
                title="Close"
                aria-label="Close"
              >
                <Icon name="close" />
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <select
                className={inputClass}
                value={form.org_id}
                aria-label="Organization"
                onChange={(e) => setForm((f) => ({ ...f, org_id: e.target.value }))}
              >
                <option value="">Buyer is not an organization</option>
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              <input
                className={inputClass}
                placeholder="Buyer name (if no organization)"
                value={formOrg ? formOrg.name : form.buyer_name}
                disabled={Boolean(formOrg)}
                onChange={(e) => setForm((f) => ({ ...f, buyer_name: e.target.value }))}
              />
              <input
                className={`${inputClass} sm:col-span-2`}
                placeholder="Description of service *"
                value={form.description}
                maxLength={500}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              />
              <input
                className={inputClass}
                placeholder="Quantity *"
                inputMode="numeric"
                value={form.quantity}
                onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
              />
              <input
                className={inputClass}
                placeholder="Rate in ₹, before tax *"
                inputMode="decimal"
                value={form.rate}
                onChange={(e) => setForm((f) => ({ ...f, rate: e.target.value }))}
              />
              <select
                className={inputClass}
                value={form.status}
                aria-label="Status"
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    status: e.target.value as Exclude<InvoiceStatus, "void">,
                  }))
                }
              >
                <option value="draft">Draft</option>
                <option value="sent">Sent</option>
                <option value="paid">Paid</option>
              </select>
              <input
                className={inputClass}
                placeholder="Internal notes"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </div>

            {formTotals ? (
              <div className="mt-3 rounded-xl border border-line bg-slate-50 p-3">
                <TaxSummary totals={formTotals} />
                {formTotals.placeOfSupplyAssumed ? (
                  <p className="mt-2 text-xs text-amber-700">
                    Buyer's state is not on record: treated as intra-state
                    (CGST + SGST). Add the state / GSTIN to the organization
                    first if this is an inter-state supply.
                  </p>
                ) : null}
              </div>
            ) : null}
            {createError ? <p className="mt-3 text-sm text-red-600">{createError}</p> : null}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={createBusy}
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={createBusy}
                onClick={() => void createInvoice()}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {createBusy ? "Creating…" : "Create Invoice"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {voiding ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="void-invoice-title"
        >
          <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl">
            <h2 id="void-invoice-title" className="text-lg font-semibold text-ink">
              Void Invoice {voiding.invoice_number}?
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-2">
              <li>
                The invoice is marked VOID and stays on record. Its number is
                never reused.
              </li>
              <li>This cannot be undone. A corrected invoice gets a new number.</li>
            </ul>

            {voidPaidCount === null && !voidError ? (
              <p className="mt-3 text-sm text-ink-2">Checking related payments…</p>
            ) : null}
            {voidPaidCount !== null && voidPaidCount > 0 ? (
              <fieldset className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                <legend className="px-1 text-xs font-semibold text-amber-900">
                  {voidPaidCount} payment(s) are marked Paid against this invoice *
                </legend>
                <label className="flex items-start gap-2 text-sm text-ink">
                  <input
                    type="radio"
                    name="void-choice"
                    className="mt-1"
                    checked={voidChoice === "reopen"}
                    onChange={() => setVoidChoice("reopen")}
                  />
                  <span>
                    Move them back to <strong>Proof submitted</strong> for
                    re-verification. Verifying again issues a new invoice.
                    Certificates on hold for payment stay on hold until then.
                  </span>
                </label>
                <label className="mt-2 flex items-start gap-2 text-sm text-ink">
                  <input
                    type="radio"
                    name="void-choice"
                    className="mt-1"
                    checked={voidChoice === "keep"}
                    onChange={() => setVoidChoice("keep")}
                  />
                  <span>
                    Keep them marked <strong>Paid</strong>. They will have no
                    valid invoice until one is raised manually.
                  </span>
                </label>
              </fieldset>
            ) : null}
            {voidPaidCount === 0 ? (
              <p className="mt-3 text-sm text-ink-2">
                No payments are marked paid against this invoice.
              </p>
            ) : null}

            <label className="mt-3 block text-xs font-semibold text-ink-2">
              Reason for voiding *
              <input
                className="mt-1 w-full rounded-lg border border-line px-3 py-2 text-sm font-normal"
                value={voidReason}
                maxLength={500}
                onChange={(e) => setVoidReason(e.target.value)}
              />
            </label>
            {voidError ? <p className="mt-3 text-sm text-red-600">{voidError}</p> : null}

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={voidBusy}
                onClick={() => setVoiding(null)}
                className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={voidBusy || voidPaidCount === null}
                onClick={() => void confirmVoid()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {voidBusy ? "Voiding…" : "Void Invoice"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
