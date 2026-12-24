import { describe, expect, it } from "vitest";
import {
  computeTax,
  formatInr,
  groupChargesIntoLines,
  parseRupeesToPaise,
} from "@/lib/invoices/money";
import {
  financialYearOf,
  formatInvoiceNumber,
  payerKeyFor,
  trainingInvoiceDocId,
} from "@/lib/invoices/numbering";
import {
  billingConfigFrom,
  billingConfigProblems,
  buildInvoiceSnapshot,
  computeInvoiceTotals,
} from "@/lib/invoices/snapshot";
import { amountInWordsInr } from "@/lib/invoices/words";

const DELHI_GSTIN = "07ABCDE1234F1Z5";
const config = billingConfigFrom(
  {
    name: "Test Provider",
    gst_number: DELHI_GSTIN,
    address: "1 Test Road",
    city: "New Delhi",
    state: "Delhi",
    pin_code: "110001",
    contact_email: null,
  },
  { invoice_gst_rate_percent: 18 },
);

describe("GST", () => {
  it("adds equal CGST and SGST inside the state", () => {
    expect(
      computeTax({ taxableCents: 1_000_000, gstApplicable: true, gstRateBps: 1800, intraState: true }),
    ).toMatchObject({ cgstCents: 90_000, sgstCents: 90_000, igstCents: 0, totalCents: 1_180_000 });
  });

  it("adds only IGST to another state", () => {
    expect(
      computeTax({ taxableCents: 1_000_000, gstApplicable: true, gstRateBps: 1800, intraState: false }),
    ).toMatchObject({ cgstCents: 0, sgstCents: 0, igstCents: 180_000, totalCents: 1_180_000 });
  });

  it("rounds each tax head half up to the paisa", () => {
    // 9% of ₹0.50 = 4.5 paise; 18% of ₹0.33 = 5.94 paise.
    expect(
      computeTax({ taxableCents: 50, gstApplicable: true, gstRateBps: 1800, intraState: true }),
    ).toMatchObject({ cgstCents: 5, sgstCents: 5, totalCents: 60 });
    expect(
      computeTax({ taxableCents: 33, gstApplicable: true, gstRateBps: 1800, intraState: false }),
    ).toMatchObject({ igstCents: 6, totalCents: 39 });
  });

  it("adds nothing when GST is off", () => {
    expect(
      computeTax({ taxableCents: 99_999, gstApplicable: false, gstRateBps: 1800, intraState: true }),
    ).toMatchObject({ taxType: "none", taxTotalCents: 0, totalCents: 99_999 });
  });

  it("uses the buyer's GSTIN, then the state name, to pick the tax", () => {
    const total = (buyer: { gstin?: string; state?: string }) =>
      computeInvoiceTotals(config, buyer, 100_000);
    expect(total({ state: "Delhi" }).taxType).toBe("intra");
    expect(total({ state: "Maharashtra" }).taxType).toBe("inter");
    expect(total({ gstin: "27ABCDE1234F1Z5", state: "Delhi" }).taxType).toBe("inter");
    expect(total({})).toMatchObject({ taxType: "intra", placeOfSupplyAssumed: true });
  });

  it("blocks tax invoices without a valid GSTIN", () => {
    expect(billingConfigProblems(config)).toEqual([]);
    expect(
      billingConfigProblems({ ...config, supplier: { ...config.supplier, gstin: "123" } }),
    ).toHaveLength(1);
  });
});

describe("invoice", () => {
  it("adds up its lines, tax and words", () => {
    const invoice = buildInvoiceSnapshot({
      config,
      buyer: { kind: "organization", name: "Buyer", state: "Delhi" },
      lines: groupChargesIntoLines("Course", [500_000, 500_000, 250_000, 0]),
    });
    expect(invoice.line_items).toMatchObject([
      { quantity: 2, rate_cents: 500_000, taxable_cents: 1_000_000 },
      { quantity: 1, rate_cents: 250_000, taxable_cents: 250_000 },
    ]);
    expect(invoice).toMatchObject({
      invoice_kind: "tax_invoice",
      taxable_cents: 1_250_000,
      tax_total_cents: 225_000,
      amount_cents: 1_475_000,
      amount_in_words: "Rupees Fourteen Thousand Seven Hundred Fifty Only",
    });
  });

  it("starts a new financial year on 1 April, India time", () => {
    expect(financialYearOf(new Date("2027-03-31T18:29:59Z")).key).toBe("2026-27");
    expect(financialYearOf(new Date("2027-03-31T18:30:00Z")).key).toBe("2027-28");
  });

  it("keeps the number within the 16 characters GST allows", () => {
    const fy = financialYearOf(new Date("2026-12-23T00:00:00Z"));
    expect(formatInvoiceNumber("QI", fy, 7)).toBe("QI/26-27/0007");
    expect(formatInvoiceNumber("ABCDE", fy, 9999)).toHaveLength(16);
    expect(() => formatInvoiceNumber("ABCDE", fy, 10_000)).toThrow(/longer/);
  });

  it("has one id per training and payer", () => {
    expect(payerKeyFor({ orgId: "o1", userId: "u1" })).toBe("org-o1");
    expect(trainingInvoiceDocId("t1", "org-o1")).toBe("t1_org-o1");
    expect(trainingInvoiceDocId("t1", "org-o1", 2)).toBe("t1_org-o1_r2");
  });
});

describe("amounts typed and shown", () => {
  it("reads rupees into paise", () => {
    expect(parseRupeesToPaise("₹1,180.50")).toBe(118_050);
    expect(parseRupeesToPaise("0.29")).toBe(29);
    for (const bad of ["", "-5", "abc", "1.2.3", "99999999999"]) {
      expect(parseRupeesToPaise(bad)).toBeNull();
    }
  });

  it("writes them the Indian way", () => {
    expect(formatInr(12_345_650)).toBe("₹1,23,456.50");
    expect(amountInWordsInr(12_345_650)).toBe(
      "Rupees One Lakh Twenty Three Thousand Four Hundred Fifty Six and Fifty Paise Only",
    );
  });
});
