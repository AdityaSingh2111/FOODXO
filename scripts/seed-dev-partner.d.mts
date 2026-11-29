// scripts/seed-dev-partner.d.mts
// Type declaration for partner application & Today IST daily prep demo fixture helper.
import type { Database } from "../src/server/data/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

export const DEMO_PARTNER_APPLICANT_EMAIL: string;
export const DEMO_TODAY_SUB_NUMBER: string;
export const DEMO_TODAY_SKIP_SUB_NUMBER: string;

export function ensureSamplePartnerAndPrepFixtures(
  svc: SupabaseClient<Database, "public">,
  opts: {
    customerId: string;
    adminId: string;
    primaryLocalityId: string;
    primaryKitchenId: string;
    customerAddressId: string;
  }
): Promise<void>;
