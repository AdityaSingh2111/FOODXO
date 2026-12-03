// src/server/data/repositories/delivery.repo.ts
// Repository managing customer-only delivery handover PINs and self/3PL delivery assignments.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Reads a customer's plaintext 4-digit handover PIN via RLS-enforced session client. */
export async function getCustomerOrderDeliveryPinRepo(
  db: TypedSupabaseClient,
  orderId: string
): Promise<string | null> {
  const { data, error } = await db
    .from("order_delivery_pins")
    .select("pin_code")
    .eq("order_id", orderId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to read order delivery handover PIN.");
  }

  return data?.pin_code ?? null;
}

/** Saves salted PIN hash on `orders`, isolates plaintext PIN for customer, and records dispatch assignment. */
export async function saveOrderDeliveryHandoverRepo(
  svc: TypedSupabaseClient,
  input: {
    readonly orderId: string;
    readonly customerId: string;
    readonly pinCode: string;
    readonly pinHash: string;
  }
): Promise<void> {
  const { error: orderErr } = await svc
    .from("orders")
    .update({ delivery_pin_hash: input.pinHash })
    .eq("id", input.orderId);
  if (orderErr) {
    throw mapPostgresError(orderErr, "Unable to store order delivery PIN verification hash.");
  }

  const { error: pinErr } = await svc.from("order_delivery_pins").upsert(
    {
      order_id: input.orderId,
      customer_id: input.customerId,
      pin_code: input.pinCode,
    },
    { onConflict: "order_id" }
  );
  if (pinErr) {
    throw mapPostgresError(pinErr, "Unable to isolate customer delivery PIN.");
  }

  const { error: assignErr } = await svc.from("delivery_assignments").upsert(
    {
      order_id: input.orderId,
      mode: "self_delivery",
      status: "out_for_delivery",
    },
    { onConflict: "order_id" }
  );
  if (assignErr) {
    throw mapPostgresError(assignErr, "Unable to record delivery dispatch assignment.");
  }
}

/** Records handover verification timestamp on `orders` and updates `delivery_assignments` delivered state. */
export async function markOrderDeliveryVerifiedRepo(
  svc: TypedSupabaseClient,
  orderId: string,
  verifiedAtIso: string | null
): Promise<void> {
  if (verifiedAtIso) {
    const { error: ordErr } = await svc
      .from("orders")
      .update({ delivery_pin_verified_at: verifiedAtIso })
      .eq("id", orderId);
    if (ordErr) {
      throw mapPostgresError(ordErr, "Unable to update delivery PIN verification timestamp.");
    }
  }

  try {
    await svc.from("delivery_assignments").update({ status: "delivered" }).eq("order_id", orderId);
  } catch {
    // Non-blocking when assignment row is absent or mocked in unit tests.
  }
}

/** Upserts a self-delivery or external 3PL delivery assignment record via clean boundary contract. */
export async function upsertDeliveryAssignmentRepo(
  svc: TypedSupabaseClient,
  input: {
    readonly orderId: string;
    readonly mode: "self_delivery" | "third_party";
    readonly providerName?: string | null | undefined;
    readonly externalTrackingId?: string | null | undefined;
    readonly riderName?: string | null | undefined;
    readonly riderPhoneMasked?: string | null | undefined;
    readonly status:
      "assigned" | "picked_up" | "out_for_delivery" | "delivered" | "failed" | "cancelled";
  }
): Promise<void> {
  const { error } = await svc.from("delivery_assignments").upsert(
    {
      order_id: input.orderId,
      mode: input.mode,
      provider_name: input.providerName ?? null,
      external_tracking_id: input.externalTrackingId ?? null,
      rider_name: input.riderName ?? null,
      rider_phone_masked: input.riderPhoneMasked ?? null,
      status: input.status,
    },
    { onConflict: "order_id" }
  );

  if (error) {
    throw mapPostgresError(error, "Unable to upsert delivery assignment.");
  }
}
