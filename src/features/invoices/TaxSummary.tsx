import { bpsToPercentLabel, formatInr } from "@/lib/invoices/money";
import type { InvoiceTotals } from "@/lib/invoices/snapshot";

/** Charges → GST → total payable, as a small definition list. */
export function TaxSummary({
  totals,
  className = "",
}: {
  totals: InvoiceTotals;
  className?: string;
}) {
  const row = (label: string, value: string, strong = false) => (
    <div
      className={`flex justify-between gap-4 ${
        strong ? "border-t border-line pt-1.5 font-semibold text-ink" : "text-ink-2"
      }`}
    >
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
  return (
    <dl className={`space-y-1 text-sm ${className}`}>
      {row(
        totals.taxType === "none" ? "Training charges" : "Training charges (taxable value)",
        formatInr(totals.taxableCents),
      )}
      {totals.taxType === "intra" ? (
        <>
          {row(`CGST @ ${bpsToPercentLabel(totals.gstRateBps / 2)}`, formatInr(totals.cgstCents))}
          {row(`SGST @ ${bpsToPercentLabel(totals.gstRateBps / 2)}`, formatInr(totals.sgstCents))}
        </>
      ) : null}
      {totals.taxType === "inter"
        ? row(`IGST @ ${bpsToPercentLabel(totals.gstRateBps)}`, formatInr(totals.igstCents))
        : null}
      {row("Total payable", formatInr(totals.totalCents), true)}
    </dl>
  );
}
