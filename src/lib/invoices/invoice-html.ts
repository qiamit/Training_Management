/**
 * Renders an invoice as a standalone A4 HTML document. Pure string building
 * (no DOM), so the same output is shown in the viewer's iframe and printed
 * from it — the print stylesheet lives inside this document and cannot leak
 * into the dashboard.
 */
import type { Invoice, InvoiceParty } from "../firebase/types";
import { bpsToPercentLabel, formatInr } from "./money";
import { amountInWordsInr } from "./words";

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function multiline(value: string | null | undefined): string {
  return esc(value ?? "").replace(/\r?\n/g, "<br>");
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return esc(value);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

/** True when the invoice carries the GST-era snapshot (not a legacy record). */
export function hasInvoiceSnapshot(invoice: Invoice): boolean {
  return Boolean(invoice.supplier && invoice.line_items && invoice.line_items.length > 0);
}

export function isTaxInvoice(invoice: Invoice): boolean {
  return hasInvoiceSnapshot(invoice) && invoice.gst_applicable === true;
}

export function invoiceTitle(invoice: Invoice): string {
  return isTaxInvoice(invoice) ? "Tax Invoice" : "Invoice";
}

export type InvoiceRenderFallback = {
  /** Used only for legacy invoices that have no stored supplier / buyer. */
  supplierName?: string | null;
  buyerName?: string | null;
};

function partyBlock(heading: string, party: InvoiceParty | null, showTaxIds: boolean): string {
  if (!party) return "";
  const rows: string[] = [];
  if (party.address) rows.push(`<div>${multiline(party.address)}</div>`);
  if (party.state || party.state_code) {
    rows.push(
      `<div>State: ${esc(party.state ?? "—")}${
        showTaxIds && party.state_code ? ` (Code ${esc(party.state_code)})` : ""
      }</div>`,
    );
  }
  if (showTaxIds && party.gstin) rows.push(`<div>GSTIN: <strong>${esc(party.gstin)}</strong></div>`);
  if (showTaxIds && !party.gstin && heading !== "Supplier") rows.push("<div>GSTIN: Unregistered</div>");
  if (party.pan) rows.push(`<div>PAN: ${esc(party.pan)}</div>`);
  if (party.email) rows.push(`<div>${esc(party.email)}</div>`);
  return `<div class="party"><div class="label">${esc(heading)}</div><div class="name">${esc(
    party.name,
  )}</div>${rows.join("")}</div>`;
}

export function renderInvoiceHtml(
  invoice: Invoice,
  fallback: InvoiceRenderFallback = {},
): string {
  const snapshot = hasInvoiceSnapshot(invoice);
  const gst = isTaxInvoice(invoice);
  const title = invoiceTitle(invoice);
  const isVoid = invoice.status === "void";

  const supplier: InvoiceParty | null = snapshot
    ? (invoice.supplier ?? null)
    : fallback.supplierName
      ? { name: fallback.supplierName, address: null, gstin: null, pan: null, state: null, state_code: null, email: null }
      : null;
  const buyer: InvoiceParty | null = snapshot
    ? (invoice.buyer ?? null)
    : fallback.buyerName
      ? { name: fallback.buyerName, address: null, gstin: null, pan: null, state: null, state_code: null, email: null }
      : null;

  const lines = snapshot
    ? (invoice.line_items ?? [])
    : [
        {
          description: invoice.notes?.trim() || "Training services",
          sac: null,
          quantity: 1,
          rate_cents: invoice.amount_cents,
          taxable_cents: invoice.amount_cents,
        },
      ];
  const taxable = snapshot ? (invoice.taxable_cents ?? invoice.amount_cents) : invoice.amount_cents;
  const total = invoice.amount_cents;
  const rateBps = invoice.gst_rate_bps ?? 0;
  const words = invoice.amount_in_words || amountInWordsInr(Math.max(0, Math.round(total)));

  const lineRows = lines
    .map(
      (line, index) => `<tr>
        <td class="c">${index + 1}</td>
        <td>${esc(line.description)}</td>
        ${gst ? `<td class="c">${esc(line.sac ?? "—")}</td>` : ""}
        <td class="c">${esc(line.quantity)}</td>
        <td class="r">${esc(formatInr(line.rate_cents))}</td>
        <td class="r">${esc(formatInr(line.taxable_cents))}</td>
      </tr>`,
    )
    .join("");

  const totalRows: string[] = [
    `<tr><td>${gst ? "Taxable value" : "Subtotal"}</td><td class="r">${esc(formatInr(taxable))}</td></tr>`,
  ];
  if (gst && invoice.tax_type === "intra") {
    const half = bpsToPercentLabel(rateBps / 2);
    totalRows.push(
      `<tr><td>CGST @ ${esc(half)}</td><td class="r">${esc(formatInr(invoice.cgst_cents ?? 0))}</td></tr>`,
      `<tr><td>SGST @ ${esc(half)}</td><td class="r">${esc(formatInr(invoice.sgst_cents ?? 0))}</td></tr>`,
    );
  } else if (gst && invoice.tax_type === "inter") {
    totalRows.push(
      `<tr><td>IGST @ ${esc(bpsToPercentLabel(rateBps))}</td><td class="r">${esc(
        formatInr(invoice.igst_cents ?? 0),
      )}</td></tr>`,
    );
  }
  totalRows.push(
    `<tr class="grand"><td>Total</td><td class="r">${esc(formatInr(total))}</td></tr>`,
  );

  const meta: Array<[string, string]> = [
    ["Invoice No.", esc(invoice.invoice_number)],
    ["Invoice date", formatDate(invoice.issued_at ?? invoice.created_at)],
  ];
  if (gst && invoice.place_of_supply) {
    meta.push([
      "Place of supply",
      `${esc(invoice.place_of_supply)}${invoice.place_of_supply_assumed ? " *" : ""}`,
    ]);
  }
  meta.push(["Status", esc(isVoid ? "VOID" : invoice.status.toUpperCase())]);
  if (invoice.payment_reference) {
    meta.push([
      "Payment ref. (UTR)",
      `${esc(invoice.payment_reference)}${
        invoice.payment_method ? ` · ${esc(invoice.payment_method.toUpperCase())}` : ""
      }`,
    ]);
  }
  if (invoice.paid_on) meta.push(["Paid on", formatDate(invoice.paid_on)]);

  const notes: string[] = [];
  if (gst && invoice.place_of_supply_assumed) {
    notes.push("* Buyer's state was not on record; the supply is treated as intra-state.");
  }
  if (!snapshot) {
    notes.push("This invoice was issued before GST details were recorded on invoices; no tax break-up is available.");
  }
  if (isVoid) {
    notes.push(
      `This invoice has been cancelled${invoice.void_reason ? `: ${invoice.void_reason}` : "."}`,
    );
  }

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(title)} ${esc(invoice.invoice_number)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #f1f5f9; }
  body { font-family: "Helvetica Neue", Arial, sans-serif; font-size: 12px; color: #0f172a; line-height: 1.45; }
  .sheet { position: relative; width: 210mm; min-height: 297mm; margin: 12px auto; padding: 14mm; background: #fff; box-shadow: 0 1px 6px rgba(15,23,42,.15); }
  h1 { margin: 0; font-size: 22px; letter-spacing: .08em; text-transform: uppercase; }
  .head { display: flex; justify-content: space-between; gap: 16px; border-bottom: 2px solid #0f172a; padding-bottom: 10px; }
  .meta td { padding: 1px 0 1px 12px; vertical-align: top; }
  .meta td:first-child { color: #475569; padding-left: 0; white-space: nowrap; }
  .parties { display: flex; gap: 16px; margin: 14px 0; }
  .party { flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; }
  .label { font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: #64748b; }
  .name { font-size: 14px; font-weight: 700; margin: 2px 0 4px; }
  table.items { width: 100%; border-collapse: collapse; margin-top: 6px; }
  table.items th, table.items td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: top; }
  table.items th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; letter-spacing: .05em; text-align: left; }
  .c { text-align: center; } .r { text-align: right; white-space: nowrap; }
  .totals { display: flex; justify-content: space-between; gap: 16px; margin-top: 12px; }
  .words { flex: 1; }
  table.sum { border-collapse: collapse; min-width: 78mm; }
  table.sum td { padding: 4px 8px; border-bottom: 1px solid #e2e8f0; }
  table.sum tr.grand td { font-weight: 700; font-size: 14px; border-top: 2px solid #0f172a; border-bottom: 2px solid #0f172a; }
  .notes { margin-top: 14px; font-size: 11px; color: #475569; }
  .foot { margin-top: 28px; display: flex; justify-content: space-between; font-size: 11px; color: #475569; }
  .void { position: absolute; top: 38%; left: 0; right: 0; text-align: center; font-size: 110px; font-weight: 800; color: rgba(220,38,38,.16); transform: rotate(-24deg); letter-spacing: .1em; pointer-events: none; }
  @media print {
    html, body { background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .sheet { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; }
  }
</style>
</head>
<body>
<div class="sheet">
  ${isVoid ? '<div class="void">VOID</div>' : ""}
  <div class="head">
    <div>
      <h1>${esc(title)}</h1>
      ${supplier ? `<div class="name" style="margin-top:6px">${esc(supplier.name)}</div>` : ""}
    </div>
    <table class="meta">${meta
      .map(([k, v]) => `<tr><td>${esc(k)}</td><td><strong>${v}</strong></td></tr>`)
      .join("")}</table>
  </div>
  <div class="parties">
    ${partyBlock("Supplier", supplier, gst)}
    ${partyBlock("Bill to", buyer, gst)}
  </div>
  <table class="items">
    <thead><tr>
      <th class="c" style="width:8mm">#</th>
      <th>Description of service</th>
      ${gst ? '<th class="c" style="width:20mm">SAC</th>' : ""}
      <th class="c" style="width:14mm">Qty</th>
      <th class="r" style="width:30mm">Rate</th>
      <th class="r" style="width:32mm">${gst ? "Taxable value" : "Amount"}</th>
    </tr></thead>
    <tbody>${lineRows}</tbody>
  </table>
  <div class="totals">
    <div class="words">
      <div class="label">Amount in words</div>
      <div><strong>${esc(words)}</strong></div>
    </div>
    <table class="sum">${totalRows.join("")}</table>
  </div>
  ${notes.length ? `<div class="notes">${notes.map((n) => `<div>${esc(n)}</div>`).join("")}</div>` : ""}
  <div class="foot">
    <div>This is a computer-generated invoice.</div>
    <div>${supplier ? `For ${esc(supplier.name)}` : ""}<br><br><br>Authorised signatory</div>
  </div>
</div>
</body>
</html>`;
}
