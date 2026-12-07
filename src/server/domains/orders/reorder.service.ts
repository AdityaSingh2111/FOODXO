// src/server/domains/orders/reorder.service.ts
// 1-tap reorder stock, active schedule, and chef vacation verifier plus homepage latest-order lookup.
import "server-only";

import { cache } from "react";

import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import { isBeforeCutoff } from "@/lib/utils/time";
import { uuidSchema } from "@/lib/validation";
import { DIETARY_TYPES } from "@/lib/validation/catalog.schema";
import { authorize } from "@/server/auth/authorize";
import { getOptionalSessionUser } from "@/server/auth/session";
import {
  getApprovedKitchenById,
  getOrderByIdWithItems,
  isKitchenOnVacationDateRepo,
  listCustomerOrderSummaries,
  listPublishedSchedulesWithItemsByKitchen,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

import type {
  BuiltReorderCartResult,
  LatestReorderBannerOrder,
  ReorderVerifiedItem,
} from "@/lib/domain/growth.types";
import type { DietaryType } from "@/lib/validation/catalog.schema";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

function toDietaryType(raw: string): DietaryType {
  return (DIETARY_TYPES as readonly string[]).includes(raw) ? (raw as DietaryType) : "veg";
}

function buildCheckoutUrl(
  kitchenId: string,
  scheduleId: string,
  items: readonly ReorderVerifiedItem[]
): string {
  const encoded = items.map((i) => `${i.menuScheduleItemId}:${String(i.quantity)}`).join(",");
  if (!encoded) return routes.customer.checkout;
  return `${routes.customer.checkout}?kitchenId=${encodeURIComponent(kitchenId)}&scheduleId=${encodeURIComponent(scheduleId)}&items=${encodeURIComponent(encoded)}`;
}

/** Verifies live kitchen approval, active vacation dates, and live schedule stock for 1-tap reorder. */
export async function buildVerifiedReorderCart(
  orderId: string,
  client?: TypedSupabaseClient
): Promise<BuiltReorderCartResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const validOrderId = uuidSchema.parse(orderId);

  const order = await getOrderByIdWithItems(db, validOrderId);
  if (!order || order.customer_id !== actor.userId) {
    throw new AppError("FORBIDDEN", "Past order was not found for your account.");
  }

  const [kitchen, schedules] = await Promise.all([
    getApprovedKitchenById(db, order.kitchen_id),
    listPublishedSchedulesWithItemsByKitchen(db, order.kitchen_id),
  ]);

  if (!kitchen || !kitchen.is_accepting_orders) {
    throw new AppError(
      "CONFLICT",
      "This home kitchen is currently paused or not accepting orders."
    );
  }

  const now = new Date();
  const openSchedules = schedules.filter((s) => isBeforeCutoff(now, new Date(s.order_cutoff_at)));
  const uniqueDates = [...new Set(openSchedules.map((s) => s.service_date))];
  const vacationChecks = await Promise.all(
    uniqueDates.map(async (serviceDate) => {
      const onLeave = await isKitchenOnVacationDateRepo(db, kitchen.id, serviceDate).catch(
        () => false
      );
      return [serviceDate, onLeave] as const;
    })
  );
  const vacationByDate = new Map(vacationChecks);

  for (const candidate of openSchedules) {
    if (vacationByDate.get(candidate.service_date)) continue;

    const byMenuItemId = new Map(
      candidate.menu_schedule_items.map((entry) => [entry.menu_item_id, entry] as const)
    );
    const availableItems: ReorderVerifiedItem[] = [];
    const unavailableItemNames: string[] = [];

    for (const orig of order.order_items) {
      const liveEntry = byMenuItemId.get(orig.menu_item_id);
      const dish = liveEntry?.menu_items;
      const remaining = liveEntry
        ? Math.max(
            0,
            liveEntry.total_portions - liveEntry.reserved_portions - liveEntry.sold_portions
          )
        : 0;
      if (!liveEntry || !dish || !dish.is_active || remaining <= 0) {
        unavailableItemNames.push(orig.item_name_snapshot);
        continue;
      }

      const qty = Math.min(orig.quantity, liveEntry.max_per_order, remaining);
      if (qty <= 0) {
        unavailableItemNames.push(orig.item_name_snapshot);
        continue;
      }

      availableItems.push({
        menuScheduleItemId: liveEntry.id,
        menuItemId: orig.menu_item_id,
        name: dish.name,
        quantity: qty,
        unitPricePaise: liveEntry.override_price_paise ?? dish.base_price_paise,
        dietaryType: toDietaryType(dish.dietary_type),
        maxAllowed: Math.max(1, Math.min(remaining, liveEntry.max_per_order)),
      });
    }

    if (availableItems.length > 0) {
      return {
        kitchenId: kitchen.id,
        kitchenSlug: kitchen.slug,
        kitchenName: kitchen.display_name,
        scheduleId: candidate.id,
        mealSlot: candidate.meal_slot,
        serviceDate: candidate.service_date,
        availableItems,
        unavailableItemNames,
        checkoutHref: buildCheckoutUrl(kitchen.id, candidate.id, availableItems),
      };
    }
  }

  throw new AppError(
    "OUT_OF_STOCK",
    "None of the dishes from that order are available in an open meal slot right now."
  );
}

async function readReorderBannerWithClient(
  client: TypedSupabaseClient,
  userId: string
): Promise<LatestReorderBannerOrder | null> {
  const orders = await listCustomerOrderSummaries(client, userId, 12);
  const eligible = orders.find(
    (o) =>
      (o.status === "delivered" || o.status === "completed") &&
      Boolean(o.kitchens?.slug) &&
      o.order_items.length > 0
  );
  if (!eligible || !eligible.kitchens?.slug) return null;

  return {
    orderId: eligible.id,
    orderNumber: eligible.order_number,
    kitchenId: eligible.kitchen_id,
    kitchenSlug: eligible.kitchens.slug,
    kitchenName: eligible.kitchens.display_name,
    deliveredAt: eligible.created_at,
    itemSummary: eligible.order_items
      .map((i) => `${i.item_name_snapshot} ×${String(i.quantity)}`)
      .join(", "),
    items: eligible.order_items.map((i) => ({
      menuItemId: i.menu_item_id,
      name: i.item_name_snapshot,
      quantity: i.quantity,
    })),
  };
}

const loadOptionalLatestReorderBanner = cache(
  async (): Promise<LatestReorderBannerOrder | null> => {
    try {
      const session = await getOptionalSessionUser();
      if (!session) return null;
      const db = await createServerSupabaseClient();
      return await readReorderBannerWithClient(db, session.userId);
    } catch {
      return null;
    }
  }
);

/** Loads the signed-in customer's most recent delivered/completed order for homepage 1-tap reorder. */
export async function getLatestReorderBannerForOptionalUser(
  client?: TypedSupabaseClient
): Promise<LatestReorderBannerOrder | null> {
  if (!client) {
    return loadOptionalLatestReorderBanner();
  }
  try {
    const session = await getOptionalSessionUser();
    if (!session) return null;
    return await readReorderBannerWithClient(client, session.userId);
  } catch {
    return null;
  }
}
