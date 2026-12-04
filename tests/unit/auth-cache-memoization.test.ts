// tests/unit/auth-cache-memoization.test.ts
// Verifies request-scoped React.cache() deduplication within one request and isolation across requests.

import { AsyncLocalStorage } from "node:async_hooks";

import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  alsHolder,
  createServerSupabaseClientMock,
  cookiesMock,
  authorizeMock,
  listFavoriteIdsRepoMock,
  listOrderSummariesRepoMock,
  getActiveOrderRepoMock,
} = vi.hoisted(() => ({
  alsHolder: {
    als: null as {
      run: <R>(store: Map<(...args: never[]) => unknown, Map<string, unknown>>, fn: () => R) => R;
      getStore: () => Map<(...args: never[]) => unknown, Map<string, unknown>> | undefined;
    } | null,
  },
  createServerSupabaseClientMock: vi.fn(),
  cookiesMock: vi.fn(),
  authorizeMock: vi.fn(),
  listFavoriteIdsRepoMock: vi.fn(),
  listOrderSummariesRepoMock: vi.fn(),
  getActiveOrderRepoMock: vi.fn(),
}));

const requestContext = new AsyncLocalStorage<
  Map<(...args: never[]) => unknown, Map<string, unknown>>
>();
alsHolder.als = requestContext;

vi.mock("server-only", () => ({}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof ReactNamespace>();
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T): T => {
      return ((...args: Parameters<T>): ReturnType<T> => {
        const store = alsHolder.als?.getStore();
        if (!store) return fn(...args) as ReturnType<T>;
        let byArgs = store.get(fn);
        if (!byArgs) {
          byArgs = new Map();
          store.set(fn, byArgs);
        }
        const key = JSON.stringify(args) ?? "";
        if (byArgs.has(key)) {
          return byArgs.get(key) as ReturnType<T>;
        }
        const value = fn(...args);
        byArgs.set(key, value);
        return value as ReturnType<T>;
      }) as T;
    },
  };
});

vi.mock("next/headers", () => ({
  cookies: cookiesMock,
}));

vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));

vi.mock("@/server/auth/authorize", () => ({
  authorize: authorizeMock,
}));

vi.mock("@/server/data/repositories", () => ({
  listUserFavoriteKitchenIdsRepo: listFavoriteIdsRepoMock,
  listCustomerOrderSummaries: listOrderSummariesRepoMock,
  getLatestCustomerActiveOrderSummary: getActiveOrderRepoMock,
}));

import { getOptionalNavigationSession, getOptionalSessionUser } from "@/server/auth/session";
import { listOptionalUserFavoriteKitchenIds } from "@/server/domains/engagement/favorites.service";
import { resolveDiscoveryLocation } from "@/server/domains/location/request-location";
import { getOptionalCustomerActiveOrder } from "@/server/domains/orders/customer-order-tracker.service";
import { getLatestReorderBannerForOptionalUser } from "@/server/domains/orders/reorder.service";

import type * as ReactNamespace from "react";

function makeSupabase(userId: string, fullName: string, email: string) {
  const getClaims = vi.fn().mockResolvedValue({
    data: { claims: { sub: userId, email, user_metadata: {} } },
    error: null,
  });
  const rolesSpy = vi.fn().mockResolvedValue({ data: [{ role: "customer" }], error: null });
  const profileSpy = vi.fn().mockResolvedValue({ data: { full_name: fullName }, error: null });
  const client = {
    auth: { getClaims, getUser: vi.fn() },
    from: vi.fn((table: string) => {
      if (table === "user_roles") {
        return { select: () => ({ eq: () => ({ is: rolesSpy }) }) };
      }
      if (table === "profiles") {
        return { select: () => ({ eq: () => ({ maybeSingle: profileSpy }) }) };
      }
      throw new Error(`Unexpected table ${table}`);
    }),
  };
  return { client, getClaims, rolesSpy, profileSpy };
}

describe("Pillar 1B React.cache() Request-Scoped Memoization & Isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deduplicates repeated auth, profile, favorites, reorder, active-order, and cookie reads within one RSC request", async () => {
    const reqA = makeSupabase("user-a", "Aarav Sharma", "aarav@example.com");
    createServerSupabaseClientMock.mockResolvedValue(reqA.client);
    authorizeMock.mockResolvedValue({ userId: "user-a", roles: ["customer"], aal: "aal1" });
    listFavoriteIdsRepoMock.mockResolvedValue(["k-1"]);
    listOrderSummariesRepoMock.mockResolvedValue([
      {
        id: "o-1",
        order_number: "ORD-1",
        kitchen_id: "k-1",
        status: "delivered",
        grand_total_paise: 15000,
        created_at: "2026-12-01T12:00:00Z",
        kitchens: { display_name: "Mom's Tiffin", slug: "moms-tiffin" },
        order_items: [{ menu_item_id: "m-1", item_name_snapshot: "Thali", quantity: 1 }],
      },
    ]);
    getActiveOrderRepoMock.mockResolvedValue({
      id: "o-2",
      order_number: "ORD-2",
      status: "preparing",
      grand_total_paise: 20000,
      created_at: "2026-12-04T10:00:00Z",
      kitchens: { display_name: "Mom's Tiffin", slug: "moms-tiffin" },
    });
    cookiesMock.mockResolvedValue({
      get: () => undefined,
    });

    await requestContext.run(new Map(), async () => {
      const [nav1, nav2, user1, user2] = await Promise.all([
        getOptionalNavigationSession(),
        getOptionalNavigationSession(),
        getOptionalSessionUser(),
        getOptionalSessionUser(),
      ]);
      expect(nav1?.userId).toBe("user-a");
      expect(nav2).toEqual(nav1);
      expect(user1?.userId).toBe("user-a");
      expect(user2).toEqual(user1);

      const [fav1, fav2, reorder1, reorder2, active1, active2, loc1, loc2] = await Promise.all([
        listOptionalUserFavoriteKitchenIds(),
        listOptionalUserFavoriteKitchenIds(),
        getLatestReorderBannerForOptionalUser(),
        getLatestReorderBannerForOptionalUser(),
        getOptionalCustomerActiveOrder(),
        getOptionalCustomerActiveOrder(),
        resolveDiscoveryLocation({}),
        resolveDiscoveryLocation({ locality: "dwarka" }),
      ]);

      expect(fav1).toEqual(["k-1"]);
      expect(fav2).toEqual(fav1);
      expect(reorder1?.orderId).toBe("o-1");
      expect(reorder2).toEqual(reorder1);
      expect(active1?.id).toBe("o-2");
      expect(active2).toEqual(active1);
      expect(loc1).toBeNull();
      expect(loc2).toBeNull();
    });

    // Session calls share 1 client + 1 claims lookup; each distinct optional domain allocates once.
    expect(createServerSupabaseClientMock).toHaveBeenCalledTimes(4);
    expect(reqA.getClaims).toHaveBeenCalledTimes(1);
    expect(reqA.rolesSpy).toHaveBeenCalledTimes(1);
    expect(reqA.profileSpy).toHaveBeenCalledTimes(1);
    expect(listFavoriteIdsRepoMock).toHaveBeenCalledTimes(1);
    expect(listOrderSummariesRepoMock).toHaveBeenCalledTimes(1);
    expect(getActiveOrderRepoMock).toHaveBeenCalledTimes(1);
    expect(cookiesMock).toHaveBeenCalledTimes(1);
  });

  it("isolates cached user identity across distinct HTTP requests with zero cross-user leakage", async () => {
    const reqA = makeSupabase("user-a", "Aarav", "a@example.com");
    const reqB = makeSupabase("user-b", "Meera", "b@example.com");

    createServerSupabaseClientMock.mockResolvedValueOnce(reqA.client);
    const resA = await requestContext.run(new Map(), () => getOptionalNavigationSession());

    createServerSupabaseClientMock.mockResolvedValueOnce(reqB.client);
    const resB = await requestContext.run(new Map(), () => getOptionalNavigationSession());

    expect(resA?.userId).toBe("user-a");
    expect(resA?.fullName).toBe("Aarav");
    expect(resB?.userId).toBe("user-b");
    expect(resB?.fullName).toBe("Meera");
  });
});
