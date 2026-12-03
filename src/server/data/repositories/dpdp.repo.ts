// src/server/data/repositories/dpdp.repo.ts
// Strict owner-scoped queries for DPDP personal data export and active commitment deletion checks.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const ACTIVE_ORDER_STATUSES = [
  "awaiting_payment",
  "placed",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "out_for_delivery",
] as const;

const ACTIVE_SUBSCRIPTION_STATUSES = [
  "awaiting_payment",
  "payment_submitted",
  "active",
  "paused",
] as const;

/** Checks whether the caller still has in-flight orders or active tiffin plans blocking deletion. */
export async function hasActiveCommitmentsForUser(
  client: TypedSupabaseClient,
  userId: string
): Promise<{ readonly hasActiveOrders: boolean; readonly hasActiveSubscriptions: boolean }> {
  const [ordersRes, subsRes] = await Promise.all([
    client
      .from("orders")
      .select("id")
      .eq("customer_id", userId)
      .in("status", [...ACTIVE_ORDER_STATUSES])
      .limit(1),
    client
      .from("tiffin_subscriptions")
      .select("id")
      .eq("customer_id", userId)
      .in("status", [...ACTIVE_SUBSCRIPTION_STATUSES])
      .limit(1),
  ]);

  if (ordersRes.error) {
    throw mapPostgresError(ordersRes.error, "Unable to verify active order status.");
  }
  if (subsRes.error) {
    throw mapPostgresError(subsRes.error, "Unable to verify active subscription status.");
  }

  return {
    hasActiveOrders: (ordersRes.data?.length ?? 0) > 0,
    hasActiveSubscriptions: (subsRes.data?.length ?? 0) > 0,
  };
}

/** Collects a sanitized JSON-safe personal data export owned strictly by `userId` under RLS. */
export async function collectUserPersonalDataExport(client: TypedSupabaseClient, userId: string) {
  const [profileRes, addressesRes, prefsRes, ordersRes, subsRes, notifRes] = await Promise.all([
    client
      .from("profiles")
      .select(
        "id, full_name, phone_e164, is_active, deletion_requested_at, deletion_reason, created_at, updated_at"
      )
      .eq("id", userId)
      .maybeSingle(),
    client
      .from("addresses")
      .select(
        "id, locality_id, label, recipient_name, recipient_phone, line1, line2, landmark, pincode, is_default, created_at"
      )
      .eq("profile_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
    client
      .from("notification_preferences")
      .select(
        "in_app_enabled, email_enabled, push_enabled, order_updates, subscription_updates, marketing_opt_in, updated_at"
      )
      .eq("user_id", userId)
      .maybeSingle(),
    client
      .from("orders")
      .select(
        "id, order_number, invoice_number, status, grand_total_paise, delivery_address_snapshot, created_at"
      )
      .eq("customer_id", userId)
      .order("created_at", { ascending: false })
      .limit(200),
    client
      .from("tiffin_subscriptions")
      .select(
        "id, subscription_number, status, total_paise, total_credits, remaining_credits, start_date, valid_until, created_at"
      )
      .eq("customer_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
    client
      .from("notifications")
      .select("id, category, title, body, action_url, read_at, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  for (const res of [profileRes, addressesRes, prefsRes, ordersRes, subsRes, notifRes]) {
    if (res.error) {
      throw mapPostgresError(res.error, "Unable to assemble personal data export.");
    }
  }

  return {
    profile: profileRes.data,
    addresses: addressesRes.data ?? [],
    notificationPreferences: prefsRes.data,
    orders: ordersRes.data ?? [],
    subscriptions: subsRes.data ?? [],
    notifications: notifRes.data ?? [],
  };
}
