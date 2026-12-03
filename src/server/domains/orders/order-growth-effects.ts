// src/server/domains/orders/order-growth-effects.ts
// Non-blocking order lifecycle growth hooks: release promo redemptions on cancellation and unlock referral rewards on delivery.
import "server-only";

import { releaseOrderPromoRpcRepo } from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { qualifyAndRewardReferralForOrder } from "@/server/domains/identity/referrals.service";

import type { Enums } from "@/server/data/database.types";

/** Executes idempotent non-blocking promo-release and referral-reward side effects after order transitions. */
export async function runOrderLifecycleGrowthEffects(input: {
  readonly orderId: string;
  readonly toStatus: Enums<"order_status">;
}): Promise<void> {
  if (
    input.toStatus === "cancelled" ||
    input.toStatus === "rejected" ||
    input.toStatus === "expired"
  ) {
    await releaseOrderPromoRpcRepo(createServiceRoleClient(), input.orderId).catch(() => false);
    return;
  }

  if (input.toStatus === "delivered" || input.toStatus === "completed") {
    await qualifyAndRewardReferralForOrder(input.orderId).catch(() => ({ rewarded: false }));
  }
}
