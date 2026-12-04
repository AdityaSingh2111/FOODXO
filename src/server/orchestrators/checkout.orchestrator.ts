// src/server/orchestrators/checkout.orchestrator.ts
// Cross-domain checkout orchestrator verifying identity, locality, kitchen, schedule cutoff,
// server-side pricing preview, and atomic stock-reserving order creation.
import "server-only";

import { z } from "zod";

import { calculateOrderPricing } from "@/lib/domain/pricing.engine";
import { AppError } from "@/lib/errors/app-error";
import { computeHaversineKm } from "@/lib/location/location-cookie";
import { isBeforeCutoff } from "@/lib/utils/time";
import { idempotencyKeySchema, promoCodeStringSchema, uuidSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  getScheduleWithItems,
  reserveAndCreateOrder,
  withServerIdempotency,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { listCurrentUserAddresses } from "@/server/domains/identity/identity.service";
import {
  getApprovedKitchenById,
  listActiveKitchensByLocality,
} from "@/server/domains/kitchens/kitchens.service";
import { assertKitchenNotOnVacationDate } from "@/server/domains/kitchens/vacations.service";
import { getEffectiveRuntimeConfig } from "@/server/domains/operations/operations.service";
import {
  applyCheckoutPromoAndClearDraft,
  precheckCheckoutPromoIfPresent,
} from "@/server/orchestrators/checkout-promo-helper";
import { finalizeCheckoutWalletAndNotifications } from "@/server/orchestrators/checkout-wallet-helper";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { OrderPricingBreakdown } from "@/lib/domain/pricing.engine";
import type { ReserveAndCreateOrderResult } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export const placeManualUpiOrderSchema = z.object({
  addressId: uuidSchema,
  kitchenId: uuidSchema,
  scheduleId: uuidSchema,
  items: z
    .array(
      z.object({
        menuScheduleItemId: uuidSchema,
        quantity: z.number().int().min(1).max(50),
      })
    )
    .min(1, "Order must include at least one scheduled item."),
  idempotencyKey: idempotencyKeySchema,
  promoCode: promoCodeStringSchema.optional(),
  useWalletCredits: z.boolean().optional(),
});

export type PlaceManualUpiOrderInput = z.infer<typeof placeManualUpiOrderSchema>;

export type PlaceManualUpiOrderResult = ReserveAndCreateOrderResult & {
  readonly pricingPreview: OrderPricingBreakdown;
  readonly walletAppliedPaise?: number | undefined;
  readonly netPayablePaise?: number | undefined;
  readonly orderPlacedImmediately?: boolean | undefined;
};

/**
 * Coordinates end-to-end manual UPI order placement: verifies caller, owned address,
 * active kitchen, schedule cutoff (`isBeforeCutoff`), server-side pricing preview
 * (`calculateOrderPricing`), and atomic DB reservation/creation guarded by `withServerIdempotency`.
 */
export async function placeManualUpiOrder(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<PlaceManualUpiOrderResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `checkout:order:user:${actor.userId}`, limit: 10, windowSeconds: 300 },
    "Too many checkout attempts. Please wait a minute before trying again."
  );
  const parsed = placeManualUpiOrderSchema.parse(input);

  return withServerIdempotency(
    parsed.idempotencyKey,
    actor.userId,
    async () => executePlaceManualUpiOrder(db, parsed, actor.userId),
    { client: db, operation: "checkout.place_order" }
  );
}

async function executePlaceManualUpiOrder(
  db: TypedSupabaseClient,
  parsed: PlaceManualUpiOrderInput,
  actorUserId: string
): Promise<PlaceManualUpiOrderResult> {
  const [effectiveConfig, addresses, schedule] = await Promise.all([
    getEffectiveRuntimeConfig(db),
    listCurrentUserAddresses(db),
    getScheduleWithItems(db, parsed.scheduleId),
  ]);

  const address = addresses.find((candidate) => candidate.id === parsed.addressId);
  if (!address) {
    throw new AppError("FORBIDDEN", "Delivery address was not found for this account.");
  }

  const hasAddressCoords = address.latitude != null && address.longitude != null;
  let kitchen;
  if (hasAddressCoords && address.latitude !== null && address.longitude !== null) {
    const candidate = await getApprovedKitchenById(parsed.kitchenId, db).catch(() => null);
    if (candidate && candidate.status === "approved" && candidate.is_accepting_orders) {
      if (candidate.latitude != null && candidate.longitude != null) {
        const distanceKm = computeHaversineKm(
          address.latitude,
          address.longitude,
          candidate.latitude,
          candidate.longitude
        );
        if (distanceKm <= Number(candidate.delivery_radius_km)) {
          kitchen = candidate;
        }
      } else if (candidate.locality_id === address.locality_id) {
        kitchen = candidate;
      }
    }
  } else {
    const activeKitchens = await listActiveKitchensByLocality(address.locality_id, db);
    kitchen = activeKitchens.find((candidate) => candidate.id === parsed.kitchenId);
  }
  if (!kitchen) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Selected kitchen is inactive, not accepting orders, or outside delivery range for this address."
    );
  }

  if (!schedule || schedule.kitchen_id !== kitchen.id || schedule.status !== "published") {
    throw new AppError("NOT_FOUND", "Published meal schedule not found for this kitchen.");
  }

  if (!isBeforeCutoff(new Date(), new Date(schedule.order_cutoff_at))) {
    throw new AppError("CUTOFF_PASSED", "Order cutoff time has passed for this meal slot.");
  }

  if (schedule.service_date) {
    await assertKitchenNotOnVacationDate(kitchen.id, schedule.service_date, db);
  }

  const scheduleItemMap = new Map(
    schedule.menu_schedule_items.map((item) => [item.id, item] as const)
  );

  const pricingLines = parsed.items.map((requested) => {
    const scheduledItem = scheduleItemMap.get(requested.menuScheduleItemId);
    if (!scheduledItem || !scheduledItem.menu_items || !scheduledItem.menu_items.is_active) {
      throw new AppError("NOT_FOUND", "Selected scheduled menu item is unavailable.");
    }

    if (requested.quantity > scheduledItem.max_per_order) {
      throw new AppError(
        "OUT_OF_STOCK",
        `Requested quantity exceeds max per order (${String(scheduledItem.max_per_order)}).`
      );
    }

    const availablePortions =
      scheduledItem.total_portions - scheduledItem.reserved_portions - scheduledItem.sold_portions;
    if (requested.quantity > availablePortions) {
      throw new AppError("OUT_OF_STOCK", "Insufficient remaining portions for selected dish.");
    }

    const unitPricePaise =
      scheduledItem.override_price_paise ?? scheduledItem.menu_items.base_price_paise;
    return {
      unitPricePaise,
      packagingFeePaise: scheduledItem.menu_items.packaging_fee_paise,
      quantity: requested.quantity,
    };
  });

  const pricing = calculateOrderPricing({
    items: pricingLines,
    deliveryFeePaise: effectiveConfig.deliveryFeePaise,
    freeDeliveryThresholdPaise: effectiveConfig.freeDeliveryThresholdPaise,
    commissionBps: kitchen.commission_bps,
    foodTaxBps: effectiveConfig.foodTaxBps,
    deliveryTaxBps: effectiveConfig.deliveryTaxBps,
  });

  if (!pricing.ok) {
    throw new AppError(pricing.error.code, pricing.error.message, pricing.error.details);
  }

  if (pricing.data.subtotalPaise < effectiveConfig.minOrderPaise) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Order subtotal must be at least ${String(effectiveConfig.minOrderPaise)} paise.`
    );
  }

  await precheckCheckoutPromoIfPresent({
    db,
    kitchenId: kitchen.id,
    promoCode: parsed.promoCode,
    subtotalPaise: pricing.data.subtotalPaise,
    addressId: parsed.addressId,
  });

  const rawCreated = await reserveAndCreateOrder(db, {
    kitchenId: parsed.kitchenId,
    scheduleId: parsed.scheduleId,
    addressId: parsed.addressId,
    items: parsed.items,
    idempotencyKey: parsed.idempotencyKey,
  });

  const { orderResult: created, pricingPreview } = await applyCheckoutPromoAndClearDraft({
    created: rawCreated,
    basePricing: pricing.data,
    actorUserId,
    promoCode: parsed.promoCode,
    address,
  });

  const walletOutcome = await finalizeCheckoutWalletAndNotifications({
    orderId: created.order_id,
    orderNumber: created.order_number,
    kitchenId: kitchen.id,
    kitchenDisplayName: kitchen.display_name,
    actorUserId,
    grandTotalPaise: created.grand_total_paise,
    useWalletCredits: parsed.useWalletCredits,
    idempotentReplay: created.idempotent_replay,
  });

  return {
    ...created,
    pricingPreview,
    walletAppliedPaise: walletOutcome.walletAppliedPaise,
    netPayablePaise: walletOutcome.netPayablePaise,
    orderPlacedImmediately: walletOutcome.orderPlacedImmediately,
  };
}
