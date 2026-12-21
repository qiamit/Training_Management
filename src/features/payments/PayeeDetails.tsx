export type PlatformBankDetails = {
  bank_name: string | null;
  bank_account_name: string | null;
  bank_account_number: string | null;
  bank_ifsc: string | null;
  bank_branch: string | null;
  bank_upi_id: string | null;
  company_name: string | null;
};

function hasBankDetails(bank: PlatformBankDetails | null): boolean {
  return Boolean(bank?.bank_name || bank?.bank_account_number || bank?.bank_upi_id);
}

function upiQrUrl(bank: PlatformBankDetails, amountCents: number, note: string) {
  const upi = bank.bank_upi_id?.trim();
  if (!upi) return null;
  const pn = encodeURIComponent(
    bank.bank_account_name?.trim() || bank.company_name?.trim() || "Quality International",
  );
  const am = (amountCents / 100).toFixed(2);
  const tn = encodeURIComponent(note.slice(0, 80) || "Training payment");
  const data = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
  return `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(data)}`;
}

/** The provider's bank account and UPI QR for the amount to pay. */
export function PayeeDetails({
  bank,
  amountCents,
  note,
}: {
  bank: PlatformBankDetails | null;
  amountCents: number;
  note: string;
}) {
  if (!bank || !hasBankDetails(bank)) {
    return (
      <p className="text-sm text-ink-2">
        Bank details are not configured yet. Please contact Quality
        International.
      </p>
    );
  }
  const qr = upiQrUrl(bank, amountCents, note);
  return (
    <div className="grid gap-4 sm:grid-cols-2 sm:items-stretch">
      <div className="rounded-xl border border-line p-4">
        <h3 className="text-sm font-semibold text-ink">
          Bank Details for Payment
        </h3>
        <dl className="mt-3 grid gap-2 text-sm">
          <div>
            <dt className="text-xs text-ink-2">Account Name</dt>
            <dd>{bank.bank_account_name || bank.company_name || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-2">Account Number</dt>
            <dd>{bank.bank_account_number || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-2">IFSC Code</dt>
            <dd>{bank.bank_ifsc || "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-2">Bank & Branch</dt>
            <dd>{[bank.bank_name, bank.bank_branch].filter(Boolean).join(", ") || "—"}</dd>
          </div>
        </dl>
      </div>
      <div className="flex flex-col items-center justify-center rounded-xl border border-line bg-white p-4 text-center">
        {qr ? (
          <img
            src={qr}
            alt="UPI payment QR code"
            className="h-44 w-44 rounded-lg border border-line bg-white p-2"
          />
        ) : (
          <p className="max-w-[11rem] py-10 text-sm text-ink-2">
            UPI ID missing — QR not available.
          </p>
        )}
        {bank.bank_upi_id ? (
          <p className="mt-2 text-sm font-bold text-ink">UPI: {bank.bank_upi_id}</p>
        ) : null}
      </div>
    </div>
  );
}
