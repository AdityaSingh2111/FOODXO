// src/server/domains/orders/order-wallet-reversal.ts
// Releases reserved or settled wallet credits cleanly on pre-delivery order cancel, reject, or expiry.
// Lives in domain-orders using repository RPCs directly to respect domain dependency layering.
import "server-only";

import { releaseOrderWalletRpc } from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";

const WALLET_AUTO_REVERSAL_STATUSES = new Set(["cancelled", "rejected", "expired"]);

/** Releases any wallet credits applied to an order when it cancels, rejects, or expires. */
export async function runOrderWalletReversalIfApplicable(input: {
  readonly orderId: string;
  readonly toStatus: string;
}): Promise<void> {
  if (!WALLET_AUTO_REVERSAL_STATUSES.has(input.toStatus)) {
    return;
  }
  const svc = createServiceRoleClient();
  try {
    await releaseOrderWalletRpc(svc, input.orderId);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message.slice(0, 300) : "Unknown error";
    if (typeof process !== "undefined" && typeof process.stderr?.write === "function") {
      process.stderr.write(
        `${JSON.stringify({
          level: "error",
          event: "order_wallet_reversal_failed",
          orderId: input.orderId,
          toStatus: input.toStatus,
          error: message,
        })}\n`
      );
    }
  }
}
