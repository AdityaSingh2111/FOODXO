// tests/unit/batch25-cleanup.test.ts
// Unit tests for Batch 2.5 optimizations: order-detail query deduplication,
// DB-side admin ops subscription counts, and shared Upstash/unstable_cache geocoding cache.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  authorizeMock,
  getOrderByIdMock,
  listHistoryMock,
  getPaymentMock,
  listRefundsMock,
  getDeliveryPinMock,
  getReviewMock,
  getKitchenByOwnerMock,
  nextCacheMock,
} = vi.hoisted(() => ({
  authorizeMock: vi.fn(),
  getOrderByIdMock: vi.fn(),
  listHistoryMock: vi.fn().mockResolvedValue([]),
  getPaymentMock: vi.fn().mockResolvedValue(null),
  listRefundsMock: vi.fn().mockResolvedValue([]),
  getDeliveryPinMock: vi.fn().mockResolvedValue("4829"),
  getReviewMock: vi.fn().mockResolvedValue(null),
  getKitchenByOwnerMock: vi.fn().mockResolvedValue(null),
  nextCacheMock: {
    unstable_cache: vi.fn((fn: () => Promise<unknown>) => fn),
    revalidateTag: vi.fn(),
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => nextCacheMock);
vi.mock("@/server/auth/authorize", () => ({ authorize: authorizeMock }));
vi.mock("@/server/data/supabase/server", () => ({ createServerSupabaseClient: async () => ({}) }));
vi.mock("@/server/data/supabase/service", () => ({ createServiceRoleClient: () => ({}) }));
vi.mock("@/server/domains/kitchens/kitchens.service", () => ({
  getChefOwnKitchen: vi.fn(),
}));
vi.mock("@/server/domains/operations/operations.service", () => ({
  getEffectiveRuntimeConfig: vi.fn(),
  getOpsAlertRuntimeFlags: vi.fn(),
}));
vi.mock("@/server/domains/notifications/notification-bus.service", () => ({
  dispatchToActiveAdmins: vi.fn(),
  tryDispatchNotification: vi.fn(),
}));
vi.mock("@/server/data/repositories", () => ({
  expireUnpaidOrdersRpc: vi.fn(),
  getApprovedKitchenById: vi.fn(),
  getCustomerOrderDeliveryPinRepo: getDeliveryPinMock,
  getKitchenByOwnerId: getKitchenByOwnerMock,
  getKitchenOwnerProfileId: vi.fn(),
  getKitchenReviewByIdRepo: vi.fn(),
  getKitchenReviewByOrderIdRepo: getReviewMock,
  getKitchenSlugById: vi.fn(),
  getOrderByIdWithItems: getOrderByIdMock,
  getOrderWalletReversedPaise: vi.fn().mockResolvedValue(0),
  getPaymentByOrderId: getPaymentMock,
  getScheduleWithItems: vi.fn(),
  insertAuditLog: vi.fn(),
  insertKitchenReviewRepo: vi.fn(),
  isKitchenOnVacationDateRepo: vi.fn(),
  listCustomerOrders: vi.fn(),
  listCustomerOrderSummaries: vi.fn(),
  listKitchenOrders: vi.fn(),
  listKitchenOrderSummaries: vi.fn(),
  listKitchenReviewsForModerationRepo: vi.fn(),
  listOrderStatusHistory: listHistoryMock,
  listPendingManualRefunds: vi.fn(),
  listPendingManualRefundsWithOrders: vi.fn(),
  listPendingManualUpiPayments: vi.fn(),
  listPendingManualUpiPaymentsWithOrders: vi.fn(),
  listRefundsByOrderId: listRefundsMock,
  manageManualRefund: vi.fn(),
  saveChefReviewReplyRepo: vi.fn(),
  scheduleChefVacationAndExtendTiffinsRepo: vi.fn(),
  setKitchenReviewHiddenRepo: vi.fn(),
  submitManualUpiUtr: vi.fn(),
  transitionOrderStatus: vi.fn(),
  verifyManualUpiPayment: vi.fn(),
  withServerIdempotency: vi.fn(),
}));

import { getAdminDailyOpsSummary } from "@/server/data/repositories/admin-ops.repo";
import { getCustomerOrderReview } from "@/server/domains/engagement/reviews.service";
import {
  resetGeocodingCachesForTests,
  reverseGeocodeCoordinates,
  searchLocationsByQuery,
} from "@/server/domains/location/geocoding.service";
import { getAuthorizedOrderDeliveryPin } from "@/server/domains/orders/delivery-pin.service";
import {
  getAuthorizedOrderDetail,
  listAuthorizedOrderHistory,
} from "@/server/domains/orders/orders.service";
import { getAuthorizedOrderPayment } from "@/server/domains/payments/payments.service";
import { listAuthorizedOrderRefunds } from "@/server/domains/payments/refunds.service";

import type { OrderWithItems } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const ORDER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_ORDER_ID = "99999999-9999-4999-8999-999999999999";
const KITCHEN_ID = "22222222-2222-4222-8222-222222222222";
const CUSTOMER_ID = "33333333-3333-4333-8333-333333333333";
const STRANGER_ID = "44444444-4444-4444-8444-444444444444";

function makeOrder(overrides: Partial<OrderWithItems> = {}): OrderWithItems {
  return {
    id: ORDER_ID,
    customer_id: CUSTOMER_ID,
    kitchen_id: KITCHEN_ID,
    schedule_id: "55555555-5555-4555-8555-555555555555",
    status: "out_for_delivery",
    grand_total_paise: 25000,
    wallet_applied_paise: 0,
    order_number: "ORD-2026-0001",
    items: [],
    ...overrides,
    // Minimal test fixture casting: authorization helpers only read core IDs, status, and totals.
  } as unknown as OrderWithItems;
}

describe("Batch 2.5 Cleanup & Performance Optimizations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetGeocodingCachesForTests();
    authorizeMock.mockResolvedValue({
      userId: CUSTOMER_ID,
      fullName: "Customer User",
      phoneE164: "+919876543210",
      roles: ["customer"],
      aal: "aal1",
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("reuses a preauthorized order across all /orders/[id] readers with 0 extra DB reads and preserves auth guards", async () => {
    const order = makeOrder();
    getOrderByIdMock.mockResolvedValue(order);

    // Minimal Supabase client mock suffices here since authorization and repositories are mocked.
    const dbClient = {} as TypedSupabaseClient;
    const resolved = await getAuthorizedOrderDetail(ORDER_ID, dbClient);
    expect(resolved.id).toBe(ORDER_ID);
    expect(getOrderByIdMock).toHaveBeenCalledTimes(1);

    await Promise.all([
      listAuthorizedOrderHistory(ORDER_ID, dbClient, resolved),
      getAuthorizedOrderPayment(ORDER_ID, dbClient, resolved),
      listAuthorizedOrderRefunds(ORDER_ID, dbClient, resolved),
      getAuthorizedOrderDeliveryPin(ORDER_ID, dbClient, resolved),
      getCustomerOrderReview(ORDER_ID, dbClient, resolved),
    ]);

    expect(getOrderByIdMock).toHaveBeenCalledTimes(1);
    expect(listHistoryMock).toHaveBeenCalledWith(dbClient, ORDER_ID);
    expect(getPaymentMock).toHaveBeenCalledWith(dbClient, ORDER_ID);
    expect(listRefundsMock).toHaveBeenCalledWith(dbClient, ORDER_ID);
    expect(getDeliveryPinMock).toHaveBeenCalledWith(dbClient, ORDER_ID);
    expect(getReviewMock).toHaveBeenCalledWith(dbClient, ORDER_ID);

    // Mismatched order ID must fail closed even when preauthorizedOrder is supplied.
    await expect(
      getAuthorizedOrderPayment(OTHER_ORDER_ID, dbClient, resolved)
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await getAuthorizedOrderDeliveryPin(OTHER_ORDER_ID, dbClient, resolved)).toBeNull();
    expect(await getCustomerOrderReview(OTHER_ORDER_ID, dbClient, resolved)).toBeNull();

    // Non-owner stranger must still be blocked even with a preauthorized order argument.
    authorizeMock.mockResolvedValue({
      userId: STRANGER_ID,
      fullName: "Other User",
      phoneE164: null,
      roles: ["customer"],
      aal: "aal1",
    });
    await expect(listAuthorizedOrderHistory(ORDER_ID, dbClient, resolved)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await getAuthorizedOrderDeliveryPin(ORDER_ID, dbClient, resolved)).toBeNull();
    expect(await getCustomerOrderReview(ORDER_ID, dbClient, resolved)).toBeNull();
  });

  it("queries subscription_meal_days via DB-side head count queries instead of downloading rows", async () => {
    const selectArgs: Array<{
      readonly table: string;
      readonly columns: string;
      readonly head: boolean | undefined;
    }> = [];
    const seenStatuses: string[] = [];

    // Minimal Supabase client stub implementing only `.from().select().eq().in()` for ops KPI tests.
    const mockDb = {
      from: (table: string) => ({
        select: (
          columns: string,
          options?: { readonly count?: string; readonly head?: boolean }
        ) => {
          selectArgs.push({ table, columns, head: options?.head });
          const makeChain = (filters: Record<string, string>) => ({
            eq: (col: string, val: string) => {
              if (table === "subscription_meal_days" && col === "status") {
                seenStatuses.push(val);
              }
              return makeChain({ ...filters, [col]: val });
            },
            in: async () => ({ count: 4, error: null }),
            then: (resolve: (v: unknown) => void) => {
              if (table === "subscription_meal_days") {
                const counts: Record<string, number> = {
                  scheduled: 12,
                  delivered: 9,
                  skipped: 2,
                };
                resolve({ count: counts[filters.status ?? ""] ?? 0, error: null });
                return;
              }
              resolve({ count: 5, error: null });
            },
          });
          return makeChain({});
        },
      }),
    } as unknown as TypedSupabaseClient;

    const summary = await getAdminDailyOpsSummary(mockDb, "2026-12-07");

    const mealDaySelects = selectArgs.filter((entry) => entry.table === "subscription_meal_days");
    expect(mealDaySelects).toHaveLength(3);
    expect(mealDaySelects.every((entry) => entry.head === true && entry.columns === "id")).toBe(
      true
    );
    expect(seenStatuses.sort()).toEqual(["delivered", "scheduled", "skipped"]);
    expect(summary.todayMealsScheduled).toBe(12);
    expect(summary.todayMealsDelivered).toBe(9);
    expect(summary.todayMealsSkipped).toBe(2);
  });

  it("shares geocoding cache via Upstash Redis & unstable_cache without caching transient failures", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "upstash_secret_token");

    const fetchMock = vi
      .fn<typeof fetch>()
      // 1st call: Redis GET returns cache hit for reverse geocode
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              result: JSON.stringify({ areaLabel: "Indiranagar, Bengaluru", postalCode: "560038" }),
            },
          ]),
          { status: 200 }
        )
      )
      // 2nd call: Redis GET miss for search
      .mockResolvedValueOnce(new Response(JSON.stringify([{ result: null }]), { status: 200 }))
      // 3rd call: Nominatim search success
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              lat: "12.9716",
              lon: "77.5946",
              display_name: "Koramangala, Bengaluru, Karnataka, India",
              name: "Koramangala",
              address: { suburb: "Koramangala", city: "Bengaluru", postcode: "560034" },
            },
          ]),
          { status: 200 }
        )
      )
      // 4th call: Redis SET response
      .mockResolvedValueOnce(new Response(JSON.stringify([{ result: "OK" }]), { status: 200 }));

    vi.stubGlobal("fetch", fetchMock);

    const reverseHit = await reverseGeocodeCoordinates(12.978, 77.641);
    expect(reverseHit).toEqual({ areaLabel: "Indiranagar, Bengaluru", postalCode: "560038" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(nextCacheMock.unstable_cache).toHaveBeenCalledTimes(1);

    const searchRes = await searchLocationsByQuery("Koramangala");
    expect(searchRes).toEqual([
      {
        label: "Koramangala",
        sublabel: "Koramangala, Bengaluru, Karnataka, India",
        lat: 12.9716,
        lng: 77.5946,
        postalCode: "560034",
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    const setCallInit = fetchMock.mock.calls[3]?.[1];
    expect(String(setCallInit?.body)).toContain('"SET","geo:search:koramangala"');

    // Transient Nominatim 503 failure must return fallback WITHOUT writing to Redis or L1 cache.
    resetGeocodingCachesForTests();
    const errorFetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify([{ result: null }]), { status: 200 }))
      .mockResolvedValueOnce(new Response("upstream unavailable", { status: 503 }));
    vi.stubGlobal("fetch", errorFetchMock);

    const failed = await reverseGeocodeCoordinates(13.0, 77.5);
    expect(failed).toEqual({ areaLabel: "Selected Location", postalCode: null });
    expect(errorFetchMock).toHaveBeenCalledTimes(2);
  });
});
