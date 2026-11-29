// scripts/seed-dev-subscriptions.d.mts
// Type declaration for idempotent demo tiffin subscription seeding helper.
import type { Database } from "../src/server/data/database.types";
import type { SupabaseClient } from "@supabase/supabase-js";

export const DEMO_ACTIVE_SUBSCRIPTION_NUMBER: string;

export interface SeedSubscriptionsSummary {
  readonly activeSubscriptionId: string;
  readonly subscriptionNumber: string;
}

export function ensureSampleSubscriptions(
  svc: SupabaseClient<Database, "public">,
  opts: {
    customerId: string;
    adminId: string;
    primaryKitchenId: string;
    customerAddressId: string;
  }
): Promise<SeedSubscriptionsSummary>;
