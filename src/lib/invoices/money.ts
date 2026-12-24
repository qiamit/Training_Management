/**
 * Money maths for invoices. Pure functions: no Firebase, no DOM.
 *
 * Every amount is an integer number of paise. Nothing here uses floating
 * point arithmetic on money except the single rupees-to-paise conversion of
 * what a person typed.
 *
 * ROUNDING RULE (the only one): each tax head (CGST, SGST, IGST) is computed
 * separately on the invoice's total taxable value and rounded half-up to the
 * nearest paisa. CGST and SGST are each charged at half the GST rate, so they
 * are always equal. The grand total is taxable value + tax heads and is NOT
 * rounded to the nearest rupee.
 *
 * Charges entered by staff are TAX-EXCLUSIVE: the charge is the taxable value
 * and GST is added on top.
 */

export const MAX_AMOUNT_PAISE = 10_000_000_000; // ₹10 crore, mirrors firestore.rules

/** round-half-up of numerator / denominator for non-negative integers. */
export function divideRoundHalfUp(numerator: number, denominator: number): number {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator)) {
    throw new Error("Amount is too large to calculate safely.");
  }
  if (denominator <= 0 || numerator < 0) {
    throw new Error("Invalid amount.");
  }
  return Math.floor((2 * numerator + denominator) / (2 * denominator));
}

/**
 * Parses rupees typed by a person ("1,180.50") into paise.
 * Returns null for anything that is not a non-negative amount within limits.
 */
export function parseRupeesToPaise(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).replace(/[,\s₹]/g, "");
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const paise = Math.round(Number(text) * 100);
  if (!Number.isSafeInteger(paise) || paise < 0 || paise > MAX_AMOUNT_PAISE) {
    return null;
  }
  return paise;
}

/** Percent typed by a person (18, "12.5") to basis points. Null when invalid. */
export function percentToBps(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.round(n * 100);
}

export function bpsToPercentLabel(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2).replace(/0+$/, "")}%`;
}

/** "₹1,23,456.50" — Indian digit grouping, always two decimals. */
export function formatInr(paise: number): string {
  const safe = Number.isFinite(paise) ? Math.round(paise) : 0;
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const rupees = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, "0");
  return `${sign}₹${groupIndian(rupees)}.${fraction}`;
}

/** "₹1,23,456", with paise only when there are any. */
export function formatInrShort(paise: number): string {
  return formatInr(paise).replace(/\.00$/, "");
}

export function groupIndian(rupees: number): string {
  const digits = String(Math.trunc(Math.abs(rupees)));
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

export type TaxType = "intra" | "inter" | "none";

export type TaxBreakdown = {
  taxType: TaxType;
  gstRateBps: number;
  taxableCents: number;
  cgstCents: number;
  sgstCents: number;
  igstCents: number;
  taxTotalCents: number;
  totalCents: number;
};

/**
 * Splits GST on a taxable value.
 * - gstApplicable false  -> no tax lines at all (plain invoice).
 * - intra-state          -> CGST + SGST, each at half the rate.
 * - inter-state          -> IGST at the full rate.
 */
export function computeTax(input: {
  taxableCents: number;
  gstApplicable: boolean;
  gstRateBps: number;
  intraState: boolean;
}): TaxBreakdown {
  const taxable = input.taxableCents;
  if (!Number.isSafeInteger(taxable) || taxable < 0) {
    throw new Error("Taxable value must be a non-negative whole number of paise.");
  }
  const bps = input.gstRateBps;
  if (!input.gstApplicable || bps <= 0) {
    return {
      taxType: "none",
      gstRateBps: 0,
      taxableCents: taxable,
      cgstCents: 0,
      sgstCents: 0,
      igstCents: 0,
      taxTotalCents: 0,
      totalCents: taxable,
    };
  }
  if (!Number.isInteger(bps) || bps > 10_000) {
    throw new Error("GST rate must be between 0% and 100%.");
  }
  if (input.intraState) {
    // Half the rate = bps / 2, so divide by 20,000 instead of 10,000.
    const half = divideRoundHalfUp(taxable * bps, 20_000);
    return {
      taxType: "intra",
      gstRateBps: bps,
      taxableCents: taxable,
      cgstCents: half,
      sgstCents: half,
      igstCents: 0,
      taxTotalCents: half * 2,
      totalCents: taxable + half * 2,
    };
  }
  const igst = divideRoundHalfUp(taxable * bps, 10_000);
  return {
    taxType: "inter",
    gstRateBps: bps,
    taxableCents: taxable,
    cgstCents: 0,
    sgstCents: 0,
    igstCents: igst,
    taxTotalCents: igst,
    totalCents: taxable + igst,
  };
}

export type LineInput = { description: string; quantity: number; rateCents: number };

/** One line per distinct per-person rate: quantity = number of participants. */
export function groupChargesIntoLines(
  description: string,
  chargesCents: number[],
): LineInput[] {
  const counts = new Map<number, number>();
  for (const cents of chargesCents) {
    if (!Number.isSafeInteger(cents) || cents < 0) {
      throw new Error("Charge must be a non-negative whole number of paise.");
    }
    if (cents === 0) continue;
    counts.set(cents, (counts.get(cents) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([rateCents, quantity]) => ({ description, quantity, rateCents }));
}
