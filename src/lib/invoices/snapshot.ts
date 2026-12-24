/**
 * Builds the immutable content of an invoice from billing settings, a buyer
 * and line inputs. Pure: no Firebase, no DOM, no clock (the caller passes
 * dates), so it can be unit-tested and reused for the payer's "total payable"
 * preview.
 */
import type {
  CompanySettings,
  Invoice,
  InvoiceLineItem,
  InvoiceParty,
  Organization,
  PaymentMethod,
  Profile,
} from "../firebase/types";
import { computeTax, percentToBps, type LineInput, type TaxBreakdown } from "./money";
import { sanitizeInvoicePrefix } from "./numbering";
import { determineSupply, isValidGstin, resolveStateCode, stateNameForCode } from "./states";
import { amountInWordsInr } from "./words";

export const DEFAULT_SAC_CODE = "999293";
export const DEFAULT_GST_RATE_BPS = 1800;

export type BillingConfig = {
  supplier: InvoiceParty;
  gstApplicable: boolean;
  gstRateBps: number;
  sacCode: string;
  prefix: string;
};

export type BuyerInput = {
  kind: "organization" | "individual";
  name: string;
  address?: string | null;
  gstin?: string | null;
  state?: string | null;
  email?: string | null;
};

function joinAddress(parts: Array<string | null | undefined>): string | null {
  const text = parts
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(", ");
  return text || null;
}

/**
 * Billing configuration from the provider's own organization record (name,
 * GSTIN, address, state — General Setting) and company settings (PAN, SAC,
 * rate, prefix, GST on/off — Invoice & GST).
 *
 * When "GST applicable" was never saved it defaults to whether a GSTIN is on
 * record, so a provider without a GSTIN keeps issuing plain invoices.
 */
export function billingConfigFrom(
  org: Pick<Organization, "name" | "gst_number" | "address" | "city" | "state" | "pin_code" | "contact_email"> | null,
  settings: Partial<CompanySettings> | null,
): BillingConfig {
  const gstin = org?.gst_number?.trim().toUpperCase() || null;
  const stateCode = resolveStateCode({
    stateCode: settings?.invoice_state_code,
    gstin,
    state: org?.state,
  });
  const rate = percentToBps(settings?.invoice_gst_rate_percent ?? null);
  return {
    supplier: {
      name: org?.name?.trim() || settings?.letterhead_company_name?.trim() || "",
      address: joinAddress([org?.address, org?.city, org?.pin_code]),
      gstin,
      pan: settings?.invoice_pan?.trim().toUpperCase() || null,
      state: org?.state?.trim() || stateNameForCode(stateCode),
      state_code: stateCode,
      email: org?.contact_email?.trim() || null,
    },
    gstApplicable: settings?.invoice_gst_applicable ?? Boolean(gstin),
    gstRateBps: rate ?? DEFAULT_GST_RATE_BPS,
    sacCode: settings?.invoice_sac_code?.trim() || DEFAULT_SAC_CODE,
    prefix: sanitizeInvoicePrefix(settings?.invoice_prefix),
  };
}

export function organizationBuyer(
  org: Pick<Organization, "name" | "gst_number" | "address" | "city" | "state" | "pin_code" | "contact_email">,
): BuyerInput {
  return {
    kind: "organization",
    name: org.name,
    address: joinAddress([org.address, org.city, org.pin_code]),
    gstin: org.gst_number,
    state: org.state,
    email: org.contact_email,
  };
}

export function individualBuyer(
  person: Pick<Profile, "full_name" | "email" | "address" | "city" | "state" | "pin_code">,
): BuyerInput {
  return {
    kind: "individual",
    name: person.full_name?.trim() || person.email || "Learner",
    address: joinAddress([person.address, person.city, person.pin_code]),
    gstin: null,
    state: person.state,
    email: person.email,
  };
}

/** Problems that must be fixed in Company Settings before a tax invoice is issued. */
export function billingConfigProblems(config: BillingConfig): string[] {
  const problems: string[] = [];
  if (!config.supplier.name.trim()) problems.push("Company legal name is missing.");
  if (config.gstApplicable) {
    if (!isValidGstin(config.supplier.gstin)) {
      problems.push("A valid GSTIN is required when GST is applicable.");
    }
    if (!config.supplier.state_code) {
      problems.push("Company state (or GST state code) is required when GST is applicable.");
    }
    if (!config.sacCode.trim()) problems.push("SAC code is required when GST is applicable.");
    if (!(config.gstRateBps > 0)) problems.push("GST rate must be above 0% when GST is applicable.");
  }
  return problems;
}

export function buildBuyerParty(buyer: BuyerInput): InvoiceParty {
  const gstin = buyer.gstin?.trim().toUpperCase() || null;
  const stateCode = resolveStateCode({ gstin, state: buyer.state });
  return {
    name: buyer.name.trim() || (buyer.kind === "organization" ? "Organization" : "Learner"),
    address: buyer.address?.trim() || null,
    gstin,
    pan: null,
    state: buyer.state?.trim() || stateNameForCode(stateCode),
    state_code: stateCode,
    email: buyer.email?.trim() || null,
  };
}

export type InvoiceTotals = TaxBreakdown & {
  placeOfSupply: string | null;
  placeOfSupplyAssumed: boolean;
};

/** Tax and total for a taxable value billed to a buyer. Used on payer pages too. */
export function computeInvoiceTotals(
  config: BillingConfig,
  buyer: Pick<BuyerInput, "gstin" | "state">,
  taxableCents: number,
): InvoiceTotals {
  const supply = determineSupply({
    supplierStateCode: config.supplier.state_code,
    supplierState: config.supplier.state,
    buyerGstin: buyer.gstin,
    buyerState: buyer.state,
  });
  const tax = computeTax({
    taxableCents,
    gstApplicable: config.gstApplicable,
    gstRateBps: config.gstRateBps,
    intraState: supply.intraState,
  });
  return {
    ...tax,
    placeOfSupply: tax.taxType === "none" ? null : supply.placeOfSupply,
    placeOfSupplyAssumed: tax.taxType !== "none" && supply.assumed,
  };
}

export type InvoiceSnapshot = Pick<
  Invoice,
  | "invoice_kind"
  | "supplier"
  | "buyer"
  | "buyer_kind"
  | "place_of_supply"
  | "place_of_supply_assumed"
  | "line_items"
  | "gst_applicable"
  | "gst_rate_bps"
  | "tax_type"
  | "taxable_cents"
  | "cgst_cents"
  | "sgst_cents"
  | "igst_cents"
  | "tax_total_cents"
  | "amount_cents"
  | "amount_in_words"
  | "payment_reference"
  | "payment_method"
  | "paid_on"
  | "currency"
>;

export function buildInvoiceSnapshot(input: {
  config: BillingConfig;
  buyer: BuyerInput;
  lines: LineInput[];
  paymentReference?: string | null;
  paymentMethod?: PaymentMethod | null;
  paidOn?: string | null;
}): InvoiceSnapshot {
  const { config } = input;
  const lineItems: InvoiceLineItem[] = input.lines.map((line) => {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      throw new Error("Invoice line quantity must be a positive whole number.");
    }
    if (!Number.isSafeInteger(line.rateCents) || line.rateCents < 0) {
      throw new Error("Invoice line rate must be a non-negative whole number of paise.");
    }
    return {
      description: line.description.trim().slice(0, 500) || "Training",
      sac: config.gstApplicable ? config.sacCode.trim() || null : null,
      quantity: line.quantity,
      rate_cents: line.rateCents,
      taxable_cents: line.quantity * line.rateCents,
    };
  });
  if (lineItems.length === 0) throw new Error("An invoice needs at least one line item.");
  const taxable = lineItems.reduce((sum, l) => sum + l.taxable_cents, 0);
  const totals = computeInvoiceTotals(config, input.buyer, taxable);
  const gst = totals.taxType !== "none";

  return {
    invoice_kind: gst ? "tax_invoice" : "invoice",
    supplier: gst
      ? config.supplier
      : { ...config.supplier, gstin: null, state_code: config.supplier.state_code },
    buyer: buildBuyerParty(input.buyer),
    buyer_kind: input.buyer.kind,
    place_of_supply: totals.placeOfSupply,
    place_of_supply_assumed: totals.placeOfSupplyAssumed,
    line_items: lineItems,
    gst_applicable: gst,
    gst_rate_bps: totals.gstRateBps,
    tax_type: totals.taxType,
    taxable_cents: totals.taxableCents,
    cgst_cents: totals.cgstCents,
    sgst_cents: totals.sgstCents,
    igst_cents: totals.igstCents,
    tax_total_cents: totals.taxTotalCents,
    amount_cents: totals.totalCents,
    amount_in_words: amountInWordsInr(totals.totalCents),
    payment_reference: input.paymentReference?.trim() || null,
    payment_method: input.paymentMethod ?? null,
    paid_on: input.paidOn ?? null,
    currency: "INR",
  };
}

/** "ISO 9001 Internal Auditor — TRN-20260713-A1B2C3 — 13 Jul 2026". */
export function trainingLineDescription(input: {
  programmeTitle?: string | null;
  trainingCode?: string | null;
  trainingDate?: string | null;
}): string {
  const parts = [input.programmeTitle?.trim() || "Training"];
  if (input.trainingCode?.trim()) parts.push(input.trainingCode.trim());
  if (input.trainingDate) {
    const d = new Date(input.trainingDate);
    if (!Number.isNaN(d.getTime())) {
      parts.push(
        d.toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          timeZone: "Asia/Kolkata",
        }),
      );
    }
  }
  return parts.join(" — ");
}
