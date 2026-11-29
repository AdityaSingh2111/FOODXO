// tests/e2e/helpers/e2e-supabase.ts
// Local loopback Supabase fixture provisioning and cleanup helpers for Playwright E2E suites.
import { DEMO_PASSWORD, resolveSeedEnv } from "../../../scripts/seed-dev-demo";

import { createE2EClient, resolveE2EUserIdByEmail, verifyPaymentWithTempAdminMfa } from "./e2e-mfa";
import { generateUnique12DigitUtr } from "./e2e-ui";

export interface E2EFixtureOrders {
  readonly submittedOrderNumber: string;
  readonly submittedUtr: string;
  readonly placedOrderNumber: string;
}

type E2EClient = ReturnType<typeof createE2EClient>;

async function prepareIsolatedE2EScheduleAndCustomer(svc: E2EClient): Promise<{
  readonly kitchenId: string;
  readonly scheduleId: string;
  readonly scheduleItemId: string;
  readonly customerAddressId: string;
}> {
  const { data: kitchen, error: kitchenErr } = await svc
    .from("kitchens")
    .select("id")
    .eq("slug", "tiffin-ghar-demo")
    .single();
  if (kitchenErr || !kitchen) {
    throw new Error(`Missing demo kitchen tiffin-ghar-demo: ${kitchenErr?.message ?? "unknown"}`);
  }

  const { data: dish, error: dishErr } = await svc
    .from("menu_items")
    .select("id")
    .eq("kitchen_id", kitchen.id)
    .eq("is_active", true)
    .order("name", { ascending: true })
    .limit(1)
    .single();
  if (dishErr || !dish) {
    throw new Error(`Missing active dish for tiffin-ghar-demo: ${dishErr?.message ?? "unknown"}`);
  }

  // Provision a separate Day-14 breakfast schedule so Admin/Chef E2E fixtures never exhaust
  // the 20-portion cap maintained idempotently by scripts/seed-dev-demo.ts on Day 1-2 lunch/dinner.
  const baseMs = Date.now() + 14 * 24 * 60 * 60 * 1000;
  const serviceDate = new Date(baseMs).toISOString().slice(0, 10);
  const cutoffIso = new Date(baseMs - 2 * 60 * 60 * 1000).toISOString();
  const windowStartIso = new Date(baseMs).toISOString();
  const windowEndIso = new Date(baseMs + 2 * 60 * 60 * 1000).toISOString();

  const { data: schedule, error: schedErr } = await svc
    .from("menu_schedules")
    .upsert(
      {
        kitchen_id: kitchen.id,
        service_date: serviceDate,
        meal_slot: "breakfast",
        order_cutoff_at: cutoffIso,
        delivery_window_start: windowStartIso,
        delivery_window_end: windowEndIso,
        status: "published",
      },
      { onConflict: "kitchen_id,service_date,meal_slot" }
    )
    .select("id")
    .single();
  if (schedErr || !schedule) {
    throw new Error(`Failed upserting isolated E2E schedule: ${schedErr?.message ?? "unknown"}`);
  }

  const { data: schedItem, error: itemErr } = await svc
    .from("menu_schedule_items")
    .upsert(
      {
        schedule_id: schedule.id,
        menu_item_id: dish.id,
        total_portions: 500,
        max_per_order: 4,
      },
      { onConflict: "schedule_id,menu_item_id" }
    )
    .select("id")
    .single();
  if (itemErr || !schedItem) {
    throw new Error(`Failed upserting E2E schedule item: ${itemErr?.message ?? "unknown"}`);
  }

  const customerId = await resolveE2EUserIdByEmail(svc, "customer@demo.local");
  const { data: addr } = await svc
    .from("addresses")
    .select("id")
    .eq("profile_id", customerId)
    .limit(1)
    .single();
  if (!addr) throw new Error("Missing demo customer address.");

  return {
    kitchenId: kitchen.id,
    scheduleId: schedule.id,
    scheduleItemId: schedItem.id,
    customerAddressId: addr.id,
  };
}

/**
 * Releases stock held by an E2E `awaiting_payment` checkout test order via customer cancellation.
 */
export async function cancelE2ECheckoutOrder(orderId: string): Promise<void> {
  const env = resolveSeedEnv();
  const custClient = createE2EClient(env.url, env.anonKey);
  const { error: signInErr } = await custClient.auth.signInWithPassword({
    email: "customer@demo.local",
    password: DEMO_PASSWORD,
  });
  if (signInErr) throw new Error(`Failed customer cleanup sign-in: ${signInErr.message}`);

  const { error: cancelErr } = await custClient.rpc("rpc_transition_order_status", {
    p_order_id: orderId,
    p_to_status: "cancelled",
    p_reason: "E2E checkout test inventory cleanup",
  });
  if (cancelErr) throw new Error(`Failed cancelling E2E order ${orderId}: ${cancelErr.message}`);
}

async function createSubmittedOrderFixture(
  env: ReturnType<typeof resolveSeedEnv>,
  svc: E2EClient,
  context: Awaited<ReturnType<typeof prepareIsolatedE2EScheduleAndCustomer>>
): Promise<{ readonly orderNumber: string; readonly paymentId: string; readonly utr: string }> {
  const custClient = createE2EClient(env.url, env.anonKey);
  const { error: signInErr } = await custClient.auth.signInWithPassword({
    email: "customer@demo.local",
    password: DEMO_PASSWORD,
  });
  if (signInErr) throw new Error(`Failed signing in customer fixture user: ${signInErr.message}`);

  const key = `e2e-fixture-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const orderRes = await custClient.rpc("rpc_reserve_and_create_order", {
    p_kitchen_id: context.kitchenId,
    p_schedule_id: context.scheduleId,
    p_address_id: context.customerAddressId,
    p_items: [{ menu_schedule_item_id: context.scheduleItemId, quantity: 2 }],
    p_idempotency_key: key,
  });
  if (orderRes.error)
    throw new Error(`Failed creating E2E fixture order: ${orderRes.error.message}`);

  const created = orderRes.data as { readonly order_id: string; readonly payment_id: string };
  const utr = generateUnique12DigitUtr();
  const utrRes = await custClient.rpc("rpc_submit_manual_upi_utr", {
    p_payment_id: created.payment_id,
    p_utr: utr,
  });
  if (utrRes.error) throw new Error(`Failed submitting E2E fixture UTR: ${utrRes.error.message}`);

  const { data: orderRow, error: orderReadErr } = await svc
    .from("orders")
    .select("order_number")
    .eq("id", created.order_id)
    .single();
  if (orderReadErr || !orderRow) {
    throw new Error(`Failed loading E2E order number: ${orderReadErr?.message ?? "unknown"}`);
  }

  return { orderNumber: orderRow.order_number, paymentId: created.payment_id, utr };
}

/**
 * Provisions dedicated E2E orders (`submitted` UTR for `/admin/payments` and `placed` for
 * `/chef/orders`) on an isolated schedule without mutating seeded demo orders or inventory caps.
 */
export async function ensureAdminAndChefFixtureData(): Promise<E2EFixtureOrders> {
  const env = resolveSeedEnv();
  const svc = createE2EClient(env.url, env.serviceRoleKey);
  const ctx = await prepareIsolatedE2EScheduleAndCustomer(svc);

  const submittedOrder = await createSubmittedOrderFixture(env, svc, ctx);
  const placedFixture = await createSubmittedOrderFixture(env, svc, ctx);
  await verifyPaymentWithTempAdminMfa(env, placedFixture.paymentId);

  return {
    submittedOrderNumber: submittedOrder.orderNumber,
    submittedUtr: submittedOrder.utr,
    placedOrderNumber: placedFixture.orderNumber,
  };
}
