// tests/unit/growth-nudges-and-cart.test.ts
// Unit tests for IST opt-in growth nudge windows/cron and OAuth-safe /api/cart/draft + localStorage backup.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  authorizeMock,
  assertSameOriginMock,
  enforceRateLimitMock,
  checkRateLimitMock,
  assertCronAuthorizedMock,
  dispatchNotifMock,
  repoMocks,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  assertSameOriginMock: vi.fn(),
  enforceRateLimitMock: vi.fn().mockResolvedValue(undefined),
  checkRateLimitMock: vi
    .fn()
    .mockResolvedValue({ allowed: true, remaining: 59, resetAt: Date.now() + 60000 }),
  assertCronAuthorizedMock: vi.fn(),
  dispatchNotifMock: vi.fn().mockResolvedValue({ inAppWritten: true, emailQueued: false }),
  repoMocks: {
    getAllRuntimeConfigs: vi.fn(),
    listMarketingOptedInActiveUserIdsRepo: vi.fn(),
    listUserIdsWithOrdersSinceRepo: vi.fn(),
    listFavoriteNudgeTargetsRepo: vi.fn(),
    listWeeklyReorderCandidatesRepo: vi.fn(),
    getCartDraftByUserIdRepo: vi.fn(),
    upsertCartDraftRepo: vi.fn(),
    deleteCartDraftByUserIdRepo: vi.fn(),
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/security/origin-guard", () => ({
  assertSameOriginRequest: assertSameOriginMock,
}));
vi.mock("@/server/security/cron-auth", () => ({ assertCronAuthorized: assertCronAuthorizedMock }));
vi.mock("@/server/security/rate-limit", () => ({
  enforceActionRateLimit: enforceRateLimitMock,
  checkRateLimit: checkRateLimitMock,
  buildRateLimitHeaders: () => ({}),
}));
vi.mock("@/server/domains/notifications/notification-bus.service", () => ({
  tryDispatchNotification: dispatchNotifMock,
}));
vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/server/data/supabase/service", () => ({
  createServiceRoleClient: vi.fn().mockReturnValue({}),
}));
vi.mock("@/server/data/repositories", () => repoMocks);

import {
  DELETE as deleteCartDraft,
  GET as getCartDraft,
  PUT as putCartDraft,
} from "@/app/api/cart/draft/route";
import { GET as getGrowthCron, POST as postGrowthCron } from "@/app/api/cron/growth-nudges/route";
import { AppError } from "@/lib/errors/app-error";
import {
  evaluateIstNudgeWindows,
  runOptInGrowthNudges,
} from "@/server/domains/notifications/growth-nudges.service";

const KITCHEN_ID = "11111111-1111-4111-8111-111111111111";
const ITEM_ID = "22222222-2222-4222-8222-222222222222";

describe("Opt-in IST growth nudges & persistent /api/cart/draft API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authorizeMock.mockResolvedValue({ userId: "cust-1", roles: ["customer"], aal: "aal1" });
    repoMocks.getAllRuntimeConfigs.mockResolvedValue([
      { key: "growth.nudgesEnabled", value: true },
    ]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("evaluates exact IST windows for lunch cutoff, dinner cutoff, and Fri/Sun weekly reorder", () => {
    // 10:45 IST = 05:15 UTC
    expect(evaluateIstNudgeWindows(new Date("2026-12-03T05:15:00Z"))).toEqual(["lunch_cutoff"]);
    // 17:50 IST = 12:20 UTC
    expect(evaluateIstNudgeWindows(new Date("2026-12-03T12:20:00Z"))).toEqual(["dinner_cutoff"]);
    // Friday 2026-12-04 19:00 IST = 13:30 UTC
    expect(evaluateIstNudgeWindows(new Date("2026-12-04T13:30:00Z"))).toEqual(["weekly_reorder"]);
    // Thursday 2026-12-03 19:00 IST (not Fri/Sun)
    expect(evaluateIstNudgeWindows(new Date("2026-12-03T13:30:00Z"))).toEqual([]);
  });

  it("dispatches marketing cutoff nudges strictly to opted-in users who have not ordered today", async () => {
    repoMocks.listMarketingOptedInActiveUserIdsRepo.mockResolvedValue(["user-a", "user-b"]);
    repoMocks.listUserIdsWithOrdersSinceRepo.mockResolvedValue(new Set(["user-a"]));
    repoMocks.listFavoriteNudgeTargetsRepo.mockResolvedValue(
      new Map([["user-b", { kitchenName: "Sunita Rasoi", kitchenSlug: "sunita-rasoi" }]])
    );

    const summary = await runOptInGrowthNudges({ now: new Date("2026-12-03T05:15:00Z") });
    expect(summary.dispatched).toBe(1);
    expect(dispatchNotifMock).toHaveBeenCalledTimes(1);
    expect(dispatchNotifMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-b",
        category: "marketing",
        dedupeKey: "nudge:lunch_cutoff:2026-12-03:user-b",
      }),
      expect.any(Object)
    );
  });

  it("counts push-only growth nudge deliveries once and skips repeat ticks cleanly", async () => {
    repoMocks.listMarketingOptedInActiveUserIdsRepo.mockResolvedValue(["user-b"]);
    repoMocks.listUserIdsWithOrdersSinceRepo.mockResolvedValue(new Set());
    repoMocks.listFavoriteNudgeTargetsRepo.mockResolvedValue(
      new Map([["user-b", { kitchenName: "Sunita Rasoi", kitchenSlug: "sunita-rasoi" }]])
    );

    dispatchNotifMock
      .mockResolvedValueOnce({ inAppWritten: false, emailQueued: false, pushScheduled: true })
      .mockResolvedValueOnce({ inAppWritten: false, emailQueued: false });

    const first = await runOptInGrowthNudges({ now: new Date("2026-12-03T05:00:00Z") });
    const second = await runOptInGrowthNudges({ now: new Date("2026-12-03T05:30:00Z") });

    expect(first).toMatchObject({ dispatched: 1, skipped: 0 });
    expect(second).toMatchObject({ dispatched: 0, skipped: 1 });
  });

  it("enforces cron authorization and no-store cache headers on /api/cron/growth-nudges", async () => {
    assertCronAuthorizedMock.mockImplementationOnce(() => {
      throw new AppError("UNAUTHORIZED", "Unauthorized");
    });
    const denied = await getGrowthCron(new Request("https://foodxo.in/api/cron/growth-nudges"));
    expect(denied.status).toBe(401);
    expect(denied.headers.get("Cache-Control")).toBe("no-store");

    assertCronAuthorizedMock.mockImplementation(() => undefined);
    repoMocks.listMarketingOptedInActiveUserIdsRepo.mockResolvedValue([]);
    const ok = await postGrowthCron(
      new Request("https://foodxo.in/api/cron/growth-nudges", { method: "POST" })
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Cache-Control")).toBe("no-store");
  });

  it("saves, reads, and deletes /api/cart/draft with same-origin enforcement and no-store headers", async () => {
    repoMocks.upsertCartDraftRepo.mockResolvedValue({
      kitchen_id: KITCHEN_ID,
      meal_slot: "lunch",
      service_date: null,
      items: [
        {
          menuScheduleItemId: ITEM_ID,
          name: "Thali",
          unitPricePaise: 15000,
          dietaryType: "veg",
          maxAllowed: 5,
          quantity: 2,
        },
      ],
      promo_code: null,
      updated_at: "2026-12-03T10:00:00Z",
    });

    const putRes = await putCartDraft(
      new Request("https://foodxo.in/api/cart/draft", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kitchenId: KITCHEN_ID,
          mealSlot: "lunch",
          items: [
            {
              menuScheduleItemId: ITEM_ID,
              name: "Thali",
              unitPricePaise: 15000,
              dietaryType: "veg",
              maxAllowed: 5,
              quantity: 2,
            },
          ],
        }),
      })
    );
    expect(putRes.status).toBe(200);
    expect(putRes.headers.get("Cache-Control")).toBe("no-store");
    expect(assertSameOriginMock).toHaveBeenCalledTimes(1);

    repoMocks.getCartDraftByUserIdRepo.mockResolvedValue({
      kitchen_id: KITCHEN_ID,
      meal_slot: "lunch",
      service_date: null,
      items: [
        {
          menuScheduleItemId: ITEM_ID,
          name: "Thali",
          unitPricePaise: 15000,
          dietaryType: "veg",
          maxAllowed: 5,
          quantity: 2,
        },
      ],
      promo_code: null,
      updated_at: "2026-12-03T10:00:00Z",
    });
    const getRes = await getCartDraft();
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("Cache-Control")).toBe("no-store");

    const delRes = await deleteCartDraft(
      new Request("https://foodxo.in/api/cart/draft", { method: "DELETE" })
    );
    expect(delRes.status).toBe(200);
    expect(repoMocks.deleteCartDraftByUserIdRepo).toHaveBeenCalledTimes(1);
  });
});
