/** Invoice numbering per Indian financial year. Pure functions. */

const IST_OFFSET_MINUTES = 330;

export type FinancialYear = {
  /** Calendar year in which the financial year starts (1 April). */
  startYear: number;
  /** Used in the invoice number, e.g. "26-27". */
  label: string;
  /** Used for the counter document and reports, e.g. "2026-27". */
  key: string;
};

/**
 * Financial year (1 April – 31 March) of an instant, judged in India time so
 * an invoice raised at 00:10 IST on 1 April belongs to the new year.
 */
export function financialYearOf(date: Date): FinancialYear {
  const ms = date.getTime();
  if (Number.isNaN(ms)) throw new Error("Invalid invoice date.");
  const ist = new Date(ms + IST_OFFSET_MINUTES * 60_000);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth(); // 0 = January
  const startYear = month >= 3 ? year : year - 1;
  const yy = (n: number) => String(n % 100).padStart(2, "0");
  return {
    startYear,
    label: `${yy(startYear)}-${yy(startYear + 1)}`,
    key: `${startYear}-${yy(startYear + 1)}`,
  };
}

export const DEFAULT_INVOICE_PREFIX = "QI";
/** Rule 46(b) of the CGST Rules caps a tax invoice number at 16 characters. */
export const GST_INVOICE_NUMBER_MAX_LENGTH = 16;

/**
 * Longest prefix that keeps "<prefix>/26-27/0001" within the 16 characters
 * GST allows (11 characters are taken by "/26-27/0001").
 */
export const INVOICE_PREFIX_MAX_LENGTH = 5;

/** Upper-case letters, digits and hyphens only; falls back to the default. */
export function sanitizeInvoicePrefix(raw: string | null | undefined): string {
  const cleaned = (raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, INVOICE_PREFIX_MAX_LENGTH);
  return cleaned || DEFAULT_INVOICE_PREFIX;
}

/** "QI/26-27/0001". Throws if the number would exceed the GST length limit. */
export function formatInvoiceNumber(
  prefix: string | null | undefined,
  fy: FinancialYear,
  sequence: number,
): string {
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error("Invoice sequence must be a positive whole number.");
  }
  const number = `${sanitizeInvoicePrefix(prefix)}/${fy.label}/${String(sequence).padStart(4, "0")}`;
  if (number.length > GST_INVOICE_NUMBER_MAX_LENGTH) {
    throw new Error(
      `Invoice number ${number} is longer than the ${GST_INVOICE_NUMBER_MAX_LENGTH} characters GST allows. Use a shorter invoice prefix in Company Setting → Invoice & GST.`,
    );
  }
  return number;
}

export function invoiceCounterId(fy: FinancialYear): string {
  return `invoice_${fy.key}`;
}

/** Deterministic invoice document id: one invoice per training per payer. */
export function trainingInvoiceDocId(
  trainingRequestId: string,
  payerKey: string,
  revision = 1,
): string {
  const base = `${trainingRequestId}_${payerKey}`;
  return revision <= 1 ? base : `${base}_r${revision}`;
}

export function payerKeyFor(input: {
  orgId?: string | null;
  userId?: string | null;
}): string | null {
  if (input.orgId) return `org-${input.orgId}`;
  if (input.userId) return `user-${input.userId}`;
  return null;
}
