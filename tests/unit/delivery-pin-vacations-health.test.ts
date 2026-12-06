// tests/unit/delivery-pin-vacations-health.test.ts
// Unit tests for 4-digit delivery PIN hashing/rate-limit, vacation tiffin extension, payout RPC, & /api/health.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  authorizeMock,
  enforceRateLimitMock,
  getKitchenOwnerMock,
  scheduleVacRepoMock,
  isOnVacRepoMock,
  dispatchNotifMock,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  enforceRateLimitMock: vi.fn(),
  getKitchenOwnerMock: vi.fn(),
  scheduleVacRepoMock: vi.fn(),
  isOnVacRepoMock: vi.fn(),
  dispatchNotifMock: vi.fn().mockResolvedValue({ inAppWritten: true, emailQueued: true }),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/security/rate-limit", () => ({ enforceActionRateLimit: enforceRateLimitMock }));
vi.mock("@/server/data/supabase/server", () => ({ createServerSupabaseClient: async () => ({}) }));
vi.mock("@/server/data/supabase/service", () => ({ createServiceRoleClient: () => ({}) }));
vi.mock("@/server/domains/kitchens/kitchens.service", () => ({
  getChefOwnKitchen: getKitchenOwnerMock,
}));
vi.mock("@/server/domains/notifications/notification-bus.service", () => ({
  dispatchToActiveAdmins: vi.fn().mockResolvedValue(1),
  tryDispatchNotification: dispatchNotifMock,
}));
vi.mock("@/server/data/repositories", () => ({
  isKitchenOnVacationDateRepo: isOnVacRepoMock,
  scheduleChefVacationAndExtendTiffinsRepo: scheduleVacRepoMock,
}));

import { AppError } from "@/lib/errors/app-error";
import { addDaysToIsoDate, getIstDateString } from "@/lib/utils/time";
import { markKitchenPayoutPaidRepo } from "@/server/data/repositories/payouts.repo";
import {
  assertKitchenNotOnVacationDate,
  scheduleChefVacation,
} from "@/server/domains/kitchens/vacations.service";
import {
  hashDeliveryPin,
  verifyDeliveryPinForDeliveredTransition,
  verifyDeliveryPinHash,
} from "@/server/domains/orders/delivery-pin.service";

describe("Delivery PIN, Chef Vacations, Payout RPC & /api/health", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetModules();
  });

  it("hashes and verifies 4-digit delivery handover PINs constant-time with rate limits & AAL2 bypass", async () => {
    const hash = hashDeliveryPin("4829", "0102030405060708");
    expect(verifyDeliveryPinHash("4829", hash)).toBe(true);
    expect(verifyDeliveryPinHash("0000", hash)).toBe(false);
    expect(verifyDeliveryPinHash("abcd", hash)).toBe(false);

    await expect(
      verifyDeliveryPinForDeliveredTransition({
        orderId: "ord-1",
        deliveryPinHash: hash,
        deliveryPin: "9999",
        isAal2Admin: false,
      })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(enforceRateLimitMock).toHaveBeenCalledWith(
      expect.objectContaining({ key: "orders:delivery_pin:ord-1", limit: 10, windowSeconds: 300 }),
      expect.any(String)
    );

    const adminBypass = await verifyDeliveryPinForDeliveredTransition({
      orderId: "ord-1",
      deliveryPinHash: hash,
      isAal2Admin: true,
    });
    expect(adminBypass.verifiedWithPin).toBe(false);
  });

  it("extends active tiffins cleanly on chef vacation and blocks single-order checkout on leave dates", async () => {
    const startDate = addDaysToIsoDate(getIstDateString(), 2);
    const endDate = addDaysToIsoDate(getIstDateString(), 3);
    authorizeMock.mockResolvedValue({ userId: "chef-user-1", roles: ["chef"] });
    getKitchenOwnerMock.mockResolvedValue({ id: "k-1", display_name: "Annapurna Rasoi" });
    scheduleVacRepoMock.mockResolvedValue({
      vacation: {
        id: "vac-1",
        start_date: startDate,
        end_date: endDate,
        reason: "Family trip",
        status: "active",
        created_at: "2026-12-03T10:00:00Z",
      },
      impactedSubscriptions: [
        {
          subscriptionId: "sub-1",
          subscriptionNumber: "SUB-001",
          customerId: "cust-1",
          pausedMealCount: 2,
          extendedUntilDate: addDaysToIsoDate(endDate, 10),
        },
      ],
      extendedMealsTotal: 2,
    });

    const res = await scheduleChefVacation({ startDate, endDate, reason: "Family trip" });
    expect(res.extendedMealsTotal).toBe(2);
    expect(res.impactedSubscriptionsCount).toBe(1);
    expect(dispatchNotifMock).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "cust-1", actionUrl: "/subscriptions/sub-1" }),
      expect.anything()
    );

    isOnVacRepoMock.mockResolvedValueOnce(true);
    await expect(assertKitchenNotOnVacationDate("k-1", startDate)).rejects.toThrow(AppError);
  });

  it("invokes single-transaction mark_kitchen_payout_paid RPC cleanly", async () => {
    const rpcSpy = vi.fn().mockResolvedValue({
      data: { id: "pay-batch-1", kitchen_id: "k-1", status: "paid", utr_reference: "NEFT9988" },
      error: null,
    });
    const fakeSvc = {
      rpc: rpcSpy,
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { owner_profile_id: "chef-owner-1", display_name: "Ghar Kitchen" },
            }),
          }),
        }),
      }),
    };

    const res = await markKitchenPayoutPaidRepo(fakeSvc as never, {
      payoutId: "pay-batch-1",
      adminId: "admin-1",
      bankReference: "NEFT9988",
      notes: "Settled via NEFT",
    });
    expect(rpcSpy).toHaveBeenCalledWith("mark_kitchen_payout_paid", {
      p_payout_id: "pay-batch-1",
      p_actor_id: "admin-1",
      p_bank_reference: "NEFT9988",
      p_notes: "Settled via NEFT",
    });
    expect(res.batch.status).toBe("paid");
    expect(res.kitchenName).toBe("Ghar Kitchen");
  });

  it("/api/health returns 200 healthy and 503 degraded without leaking Postgres internals", async () => {
    const healthyLimit = vi.fn().mockResolvedValue({ error: null });
    vi.doMock("@/server/data/supabase/service", () => ({
      createServiceRoleClient: () => ({
        from: () => ({ select: () => ({ limit: healthyLimit }) }),
      }),
    }));
    vi.doMock("@/server/data/supabase/public", () => ({ createPublicSupabaseClient: () => null }));

    const healthyRoute = await import("@/app/api/health/route");
    const okRes = await healthyRoute.GET();
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toMatchObject({
      ok: true,
      status: "healthy",
      checks: { database: "ok" },
    });

    vi.resetModules();
    vi.doMock("@/server/data/supabase/service", () => ({
      createServiceRoleClient: () => ({
        from: () => ({
          select: () => ({
            limit: vi.fn().mockResolvedValue({
              error: { message: "password authentication failed for postgres://secret@db" },
            }),
          }),
        }),
      }),
    }));
    vi.doMock("@/server/data/supabase/public", () => ({ createPublicSupabaseClient: () => null }));

    const degradedRoute = await import("@/app/api/health/route");
    const errRes = await degradedRoute.GET();
    expect(errRes.status).toBe(503);
    const errText = await errRes.text();
    expect(errText).not.toContain("secret");
    expect(errText).not.toContain("postgres://");
    expect(JSON.parse(errText)).toMatchObject({
      ok: false,
      status: "degraded",
      checks: { database: "unreachable" },
    });
  });
});
