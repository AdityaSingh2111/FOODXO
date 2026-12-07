// tests/unit/checkout-promo-and-ssr.test.ts
// Regression tests for promo checkout precheck, Zod action errors, SSR load guards, and partial-migration fallbacks.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const { redirectMock, previewPromoMock, listOpsMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((url: string) => {
    const err = new Error(`NEXT_REDIRECT:${url}`) as Error & { digest?: string };
    err.digest = `NEXT_REDIRECT;replace;${url};307;`;
    throw err;
  }),
  previewPromoMock: vi.fn(),
  listOpsMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("@/server/domains/payments/promos.service", () => ({
  previewPromoCode: previewPromoMock,
  applyPromoCodeToCheckoutOrder: vi.fn(),
  computeAddressFingerprintHash: vi.fn(() => "hash"),
}));
vi.mock("@/server/domains/orders/cart-drafts.service", () => ({
  tryClearUserCartDraft: vi.fn(),
}));
vi.mock("@/server/auth/authorize", () => ({
  authorize: vi.fn(async () => ({
    userId: "11111111-1111-4111-8111-111111111111",
    fullName: "Test User",
    phoneE164: null,
    roles: ["customer"],
    aal: "aal1",
  })),
}));
vi.mock("@/server/domains/notifications/after-flush", () => ({
  scheduleAfterTask: vi.fn(),
  scheduleOutboxFlush: vi.fn(),
}));
vi.mock("@/server/adapters/notifications/web-push.adapter", () => ({
  isVapidPushConfigured: vi.fn(() => false),
}));
vi.mock("@/server/data/supabase/service", () => ({
  createServiceRoleClient: vi.fn(() => ({})),
}));
vi.mock("@/server/data/repositories", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    getProfileById: vi.fn(async () => null),
    getNotificationPreferencesByUserId: vi.fn(async () => {
      throw new Error('relation "public.notification_preferences" does not exist');
    }),
    countActivePushSubscriptionsForUser: vi.fn(async () => {
      throw new Error('relation "public.push_subscriptions" does not exist');
    }),
  };
});

import { AppError } from "@/lib/errors/app-error";
import { runServerAction } from "@/server/actions/action-result";
import { loadProtectedSsr } from "@/server/auth/safe-ssr-load";
import { getAdminDailyOpsSummary } from "@/server/data/repositories/admin-ops.repo";
import { getSettingsSnapshot } from "@/server/domains/identity/settings.service";
import { precheckCheckoutPromoIfPresent } from "@/server/orchestrators/checkout-promo-helper";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

describe("Prompt 31-AUDIT regressions: promo precheck, Zod surfacing & SSR guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listOpsMock.mockReset();
  });

  it("forwards kitchenId cleanly from precheckCheckoutPromoIfPresent to previewPromoCode", async () => {
    previewPromoMock.mockResolvedValue({
      code: "WELCOME50",
      title: "Welcome",
      discountPaise: 5000,
    });
    const kitchenId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const addressId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

    await precheckCheckoutPromoIfPresent({
      db: {} as TypedSupabaseClient,
      kitchenId,
      promoCode: "WELCOME50",
      subtotalPaise: 25000,
      addressId,
    });

    expect(previewPromoMock).toHaveBeenCalledWith(
      { code: "WELCOME50", kitchenId, subtotalPaise: 25000, addressId },
      expect.any(Object)
    );
  });

  it("surfaces the first descriptive Zod issue message in runServerAction", async () => {
    const schema = z.object({
      utr: z.string().regex(/^\d{12}$/, "UTR must be a 12-digit number."),
    });
    const res = await runServerAction(() => Promise.resolve(schema.parse({ utr: "bad" })));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("VALIDATION_ERROR");
      expect(res.error.message).toBe("UTR must be a 12-digit number.");
    }
  });

  it("handles auth redirects, not_found, forbidden, and DB errors safely in loadProtectedSsr", async () => {
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    await expect(
      loadProtectedSsr(
        async () => {
          throw new AppError("UNAUTHORIZED", "Sign in");
        },
        { context: "test.unauth", loginNextPath: "/orders" }
      )
    ).rejects.toThrow("NEXT_REDIRECT:/auth/login?next=%2Forders");

    await expect(
      loadProtectedSsr(
        async () => {
          throw new AppError("MFA_REQUIRED", "AAL2");
        },
        { context: "test.mfa", loginNextPath: "/admin", mfaNextPath: "/admin/payments" }
      )
    ).rejects.toThrow("NEXT_REDIRECT:/auth/mfa?next=%2Fadmin%2Fpayments");

    const forbidden = await loadProtectedSsr(
      async () => {
        throw new AppError("FORBIDDEN", "Inactive account");
      },
      { context: "test.forbid", loginNextPath: "/orders" }
    );
    expect(forbidden).toEqual({ ok: false, kind: "forbidden" });

    const notFoundRes = await loadProtectedSsr(
      async () => {
        throw new AppError("NOT_FOUND", "No kitchen");
      },
      { context: "test.notfound", loginNextPath: "/chef" }
    );
    expect(notFoundRes).toEqual({ ok: false, kind: "not_found" });

    const crashed = await loadProtectedSsr(
      async () => {
        throw new Error('relation "public.promo_codes" does not exist');
      },
      { context: "admin.promos", loginNextPath: "/admin/promos" }
    );
    expect(crashed).toEqual({ ok: false, kind: "unavailable" });
    expect(stderrSpy).toHaveBeenCalledWith(
      "[ssr-guard] context=admin.promos code=UNEXPECTED_ERROR\n"
    );

    stderrSpy.mockRestore();
  });

  it("degrades individual failed KPI counts gracefully in getAdminDailyOpsSummary", async () => {
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const mockDb = {
      from: (table: string) => {
        const makeFilterChain = (filters: Record<string, string>) => ({
          eq: (col: string, val: string) => makeFilterChain({ ...filters, [col]: val }),
          in: async () =>
            table === "webhook_events"
              ? {
                  count: null,
                  error: { code: "42703", message: "column status does not exist" },
                }
              : { count: 3, error: null },
          then: (resolve: (v: unknown) => void) => {
            if (table === "webhook_events") {
              resolve({
                count: null,
                error: { code: "42703", message: "column status does not exist" },
              });
              return;
            }
            if (table === "subscription_meal_days") {
              const mealCounts: Record<string, number> = {
                scheduled: 2,
                delivered: 1,
                skipped: 0,
              };
              resolve({ count: mealCounts[filters.status ?? ""] ?? 0, error: null });
              return;
            }
            resolve({ count: 3, error: null });
          },
        });
        return {
          select: () => makeFilterChain({}),
        };
      },
    } as unknown as TypedSupabaseClient;

    const summary = await getAdminDailyOpsSummary(mockDb, "2026-12-03");
    expect(summary.activeSubscriptions).toBe(3);
    expect(summary.todayMealsScheduled).toBe(2);
    expect(summary.todayMealsDelivered).toBe(1);
    expect(summary.todayMealsSkipped).toBe(0);
    expect(summary.failedWebhookCount).toBe(0);
    expect(stderrSpy).toHaveBeenCalled();
    stderrSpy.mockRestore();
  });

  it("degrades getSettingsSnapshot cleanly when notification_preferences or push tables fail", async () => {
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const mockDb = {
      auth: {
        getUser: async () => ({ data: { user: { email: "test@example.com" } }, error: null }),
        mfa: { listFactors: async () => ({ data: { totp: [], all: [] } }) },
      },
    } as unknown as TypedSupabaseClient;

    const snapshot = await getSettingsSnapshot(mockDb);
    expect(snapshot.email).toBe("test@example.com");
    expect(snapshot.activePushDevices).toBe(0);
    expect(snapshot.preferences.inAppEnabled).toBe(true);
    expect(snapshot.preferences.marketingOptIn).toBe(false);
    stderrSpy.mockRestore();
  });
});
