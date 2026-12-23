import type { Invoice } from "../firebase/types";
import { excelBlob, headerRow, type ExcelCell, type ExcelSheet } from "../excel/xlsx";
import { hasInvoiceSnapshot } from "./invoice-html";

export type InvoiceExportRow = Invoice & { buyer_name: string };

const COLUMNS = [
  { title: "Invoice No.", width: 20 },
  { title: "Invoice Date", width: 13 },
  { title: "Financial Year", width: 11 },
  { title: "Invoice Type", width: 13 },
  { title: "Status", width: 9 },
  { title: "Buyer", width: 30 },
  { title: "Buyer GSTIN", width: 19 },
  { title: "Buyer State", width: 18 },
  { title: "Place of Supply", width: 20 },
  { title: "Description", width: 44 },
  { title: "SAC", width: 10 },
  { title: "Taxable Value (₹)", width: 15 },
  { title: "GST Rate (%)", width: 9 },
  { title: "CGST (₹)", width: 13 },
  { title: "SGST (₹)", width: 13 },
  { title: "IGST (₹)", width: 13 },
  { title: "Total GST (₹)", width: 13 },
  { title: "Invoice Total (₹)", width: 15 },
  { title: "Payment Reference", width: 22 },
  { title: "Paid On", width: 13 },
  { title: "Remark", width: 44 },
];

/** The invoice's calendar day in India ("2026-12-23"), whatever the device's time zone. */
export function invoiceDay(inv: Pick<Invoice, "issued_at" | "created_at">): string {
  return indianDay(inv.issued_at ?? inv.created_at) ?? "";
}

function indianDay(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

const text = (value: string | null | undefined): ExcelCell =>
  value ? { value, type: String, format: "@", alignVertical: "top", wrap: true } : null;

const money = (paise: number | null | undefined): ExcelCell =>
  paise === null || paise === undefined
    ? null
    : { value: paise / 100, type: Number, format: "#,##0.00", alignVertical: "top" };

const day = (value: string | null): ExcelCell =>
  value
    ? {
        value: new Date(`${value}T00:00:00Z`),
        type: Date,
        format: "dd-mm-yyyy",
        align: "left",
        alignVertical: "top",
      }
    : null;

function invoiceRow(inv: InvoiceExportRow): ExcelCell[] {
  const snapshot = hasInvoiceSnapshot(inv);
  const gst = snapshot && Boolean(inv.gst_applicable);
  const lines = inv.line_items ?? [];
  const remarks = [
    // Invoices from before GST support only have a total on record.
    snapshot ? null : "Older invoice: no GST details on record.",
    inv.place_of_supply_assumed ? "Buyer's state not on record: treated as intra-state." : null,
    inv.status === "void" ? `Void: ${inv.void_reason || "no reason recorded"}` : null,
  ].filter(Boolean);
  return [
    text(inv.invoice_number),
    day(invoiceDay(inv) || null),
    text(inv.financial_year),
    text(!snapshot ? "Older Invoice" : gst ? "Tax Invoice" : "Invoice"),
    text(inv.status.charAt(0).toUpperCase() + inv.status.slice(1)),
    text(inv.buyer_name),
    text(inv.buyer?.gstin),
    text(inv.buyer?.state),
    text(inv.place_of_supply),
    text(lines.map((l) => l.description).join("; ")),
    text([...new Set(lines.map((l) => l.sac).filter(Boolean))].join(", ")),
    money(snapshot ? inv.taxable_cents : null),
    gst
      ? { value: (inv.gst_rate_bps ?? 0) / 100, type: Number, alignVertical: "top" }
      : null,
    money(gst ? inv.cgst_cents : null),
    money(gst ? inv.sgst_cents : null),
    money(gst ? inv.igst_cents : null),
    money(gst ? inv.tax_total_cents : null),
    money(inv.amount_cents),
    text(inv.payment_reference),
    day(indianDay(inv.paid_on)),
    text(remarks.join(" ")),
  ];
}

function totalRow(invoices: InvoiceExportRow[]): ExcelCell[] {
  const bold = (value: number): ExcelCell => ({
    value: value / 100,
    type: Number,
    format: "#,##0.00",
    fontWeight: "bold",
  });
  const sum = (pick: (inv: Invoice) => number | null | undefined) =>
    bold(invoices.reduce((total, inv) => total + (pick(inv) ?? 0), 0));
  const row: ExcelCell[] = COLUMNS.map(() => null);
  row[0] = { value: "Total", type: String, fontWeight: "bold" };
  row[11] = sum((i) => (hasInvoiceSnapshot(i) ? i.taxable_cents : 0));
  row[13] = sum((i) => i.cgst_cents);
  row[14] = sum((i) => i.sgst_cents);
  row[15] = sum((i) => i.igst_cents);
  row[16] = sum((i) => i.tax_total_cents);
  row[17] = sum((i) => i.amount_cents);
  return row;
}

/**
 * Issued invoices with totals on the first sheet. Draft and void invoices are
 * listed on a second sheet, so their numbers are accounted for but never
 * counted in the totals.
 */
export function invoiceSheets(invoices: InvoiceExportRow[]): ExcelSheet[] {
  const sorted = [...invoices].sort(
    (a, b) =>
      invoiceDay(a).localeCompare(invoiceDay(b)) ||
      a.invoice_number.localeCompare(b.invoice_number, "en", { numeric: true }),
  );
  const issued = sorted.filter((i) => i.status === "sent" || i.status === "paid");
  const others = sorted.filter((i) => i.status === "draft" || i.status === "void");
  const header = headerRow(COLUMNS.map((c) => c.title));
  const widths = COLUMNS.map((c) => c.width);
  return [
    {
      name: "Issued Invoices",
      rows: [header, ...issued.map(invoiceRow), totalRow(issued)],
      widths,
    },
    ...(others.length > 0
      ? [{ name: "Draft and Void", rows: [header, ...others.map(invoiceRow)], widths }]
      : []),
  ];
}

export function invoiceWorkbook(invoices: InvoiceExportRow[]): Promise<Blob> {
  return excelBlob(invoiceSheets(invoices));
}
