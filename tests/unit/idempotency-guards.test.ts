// tests/unit/idempotency-guards.test.ts
// Unit tests for idempotency key helpers, schema guards, and stateful withServerIdempotency semantics.

import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

import { AppError } from "@/lib/errors/app-error";
import { createIdempotencyKey } from "@/lib/utils/idempotency";
import {
  createSubscriptionSchema,
  idempotencyKeySchema,
  submitManualUpiUtrSchema,
  submitSubscriptionUtrSchema,
} from "@/lib/validation";
import { withServerIdempotency } from "@/server/actions/idempotency";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";
const ORDER_ID = "33333333-3333-4333-8333-333333333333";
const PAYMENT_ID = "44444444-4444-4444-8444-444444444444";
const PLAN_ID = "55555555-5555-4555-8555-555555555555";
const ADDRESS_ID = "66666666-6666-4666-8666-666666666666";
const SUB_ID = "77777777-7777-4777-8777-777777777777";

interface IdempotencyEntry {
  readonly userId: string;
  readonly operation: string;
  status: "in_progress" | "completed";
  payload: unknown;
}

function createStatefulIdempotencyClient() {
  const store = new Map<string, IdempotencyEntry>();
  const reply = (data: unknown, error: { code: string; message: string } | null = null) =>
    Promise.resolve({ data, error });

  const rpc = vi.fn((fn: string, params: Record<string, unknown>) => {
    const key = typeof params.p_key === "string" ? params.p_key.trim() : "";
    const userId = typeof params.p_user_id === "string" ? params.p_user_id : "";
    const existing = store.get(key);

    if (fn === "claim_idempotency_key") {
      const operation = typeof params.p_operation === "string" ? params.p_operation : "";
      if (existing) {
        if (existing.userId !== userId)
          return reply(null, {
            code: "42501",
            message: "Idempotency key belongs to another account",
          });
        if (existing.operation !== operation)
          return reply(null, { code: "23505", message: "Idempotency key operation mismatch" });
        return reply(
          existing.status === "completed"
            ? { state: "completed", response_payload: existing.payload }
            : { state: "in_progress" }
        );
      }
      store.set(key, { userId, operation, status: "in_progress", payload: null });
      return reply({ state: "claimed" });
    }

    if (fn === "complete_idempotency_key" && existing && existing.userId === userId) {
      existing.status = "completed";
      existing.payload = params.p_response_payload;
    } else if (
      fn === "release_idempotency_key" &&
      existing &&
      existing.userId === userId &&
      existing.status === "in_progress"
    ) {
      store.delete(key);
    }

    return reply(null);
  });

  // Mock satisfies the .rpc() boundary exercised by idempotency.repo.ts in unit tests.
  const client = { rpc } as unknown as TypedSupabaseClient;
  return { client, rpc, store };
}

describe("Idempotency Key Utilities & Schemas", () => {
  it("generates unique valid client idempotency keys", () => {
    const keys = new Set(Array.from({ length: 10 }, () => createIdempotencyKey()));
    expect(keys.size).toBe(10);
    for (const key of keys) {
      expect(idempotencyKeySchema.safeParse(key).success).toBe(true);
    }
    expect(idempotencyKeySchema.safeParse("short").success).toBe(false);
    expect(idempotencyKeySchema.safeParse("        ").success).toBe(false);
  });

  it("validates optional idempotencyKey fields on UPI and subscription schemas", () => {
    const validKey = createIdempotencyKey();
    expect(
      submitManualUpiUtrSchema.safeParse({
        orderId: ORDER_ID,
        paymentId: PAYMENT_ID,
        utr: "412345678901",
        idempotencyKey: validKey,
      }).success
    ).toBe(true);

    expect(
      submitManualUpiUtrSchema.safeParse({
        orderId: ORDER_ID,
        paymentId: PAYMENT_ID,
        utr: "412345678901",
        idempotencyKey: "bad",
      }).success
    ).toBe(false);

    expect(
      createSubscriptionSchema.safeParse({
        planId: PLAN_ID,
        addressId: ADDRESS_ID,
        startDate: "2026-12-01",
        idempotencyKey: validKey,
      }).success
    ).toBe(true);

    expect(
      submitSubscriptionUtrSchema.safeParse({
        subscriptionId: SUB_ID,
        utr: "412345678901",
        idempotencyKey: validKey,
      }).success
    ).toBe(true);
  });
});

describe("withServerIdempotency()", () => {
  it("executes mutation once and replays the cached response on duplicate calls", async () => {
    const { client, rpc } = createStatefulIdempotencyClient();
    const key = createIdempotencyKey();
    const action = vi.fn(() => Promise.resolve({ orderId: ORDER_ID, amountPaise: 24000 }));

    const first = await withServerIdempotency(key, USER_A, action, {
      client,
      operation: "checkout.place_order",
      schema: z.object({ orderId: z.string(), amountPaise: z.number() }),
    });
    const second = await withServerIdempotency(key, USER_A, action, {
      client,
      operation: "checkout.place_order",
      schema: z.object({ orderId: z.string(), amountPaise: z.number() }),
    });

    expect(action).toHaveBeenCalledTimes(1);
    expect(second).toEqual(first);
    expect(rpc).toHaveBeenCalledWith("complete_idempotency_key", expect.any(Object));
  });

  it("rejects overlapping concurrent calls with CONFLICT before completion", async () => {
    const { client } = createStatefulIdempotencyClient();
    const key = createIdempotencyKey();

    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const action = vi.fn(async () => {
      await firstGate;
      return { ok: true };
    });

    const firstPromise = withServerIdempotency(key, USER_A, action, {
      client,
      operation: "payments.submit_utr",
    });

    await expect(
      withServerIdempotency(key, USER_A, action, { client, operation: "payments.submit_utr" })
    ).rejects.toMatchObject({ code: "CONFLICT" });

    releaseFirst();
    await expect(firstPromise).resolves.toEqual({ ok: true });
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("releases lock on action failure so a retry succeeds cleanly", async () => {
    const { client, store } = createStatefulIdempotencyClient();
    const key = createIdempotencyKey();
    let shouldFail = true;

    const action = vi.fn(() => {
      if (shouldFail) {
        return Promise.reject(new AppError("OUT_OF_STOCK", "Sold out temporarily."));
      }
      return Promise.resolve({ orderId: ORDER_ID });
    });

    await expect(
      withServerIdempotency(key, USER_A, action, { client, operation: "checkout.place_order" })
    ).rejects.toMatchObject({ code: "OUT_OF_STOCK" });
    expect(store.has(key)).toBe(false);

    shouldFail = false;
    await expect(
      withServerIdempotency(key, USER_A, action, { client, operation: "checkout.place_order" })
    ).resolves.toEqual({ orderId: ORDER_ID });
    expect(action).toHaveBeenCalledTimes(2);
  });

  it("enforces actor ownership and operation isolation", async () => {
    const { client } = createStatefulIdempotencyClient();
    const key = createIdempotencyKey();

    await withServerIdempotency(key, USER_A, () => Promise.resolve({ id: "sub-1" }), {
      client,
      operation: "subscriptions.create",
    });

    await expect(
      withServerIdempotency(key, USER_B, () => Promise.resolve({ id: "sub-2" }), {
        client,
        operation: "subscriptions.create",
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await expect(
      withServerIdempotency(key, USER_A, () => Promise.resolve({ id: "ord-2" }), {
        client,
        operation: "checkout.place_order",
      })
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});
