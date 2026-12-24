/** Amount in words using the Indian numbering system (lakh / crore). Pure. */

const ONES = [
  "Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight",
  "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen",
  "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = [
  "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty",
  "Ninety",
];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n];
  const tens = TENS[Math.floor(n / 10)];
  return n % 10 ? `${tens} ${ONES[n % 10]}` : tens;
}

function belowThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundreds) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest) parts.push(belowHundred(rest));
  return parts.join(" ");
}

/** 1234567 -> "Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven". */
export function integerToIndianWords(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error("Amount in words needs a non-negative whole number.");
  }
  if (value === 0) return ONES[0];
  const crore = Math.floor(value / 10_000_000);
  const lakh = Math.floor((value % 10_000_000) / 100_000);
  const thousand = Math.floor((value % 100_000) / 1000);
  const rest = value % 1000;
  const parts: string[] = [];
  // Crores can themselves run into lakhs of crores, so recurse.
  if (crore) parts.push(`${integerToIndianWords(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (rest) parts.push(belowThousand(rest));
  return parts.join(" ");
}

/** 123456750 paise -> "Rupees Twelve Lakh ... Sixty Seven and Fifty Paise Only". */
export function amountInWordsInr(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new Error("Amount in words needs a non-negative whole number of paise.");
  }
  const rupees = Math.floor(paise / 100);
  const fraction = paise % 100;
  const rupeeWords = `Rupees ${integerToIndianWords(rupees)}`;
  if (!fraction) return `${rupeeWords} Only`;
  return `${rupeeWords} and ${belowHundred(fraction)} Paise Only`;
}
