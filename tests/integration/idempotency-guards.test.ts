// tests/integration/idempotency-guards.test.ts
// End-to-end idempotency integration tests across checkout, UPI UTR, and subscription Server Actions.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const ID = vi.hoisted(() => ({
  user: "11111111-1111-4111-8111-111111111111",
  address: "bbbb1111-1111-4111-8111-111111111111",
  kitchen: "cccc1111-1111-4111-8111-111111111111",
  schedule: "dddd1111-1111-4111-8111-111111111111",
  item: "eeee1111-1111-4111-8111-111111111111",
  order: "12121212-1212-4121-8121-121212121212",
  payment: "34343434-3434-4343-8343-343434343434",
  sub: "56565656-5656-4565-8565-565656565656",
  ts: "2026-12-02T00:00:00.000Z",
}));

const state = vi.hoisted(() => ({
  idem: new Map<string, { u: string; op: string; ok: boolean; res: unknown }>(),
  reservedPortions: 0,
  orderCount: 0,
  paymentSubmits: 0,
  subCreates: 0,
  subUtrs: 0,
}));

function buildIdemClient() {
  const reply = (data: unknown, error: { code: string; message: string } | null = null) =>
    Promise.resolve({ data, error });
  return {
    rpc: vi.fn((fn: string, p: Record<string, unknown>) => {
      const k = typeof p.p_key === "string" ? p.p_key.trim() : "";
      const u = typeof p.p_user_id === "string" ? p.p_user_id : "";
      const row = state.idem.get(k);
      if (fn === "claim_idempotency_key") {
        const op = typeof p.p_operation === "string" ? p.p_operation : "";
        if (row && row.u !== u)
          return reply(null, {
            code: "42501",
            message: "Idempotency key belongs to another account",
          });
        if (row && row.op !== op)
          return reply(null, { code: "23505", message: "Idempotency key operation mismatch" });
        if (row)
          return reply(
            row.ok ? { state: "completed", response_payload: row.res } : { state: "in_progress" }
          );
        state.idem.set(k, { u, op, ok: false, res: null });
        return reply({ state: "claimed" });
      }
      if (fn === "complete_idempotency_key" && row && row.u === u) {
        row.ok = true;
        row.res = p.p_response_payload;
      } else if (fn === "release_idempotency_key" && row && row.u === u && !row.ok) {
        state.idem.delete(k);
      }
      return reply(null);
    }),
  };
}

vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: vi.fn(() => Promise.resolve(buildIdemClient())),
}));
vi.mock("@/server/auth/authorize", () => ({
  authorize: vi.fn(async () => ({
    userId: ID.user,
    fullName: "Test",
    phoneE164: "+919876543210",
    roles: ["customer"],
    aal: "aal1",
  })),
}));
vi.mock("@/server/domains/operations/operations.service", () => ({
  getEffectiveRuntimeConfig: vi.fn(async () => ({
    minOrderPaise: 10000,
    deliveryFeePaise: 3000,
    freeDeliveryThresholdPaise: 40000,
    foodTaxBps: 500,
    deliveryTaxBps: 1800,
  })),
}));
vi.mock("@/server/domains/identity/identity.service", () => ({
  listCurrentUserAddresses: vi.fn(async () => [
    { id: ID.address, locality_id: "aaaa1111-1111-4111-8111-111111111111" },
  ]),
}));
vi.mock("@/server/domains/kitchens/kitchens.service", () => ({
  listActiveKitchensByLocality: vi.fn(async () => [{ id: ID.kitchen, commission_bps: 1500 }]),
}));
vi.mock("@/server/data/repositories", async (importOriginal) => {
  const actual = await importOriginal<typeof RepositoriesModule>();
  return {
    ...actual,
    getScheduleWithItems: vi.fn(() =>
      Promise.resolve({
        id: ID.schedule,
        kitchen_id: ID.kitchen,
        service_date: "2026-12-03",
        status: "published",
        order_cutoff_at: new Date(Date.now() + 3600_000).toISOString(),
        menu_schedule_items: [
          {
            id: ID.item,
            max_per_order: 5,
            total_portions: 10,
            reserved_portions: state.reservedPortions,
            sold_portions: 0,
            override_price_paise: null,
            menu_items: { is_active: true, base_price_paise: 18000, packaging_fee_paise: 1000 },
          },
        ],
      })
    ),
    reserveAndCreateOrder: vi.fn(
      (_db: unknown, args: { items: readonly { quantity: number }[] }) => {
        state.orderCount += 1;
        state.reservedPortions += args.items.reduce((sum, i) => sum + i.quantity, 0);
        return Promise.resolve({
          order_id: ID.order,
          order_number: `FXO-${String(state.orderCount)}`,
          payment_id: ID.payment,
          subtotal_paise: 38000,
          delivery_fee_paise: 3000,
          tax_paise: 2440,
          total_paise: 43440,
        });
      }
    ),
    getPaymentByOrderId: vi.fn(() => Promise.resolve({ id: ID.payment, order_id: ID.order })),
    submitManualUpiUtr: vi.fn((_db: unknown, args: { utr: string }) => {
      state.paymentSubmits += 1;
      return Promise.resolve({
        payment_id: ID.payment,
        order_id: ID.order,
        payment_status: "submitted",
        order_status: "awaiting_payment",
        submitted_utr: args.utr,
        utr_submitted_at: ID.ts,
      });
    }),
    createTiffinSubscriptionRpc: vi.fn(() => {
      state.subCreates += 1;
      return Promise.resolve({
        subscription_id: ID.sub,
        subscription_number: `SUB-${String(state.subCreates)}`,
        status: "awaiting_payment",
        total_paise: 96000,
        max_skips: 2,
        valid_until: "2026-12-10",
      });
    }),
    submitSubscriptionUtrRpc: vi.fn((_db: unknown, args: { utr: string }) => {
      state.subUtrs += 1;
      return Promise.resolve({
        subscription_id: ID.sub,
        status: "payment_submitted",
        submitted_utr: args.utr,
        utr_submitted_at: ID.ts,
      });
    }),
    isKitchenOnVacationDateRepo: vi.fn().mockResolvedValue(false),
  };
});

import { createIdempotencyKey } from "@/lib/utils/idempotency";
import { placeOrderAction } from "@/server/actions/checkout.actions";
import { submitManualUpiUtrAction } from "@/server/actions/payments.actions";
import {
  createSubscriptionAction,
  submitSubscriptionUtrAction,
} from "@/server/actions/subscriptions.actions";

import type * as RepositoriesModule from "@/server/data/repositories";

describe("Server Action Idempotency Integration (Checkout, UPI & Subscriptions)", () => {
  beforeEach(() => {
    state.idem.clear();
    Object.assign(state, {
      reservedPortions: 0,
      orderCount: 0,
      paymentSubmits: 0,
      subCreates: 0,
      subUtrs: 0,
    });
  });

  it("returns identical order_id and deducts inventory once on duplicate checkout retries", async () => {
    const payload = {
      addressId: ID.address,
      kitchenId: ID.kitchen,
      scheduleId: ID.schedule,
      items: [{ menuScheduleItemId: ID.item, quantity: 2 }],
      idempotencyKey: createIdempotencyKey(),
    };
    const first = await placeOrderAction(payload);
    expect(first.ok).toBe(true);
    expect(await placeOrderAction(payload)).toEqual(first);
    expect(state.orderCount).toBe(1);
    expect(state.reservedPortions).toBe(2);

    const next = await placeOrderAction({ ...payload, idempotencyKey: createIdempotencyKey() });
    expect(next.ok).toBe(true);
    expect(state.orderCount).toBe(2);
    expect(state.reservedPortions).toBe(4);
  });

  it("deduplicates duplicate manual UPI UTR and tiffin subscription submissions", async () => {
    const payInput = {
      orderId: ID.order,
      paymentId: ID.payment,
      utr: "412345678901",
      idempotencyKey: createIdempotencyKey(),
    };
    expect(await submitManualUpiUtrAction(payInput)).toEqual(
      await submitManualUpiUtrAction(payInput)
    );
    expect(state.paymentSubmits).toBe(1);

    const subInput = {
      planId: "ffff1111-1111-4111-8111-111111111111",
      addressId: ID.address,
      startDate: "2026-12-03",
      idempotencyKey: createIdempotencyKey(),
    };
    expect(await createSubscriptionAction(subInput)).toEqual(
      await createSubscriptionAction(subInput)
    );
    expect(state.subCreates).toBe(1);

    const utrInput = {
      subscriptionId: ID.sub,
      utr: "912345678901",
      idempotencyKey: createIdempotencyKey(),
    };
    expect(await submitSubscriptionUtrAction(utrInput)).toEqual(
      await submitSubscriptionUtrAction(utrInput)
    );
    expect(state.subUtrs).toBe(1);
  });
});
