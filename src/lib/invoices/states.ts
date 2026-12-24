/** GST state codes and intra/inter-state determination. Pure. */

export const GST_STATES: ReadonlyArray<{ code: string; name: string; aliases?: string[] }> = [
  { code: "01", name: "Jammu and Kashmir", aliases: ["jammu & kashmir", "j&k", "jk"] },
  { code: "02", name: "Himachal Pradesh", aliases: ["hp"] },
  { code: "03", name: "Punjab" },
  { code: "04", name: "Chandigarh" },
  { code: "05", name: "Uttarakhand", aliases: ["uttaranchal"] },
  { code: "06", name: "Haryana" },
  { code: "07", name: "Delhi", aliases: ["new delhi", "nct of delhi", "delhi ncr"] },
  { code: "08", name: "Rajasthan" },
  { code: "09", name: "Uttar Pradesh", aliases: ["up"] },
  { code: "10", name: "Bihar" },
  { code: "11", name: "Sikkim" },
  { code: "12", name: "Arunachal Pradesh" },
  { code: "13", name: "Nagaland" },
  { code: "14", name: "Manipur" },
  { code: "15", name: "Mizoram" },
  { code: "16", name: "Tripura" },
  { code: "17", name: "Meghalaya" },
  { code: "18", name: "Assam" },
  { code: "19", name: "West Bengal", aliases: ["wb"] },
  { code: "20", name: "Jharkhand" },
  { code: "21", name: "Odisha", aliases: ["orissa"] },
  { code: "22", name: "Chhattisgarh", aliases: ["chattisgarh"] },
  { code: "23", name: "Madhya Pradesh", aliases: ["mp"] },
  { code: "24", name: "Gujarat" },
  {
    code: "26",
    name: "Dadra and Nagar Haveli and Daman and Diu",
    aliases: ["dadra and nagar haveli", "daman and diu", "daman & diu"],
  },
  { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" },
  { code: "30", name: "Goa" },
  { code: "31", name: "Lakshadweep" },
  { code: "32", name: "Kerala" },
  { code: "33", name: "Tamil Nadu", aliases: ["tamilnadu", "tn"] },
  { code: "34", name: "Puducherry", aliases: ["pondicherry"] },
  {
    code: "35",
    name: "Andaman and Nicobar Islands",
    aliases: ["andaman and nicobar", "andaman & nicobar islands", "andaman & nicobar"],
  },
  { code: "36", name: "Telangana" },
  { code: "37", name: "Andhra Pradesh", aliases: ["ap"] },
  { code: "38", name: "Ladakh" },
  { code: "97", name: "Other Territory" },
];

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function isValidGstin(value: string | null | undefined): boolean {
  return GSTIN_PATTERN.test((value ?? "").trim().toUpperCase());
}

export function isValidPan(value: string | null | undefined): boolean {
  return PAN_PATTERN.test((value ?? "").trim().toUpperCase());
}

export function stateNameForCode(code: string | null | undefined): string | null {
  const found = GST_STATES.find((s) => s.code === (code ?? "").trim());
  return found ? found.name : null;
}

export function stateCodeForName(name: string | null | undefined): string | null {
  if (!name) return null;
  const key = normalize(name).replace(/&/g, "and");
  const found = GST_STATES.find(
    (s) =>
      normalize(s.name) === key ||
      (s.aliases ?? []).some((a) => normalize(a).replace(/&/g, "and") === key),
  );
  return found ? found.code : null;
}

/** State code from a valid GSTIN first, then from the state name. */
export function resolveStateCode(input: {
  gstin?: string | null;
  state?: string | null;
  stateCode?: string | null;
}): string | null {
  const explicit = (input.stateCode ?? "").trim();
  if (/^[0-9]{2}$/.test(explicit) && stateNameForCode(explicit)) return explicit;
  if (isValidGstin(input.gstin)) {
    const code = (input.gstin ?? "").trim().slice(0, 2);
    if (stateNameForCode(code)) return code;
  }
  return stateCodeForName(input.state);
}

export type SupplyDetermination = {
  intraState: boolean;
  /** True when the buyer's state could not be determined and intra-state was assumed. */
  assumed: boolean;
  /** e.g. "07 - Delhi". */
  placeOfSupply: string | null;
  buyerStateCode: string | null;
};

/**
 * Intra-state when supplier and buyer states match, inter-state otherwise.
 * If the buyer's state is unknown or unrecognised the supply is treated as intra-state
 * (place of supply = supplier's state) and `assumed` is set.
 */
export function determineSupply(input: {
  supplierStateCode: string | null;
  supplierState: string | null;
  buyerGstin?: string | null;
  buyerState?: string | null;
}): SupplyDetermination {
  const supplierCode =
    resolveStateCode({ stateCode: input.supplierStateCode, state: input.supplierState });
  const buyerCode = resolveStateCode({ gstin: input.buyerGstin, state: input.buyerState });
  const label = (code: string | null, fallback: string | null) => {
    if (code) return `${code} - ${stateNameForCode(code)}`;
    return fallback?.trim() || null;
  };

  if (supplierCode && buyerCode) {
    return {
      intraState: supplierCode === buyerCode,
      assumed: false,
      placeOfSupply: label(buyerCode, null),
      buyerStateCode: buyerCode,
    };
  }
  // A state name we do not recognise still counts when it is literally the
  // supplier's own state name.
  const buyerName = input.buyerState?.trim();
  const supplierName = input.supplierState?.trim();
  if (buyerName && supplierName && normalize(buyerName) === normalize(supplierName)) {
    return {
      intraState: true,
      assumed: false,
      placeOfSupply: label(supplierCode, supplierName),
      buyerStateCode: supplierCode,
    };
  }
  // Buyer state missing or unrecognised: assume intra-state and say so.
  return {
    intraState: true,
    assumed: true,
    placeOfSupply: label(supplierCode, supplierName ?? null),
    buyerStateCode: null,
  };
}
