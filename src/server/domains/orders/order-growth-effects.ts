// src/server/domains/orders/order-growth-effects.ts
// Non-blocking order lifecycle growth hooks: release promo redemptions on cancellation and unlock referral rewards on delivery.
import "server-only";

import { releaseOrderPromoRpcRepo } from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { qualifyAndRewardReferralForOrder } from "@/server/domains/identity/referrals.service";
import { runOrderWalletReversalIfApplicable } from "@/server/domains/orders/order-wallet-reversal";

import type { Enums } from "@/server/data/database.types";

/** Executes idempotent non-blocking promo-release, wallet credit auto-reversal, and referral-reward side effects. */
export async function runOrderLifecycleGrowthEffects(input: {
  readonly orderId: string;
  readonly toStatus: Enums<"order_status">;
}): Promise<void> {
  if (
    input.toStatus === "cancelled" ||
    input.toStatus === "rejected" ||
    input.toStatus === "expired"
  ) {
    const svc = createServiceRoleClient();
    await Promise.all([
      releaseOrderPromoRpcRepo(svc, input.orderId).catch(() => false),
      runOrderWalletReversalIfApplicable({ orderId: input.orderId, toStatus: input.toStatus }),
    ]);
    return;
  }

  if (input.toStatus === "delivered" || input.toStatus === "completed") {
    await qualifyAndRewardReferralForOrder(input.orderId).catch(() => ({ rewarded: false }));
  }
}
