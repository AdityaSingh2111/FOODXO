// src/server/orchestrators/checkout-promo-helper.ts
// Server-side promo pre-validation, atomic order-discount application, and persistent cart cleanup for checkout.
import "server-only";

import { tryClearUserCartDraft } from "@/server/domains/orders/cart-drafts.service";
import {
  applyPromoCodeToCheckoutOrder,
  computeAddressFingerprintHash,
  previewPromoCode,
} from "@/server/domains/payments/promos.service";

import type { OrderPricingBreakdown } from "@/lib/domain/pricing.engine";
import type { ReserveAndCreateOrderResult } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Validates promo eligibility BEFORE reserving stock so rejected promos never hold inventory. */
export async function precheckCheckoutPromoIfPresent(input: {
  readonly db: TypedSupabaseClient;
  readonly kitchenId: string;
  readonly promoCode?: string | undefined;
  readonly subtotalPaise: number;
  readonly addressId: string;
}): Promise<void> {
  if (!input.promoCode) return;
  await previewPromoCode(
    {
      code: input.promoCode,
      kitchenId: input.kitchenId,
      subtotalPaise: input.subtotalPaise,
      addressId: input.addressId,
    },
    { client: input.db }
  );
}

/** Atomically applies an optional promo code to a newly placed order and clears persisted cart draft state. */
export async function applyCheckoutPromoAndClearDraft(input: {
  readonly created: ReserveAndCreateOrderResult;
  readonly basePricing: OrderPricingBreakdown;
  readonly actorUserId: string;
  readonly promoCode?: string | undefined;
  readonly address: {
    readonly line1: string;
    readonly line2?: string | null | undefined;
    readonly landmark?: string | null | undefined;
    readonly locality_id: string;
    readonly pincode: string;
  };
}): Promise<{
  readonly orderResult: ReserveAndCreateOrderResult;
  readonly pricingPreview: OrderPricingBreakdown;
}> {
  if (!input.created.idempotent_replay) {
    await tryClearUserCartDraft(input.actorUserId);
  }

  if (!input.promoCode || input.created.idempotent_replay) {
    return { orderResult: input.created, pricingPreview: input.basePricing };
  }

  const addressFingerprintHash = computeAddressFingerprintHash({
    line1: input.address.line1,
    line2: input.address.line2,
    landmark: input.address.landmark,
    localityId: input.address.locality_id,
    pincode: input.address.pincode,
  });

  const applied = await applyPromoCodeToCheckoutOrder({
    orderId: input.created.order_id,
    userId: input.actorUserId,
    promoCode: input.promoCode,
    addressFingerprintHash,
  });

  return {
    orderResult: {
      ...input.created,
      discount_paise: applied.discount_paise,
      food_tax_paise: applied.food_tax_paise,
      grand_total_paise: applied.grand_total_paise,
    },
    pricingPreview: {
      ...input.basePricing,
      discountPaise: applied.discount_paise,
      foodTaxPaise: applied.food_tax_paise,
      grandTotalPaise: applied.grand_total_paise,
    },
  };
}
