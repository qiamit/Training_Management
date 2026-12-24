import { firebaseClient } from "@/lib/firebase/client";
import type { CompanySettings, Organization } from "@/lib/firebase/types";
import {
  billingConfigFrom,
  billingConfigProblems,
  type BillingConfig,
} from "./snapshot";

export type BillingSettings = {
  config: BillingConfig;
  /** Empty when invoices can be issued. */
  problems: string[];
  platformOrg: Organization | null;
  settings: CompanySettings | null;
};

/**
 * The provider's billing configuration. Readable by any signed-in user
 * (platform organization + its company_settings), so payer pages can show the
 * GST that will be added to a charge.
 */
export async function loadBillingSettings(): Promise<BillingSettings> {
  const { data: orgRows, error: orgErr } = await firebaseClient
    .from("organizations")
    .select("*")
    .eq("type", "platform");
  if (orgErr) throw new Error(orgErr.message);
  const platformOrg =
    ((orgRows ?? []) as Organization[]).sort((a, b) =>
      String(a.created_at).localeCompare(String(b.created_at)),
    )[0] ?? null;

  let settings: CompanySettings | null = null;
  if (platformOrg) {
    const { data, error } = await firebaseClient
      .from("company_settings")
      .select("*")
      .eq("org_id", platformOrg.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    settings = (data as CompanySettings | null) ?? null;
  }

  const config = billingConfigFrom(platformOrg, settings);
  return { config, problems: billingConfigProblems(config), platformOrg, settings };
}
