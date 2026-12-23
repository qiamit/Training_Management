/** What a UPI app fills in when the payment QR is scanned. */
export type UpiPayment = {
  upiId: string;
  payeeName: string;
  amountCents: number;
  note: string;
};

/**
 * The note is the only part of the link that may be shortened. A Hindi letter
 * takes 9 characters once encoded, so a long Hindi title would make the QR too
 * dense to scan; English titles always fit their full 80 characters.
 */
function encodeNote(note: string) {
  let encoded = "";
  // By character, not UTF-16 unit: half an emoji cannot be encoded.
  for (const char of Array.from(note).slice(0, 80)) {
    const next = encoded + encodeURIComponent(char);
    if (next.length > 240) break;
    encoded = next;
  }
  return encoded || encodeURIComponent("Training payment");
}

/** The UPI deep link that the payment QR encodes. */
export function upiPaymentUri({ upiId, payeeName, amountCents, note }: UpiPayment) {
  const pa = encodeURIComponent(upiId.trim());
  const pn = encodeURIComponent(payeeName);
  const am = (amountCents / 100).toFixed(2);
  const tn = encodeNote(note);
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}
