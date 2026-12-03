// src/server/domains/kitchens/daily-prep.service.ts
// Aggregates active tiffin subscribers and confirmed single pre-orders for a chef's Daily Batch Prep Sheet.
import "server-only";

import { z } from "zod";

import { addDaysToIsoDate, getIstDateString } from "@/lib/utils/time";
import { markMealDeliveredSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  listChefPrepSingleOrdersForDate,
  listChefPrepSubscriptionMealsRpc,
  markSubscriptionMealDeliveredRpc,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { getChefOwnKitchen } from "@/server/domains/kitchens/kitchens.service";

import type { Json } from "@/server/data/database.types";
import type { MarkMealDeliveredRpcResult } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface PrepBatchAggregateItem {
  readonly key: string;
  readonly kind: "tiffin" | "single";
  readonly label: string;
  readonly quantity: number;
}

export interface PrepSubscriberMealEntry {
  readonly mealDayId: string;
  readonly subscriptionNumber: string;
  readonly planName: string;
  readonly dietaryType: string;
  readonly mealSlot: string;
  readonly status: string;
  readonly customerName: string;
  readonly areaLabel: string;
  readonly canMarkDelivered: boolean;
}

export interface PrepSingleOrderEntry {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly customerName: string;
  readonly status: string;
  readonly itemSummary: string;
  readonly totalPortions: number;
}

export interface PrepSlotSummary {
  readonly slot: "breakfast" | "lunch" | "dinner";
  readonly kpis: {
    readonly totalToCook: number;
    readonly tiffinSubscribers: number;
    readonly singlePreOrders: number;
    readonly skippedToday: number;
  };
  readonly aggregatedItems: readonly PrepBatchAggregateItem[];
  readonly subscriberMeals: readonly PrepSubscriberMealEntry[];
  readonly singleOrders: readonly PrepSingleOrderEntry[];
}

export interface ChefDailyPrepSheetData {
  readonly kitchenName: string;
  readonly serviceDate: string;
  readonly todayIst: string;
  readonly tomorrowIst: string;
  readonly breakfast: PrepSlotSummary;
  readonly lunch: PrepSlotSummary;
  readonly dinner: PrepSlotSummary;
}

function getIstDateOffset(daysAhead: number): string {
  return addDaysToIsoDate(getIstDateString(), daysAhead);
}

function extractRecipientName(snapshot: Json): string {
  if (snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)) {
    const rec = snapshot as Record<string, unknown>;
    if (typeof rec.recipient_name === "string" && rec.recipient_name.trim().length > 0) {
      return rec.recipient_name.trim();
    }
  }
  return "Single Meal Customer";
}

function buildSlotSummary(
  slot: "breakfast" | "lunch" | "dinner",
  subMeals: Awaited<ReturnType<typeof listChefPrepSubscriptionMealsRpc>>,
  singleOrdersRaw: Awaited<ReturnType<typeof listChefPrepSingleOrdersForDate>>,
  canDeliverDate: boolean
): PrepSlotSummary {
  const slotSubMeals = subMeals.filter((m) => m.meal_slot === slot);
  const slotOrders = singleOrdersRaw.filter((o) => o.menu_schedules?.meal_slot === slot);

  let skippedToday = 0;
  let scheduledTiffins = 0;
  const planCounts = new Map<string, number>();

  const subscriberMeals: PrepSubscriberMealEntry[] = slotSubMeals.map((m) => {
    if (m.status === "skipped") {
      skippedToday += 1;
    } else if (m.status === "scheduled") {
      scheduledTiffins += 1;
      planCounts.set(m.plan_name, (planCounts.get(m.plan_name) ?? 0) + 1);
    }
    return {
      mealDayId: m.meal_day_id,
      subscriptionNumber: m.subscription_number,
      planName: m.plan_name,
      dietaryType: m.dietary_type,
      mealSlot: m.meal_slot,
      status: m.status,
      customerName: m.customer_name,
      areaLabel: m.area_label,
      canMarkDelivered: canDeliverDate && m.status === "scheduled",
    };
  });

  const dishCounts = new Map<string, number>();
  let singlePortions = 0;
  const singleOrders: PrepSingleOrderEntry[] = slotOrders.map((o) => {
    let orderPortions = 0;
    for (const item of o.order_items) {
      orderPortions += item.quantity;
      dishCounts.set(
        item.item_name_snapshot,
        (dishCounts.get(item.item_name_snapshot) ?? 0) + item.quantity
      );
    }
    singlePortions += orderPortions;
    return {
      orderId: o.id,
      orderNumber: o.order_number,
      customerName: extractRecipientName(o.delivery_address_snapshot),
      status: o.status,
      itemSummary: o.order_items.map((i) => `${i.item_name_snapshot} ×${i.quantity}`).join(", "),
      totalPortions: orderPortions,
    };
  });

  const aggregatedItems: PrepBatchAggregateItem[] = [
    ...[...planCounts.entries()].map(([label, quantity]) => ({
      key: `tiffin:${label}`,
      kind: "tiffin" as const,
      label,
      quantity,
    })),
    ...[...dishCounts.entries()].map(([label, quantity]) => ({
      key: `single:${label}`,
      kind: "single" as const,
      label,
      quantity,
    })),
  ].sort((a, b) => b.quantity - a.quantity);

  return {
    slot,
    kpis: {
      totalToCook: scheduledTiffins + singlePortions,
      tiffinSubscribers: scheduledTiffins,
      singlePreOrders: singlePortions,
      skippedToday,
    },
    aggregatedItems,
    subscriberMeals,
    singleOrders,
  };
}

/** Loads aggregated Breakfast, Lunch & Dinner tiffin + single-order prep sheet for the signed-in chef's kitchen. */
export async function getChefDailyPrepSheet(
  rawServiceDate?: string,
  client?: TypedSupabaseClient
): Promise<ChefDailyPrepSheetData> {
  const db = client ?? (await createServerSupabaseClient());
  const kitchen = await getChefOwnKitchen(db);
  const todayIst = getIstDateOffset(0);
  const tomorrowIst = getIstDateOffset(1);
  const serviceDate = rawServiceDate
    ? z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .parse(rawServiceDate)
    : todayIst;

  const [subMeals, singleOrders] = await Promise.all([
    listChefPrepSubscriptionMealsRpc(db, kitchen.id, serviceDate),
    listChefPrepSingleOrdersForDate(db, kitchen.id, serviceDate),
  ]);

  const canDeliverDate = serviceDate <= todayIst;
  return {
    kitchenName: kitchen.display_name,
    serviceDate,
    todayIst,
    tomorrowIst,
    breakfast: buildSlotSummary("breakfast", subMeals, singleOrders, canDeliverDate),
    lunch: buildSlotSummary("lunch", subMeals, singleOrders, canDeliverDate),
    dinner: buildSlotSummary("dinner", subMeals, singleOrders, canDeliverDate),
  };
}

/** Marks a scheduled subscriber meal day delivered for the signed-in chef's kitchen. */
export async function markChefSubscriptionMealDelivered(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<MarkMealDeliveredRpcResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "chef", client: db });
  const parsed = markMealDeliveredSchema.parse(input);
  return markSubscriptionMealDeliveredRpc(db, parsed.mealDayId);
}
