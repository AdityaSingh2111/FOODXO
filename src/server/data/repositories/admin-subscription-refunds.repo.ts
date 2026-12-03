// src/server/data/repositories/admin-subscription-refunds.repo.ts
// Typed server repository for AAL2 admin subscription refund calculations and atomic cancellations.
import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/server/data/pg-error";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface AdminCancellableSubscriptionRow {
  readonly id: string;
  readonly subscriptionNumber: string;
  readonly status: string;
  readonly totalPaise: number;
  readonly totalCredits: number;
  readonly remainingCredits: number;
  readonly consumedMeals: number;
  readonly remainingMeals: number;
  readonly defaultSingleMealRatePaise: number;
  readonly startDate: string;
  readonly validUntil: string;
  readonly customerName: string;
  readonly kitchenName: string;
  readonly planName: string;
  readonly mealSlot: string;
  readonly serviceDays: string;
  readonly paymentMethod?: string | undefined;
}

const cancelSubscriptionRpcSchema = z.object({
  subscription_id: z.string().uuid(),
  subscription_number: z.string(),
  status: z.string(),
  refund_paise: z.number().int(),
  cancelled_meal_days: z.number().int(),
  admin_note: z.string(),
});

export type CancelSubscriptionAdminRpcResult = z.infer<typeof cancelSubscriptionRpcSchema>;

const CANCELLABLE_STATUSES = ["active", "paused", "payment_submitted", "awaiting_payment"] as const;

/** Lists non-terminal tiffin subscriptions enriched with delivery progress and slot single-meal rate. */
export async function listAdminCancellableSubscriptionsRepo(
  client: TypedSupabaseClient,
  subscriptionIdFilter?: string
): Promise<AdminCancellableSubscriptionRow[]> {
  let query = client
    .from("tiffin_subscriptions")
    .select(
      "id, subscription_number, status, total_paise, total_credits, remaining_credits, start_date, valid_until, payment_method, customer_id, kitchen_id, kitchens(display_name), tiffin_plans(name, meal_slot, service_days)"
    )
    .in("status", [...CANCELLABLE_STATUSES])
    .order("created_at", { ascending: false })
    .limit(subscriptionIdFilter ? 1 : 100);

  if (subscriptionIdFilter) {
    query = query.eq("id", subscriptionIdFilter);
  }

  const { data, error } = await query;
  if (error) throw mapPostgresError(error, "Unable to load cancellable subscriptions.");

  const rows = data ?? [];
  if (rows.length === 0) return [];

  const subIds = rows.map((r) => r.id);
  const customerIds = [...new Set(rows.map((r) => r.customer_id))];
  const kitchenIds = [...new Set(rows.map((r) => r.kitchen_id))];

  const [profilesRes, mealDaysRes, menuItemsRes] = await Promise.all([
    client.from("profiles").select("id, full_name").in("id", customerIds),
    client
      .from("subscription_meal_days")
      .select("subscription_id, status")
      .in("subscription_id", subIds),
    client
      .from("menu_items")
      .select("kitchen_id, category, base_price_paise")
      .in("kitchen_id", kitchenIds)
      .eq("is_active", true),
  ]);

  const namesById = new Map<string, string>();
  for (const p of profilesRes.data ?? []) namesById.set(p.id, p.full_name);

  const deliveredBySub = new Map<string, number>();
  for (const d of mealDaysRes.data ?? []) {
    if (d.status === "delivered") {
      deliveredBySub.set(d.subscription_id, (deliveredBySub.get(d.subscription_id) ?? 0) + 1);
    }
  }

  const slotPrices = new Map<string, number[]>();
  for (const item of menuItemsRes.data ?? []) {
    const key = `${item.kitchen_id}:${item.category}`;
    const list = slotPrices.get(key) ?? [];
    list.push(item.base_price_paise);
    slotPrices.set(key, list);
  }

  return rows.map((row) => {
    const mealSlot = row.tiffin_plans?.meal_slot ?? "lunch";
    const delivered = deliveredBySub.get(row.id) ?? 0;
    const creditConsumed = Math.max(0, row.total_credits - row.remaining_credits);
    const consumedMeals = Math.min(row.total_credits, Math.max(delivered, creditConsumed));
    const remainingMeals = Math.max(0, row.total_credits - consumedMeals);

    const prices = slotPrices.get(`${row.kitchen_id}:${mealSlot}`) ?? [];
    const fallbackRate = Math.round(row.total_paise / Math.max(1, row.total_credits));
    const avgSlotRate =
      prices.length > 0
        ? Math.round(prices.reduce((sum, price) => sum + price, 0) / prices.length)
        : fallbackRate;

    return {
      id: row.id,
      subscriptionNumber: row.subscription_number,
      status: row.status,
      totalPaise: row.total_paise,
      totalCredits: row.total_credits,
      remainingCredits: row.remaining_credits,
      consumedMeals,
      remainingMeals,
      defaultSingleMealRatePaise: Math.max(fallbackRate, avgSlotRate),
      startDate: row.start_date,
      validUntil: row.valid_until,
      customerName: namesById.get(row.customer_id) ?? "Customer",
      kitchenName: row.kitchens?.display_name ?? "Home kitchen",
      planName: row.tiffin_plans?.name ?? "Tiffin plan",
      mealSlot,
      serviceDays: row.tiffin_plans?.service_days ?? "everyday",
      paymentMethod: row.payment_method,
    };
  });
}

/** Executes `cancel_tiffin_subscription_admin` atomically under caller's AAL2 admin session. */
export async function cancelTiffinSubscriptionAdminRpc(
  client: TypedSupabaseClient,
  input: {
    readonly subscriptionId: string;
    readonly refundPaise: number;
    readonly reason: string;
    readonly note: string;
  }
): Promise<CancelSubscriptionAdminRpcResult> {
  const { data, error } = await client.rpc("cancel_tiffin_subscription_admin", {
    p_subscription_id: input.subscriptionId,
    p_refund_paise: input.refundPaise,
    p_reason: input.reason,
    p_note: input.note,
  });

  if (error) throw mapPostgresError(error, "Unable to cancel subscription right now.");
  return cancelSubscriptionRpcSchema.parse(data);
}
