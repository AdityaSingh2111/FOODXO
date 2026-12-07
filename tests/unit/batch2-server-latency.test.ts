// tests/unit/batch2-server-latency.test.ts
// Unit tests verifying Batch 2 React.cache() authorize() deduplication, parallel lookups, and N+1 batching.

import { AsyncLocalStorage } from "node:async_hooks";

import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  alsHolder,
  createServerSupabaseClientMock,
  createPublicSupabaseClientMock,
  createServiceRoleClientMock,
} = vi.hoisted(() => ({
  alsHolder: {
    als: null as {
      run: <R>(store: Map<(...args: never[]) => unknown, Map<unknown, unknown>>, fn: () => R) => R;
      getStore: () => Map<(...args: never[]) => unknown, Map<unknown, unknown>> | undefined;
    } | null,
  },
  createServerSupabaseClientMock: vi.fn(),
  createPublicSupabaseClientMock: vi.fn(),
  createServiceRoleClientMock: vi.fn(),
}));

const requestCacheContext = new AsyncLocalStorage<
  Map<(...args: never[]) => unknown, Map<unknown, unknown>>
>();
alsHolder.als = requestCacheContext;

const CACHE_RESULT_KEY = Symbol("cache_result");

function resolveReferentialNode(
  root: Map<unknown, unknown>,
  args: readonly unknown[]
): Map<unknown, unknown> {
  let cursor = root;
  for (const arg of args) {
    let next = cursor.get(arg);
    if (!(next instanceof Map)) {
      next = new Map<unknown, unknown>();
      cursor.set(arg, next);
    }
    cursor = next as Map<unknown, unknown>; // Safe: Map tree node created and owned exclusively here.
  }
  return cursor;
}

vi.mock("server-only", () => ({}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof ReactNamespace>();
  return {
    ...actual,
    cache: <T extends (...args: never[]) => unknown>(fn: T): T => {
      return ((...args: Parameters<T>): ReturnType<T> => {
        const store = alsHolder.als?.getStore();
        if (!store) return fn(...args) as ReturnType<T>;
        let fnTree = store.get(fn);
        if (!fnTree) {
          fnTree = new Map<unknown, unknown>();
          store.set(fn, fnTree);
        }
        const leaf = resolveReferentialNode(fnTree, args);
        if (leaf.has(CACHE_RESULT_KEY)) {
          return leaf.get(CACHE_RESULT_KEY) as ReturnType<T>;
        }
        const value = fn(...args);
        leaf.set(CACHE_RESULT_KEY, value);
        return value as ReturnType<T>;
      }) as T;
    },
  };
});

vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>) => fn,
  revalidateTag: vi.fn(),
}));

vi.mock("@/server/data/supabase/server", () => ({
  createServerSupabaseClient: createServerSupabaseClientMock,
}));

vi.mock("@/server/data/supabase/public", () => ({
  createPublicSupabaseClient: createPublicSupabaseClientMock,
}));

vi.mock("@/server/data/supabase/service", () => ({
  createServiceRoleClient: createServiceRoleClientMock,
}));

import { authorize } from "@/server/auth/authorize";
import { getVerifiedSessionUser } from "@/server/auth/session";
import { lookupAuthUserEmailsByIdsRepo } from "@/server/data/repositories/auth-emails.repo";
import { listAllKitchenPayoutStatesRepo } from "@/server/data/repositories/payouts-queries.repo";
import { getPublicManualUpiInstructions } from "@/server/domains/operations/operations.service";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";
import type * as ReactNamespace from "react";

interface DeferredHandle<T> {
  readonly promise: Promise<T>;
  resolve: (value: T) => void;
}

function makeDeferred<T>(): DeferredHandle<T> {
  let resolveFn: ((value: T) => void) | undefined;
  const promise = new Promise<T>((resolve) => {
    resolveFn = resolve;
  });
  return {
    promise,
    resolve: (value: T) => {
      resolveFn?.(value);
    },
  };
}

function makeAuthClient(options: {
  readonly userId: string;
  readonly email: string;
  readonly fullName: string;
  readonly roles: readonly string[];
  readonly aal: "aal1" | "aal2";
  readonly deferParallelLookups?: boolean;
}) {
  const getUser = vi.fn().mockResolvedValue({
    data: { user: { id: options.userId, email: options.email, user_metadata: {} } },
    error: null,
  });

  const profileDef = makeDeferred<{
    readonly data: {
      readonly id: string;
      readonly full_name: string;
      readonly phone_e164: string;
      readonly is_active: boolean;
    };
    readonly error: null;
  }>();
  const rolesDef = makeDeferred<{
    readonly data: readonly { readonly role: string }[];
    readonly error: null;
  }>();
  const aalDef = makeDeferred<{
    readonly data: { readonly currentLevel: "aal1" | "aal2"; readonly nextLevel: "aal1" | "aal2" };
    readonly error: null;
  }>();

  const aalSpy = vi.fn(() =>
    options.deferParallelLookups
      ? aalDef.promise
      : Promise.resolve({
          data: { currentLevel: options.aal, nextLevel: options.aal },
          error: null,
        })
  );
  const profileSpy = vi.fn(() =>
    options.deferParallelLookups
      ? profileDef.promise
      : Promise.resolve({
          data: {
            id: options.userId,
            full_name: options.fullName,
            phone_e164: "+919876543210",
            is_active: true,
          },
          error: null,
        })
  );
  const rolesSpy = vi.fn(() =>
    options.deferParallelLookups
      ? rolesDef.promise
      : Promise.resolve({
          data: options.roles.map((role) => ({ role })),
          error: null,
        })
  );

  const client = {
    auth: {
      getUser,
      mfa: {
        getAuthenticatorAssuranceLevel: aalSpy,
      },
    },
    from: vi.fn((table: string) => {
      if (table === "profiles") {
        return { select: () => ({ eq: () => ({ maybeSingle: profileSpy }) }) };
      }
      if (table === "user_roles") {
        return { select: () => ({ eq: () => ({ is: rolesSpy }) }) };
      }
      throw new Error(`Unexpected table: ${table}`);
    }),
  } as unknown as TypedSupabaseClient; // Safe: unit-test stub implements exercised Supabase methods.

  return {
    client,
    getUser,
    profileSpy,
    rolesSpy,
    aalSpy,
    resolveDeferred: () => {
      profileDef.resolve({
        data: {
          id: options.userId,
          full_name: options.fullName,
          phone_e164: "+919876543210",
          is_active: true,
        },
        error: null,
      });
      rolesDef.resolve({
        data: options.roles.map((role) => ({ role })),
        error: null,
      });
      aalDef.resolve({
        data: { currentLevel: options.aal, nextLevel: options.aal },
        error: null,
      });
    },
  };
}

describe("Batch 2 Server Auth Deduplication, Parallelization & N+1 Batching", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("memoizes authorize() + getUser() per request, runs profile/role/MFA in parallel, and preserves role/aal2 guards", async () => {
    const aal1Stub = makeAuthClient({
      userId: "user-1",
      email: "ops@example.com",
      fullName: "Ops User",
      roles: ["customer", "admin"],
      aal: "aal1",
      deferParallelLookups: true,
    });
    const aal2Stub = makeAuthClient({
      userId: "admin-2",
      email: "admin@example.com",
      fullName: "Super Admin",
      roles: ["admin"],
      aal: "aal2",
    });

    await requestCacheContext.run(new Map(), async () => {
      createServerSupabaseClientMock.mockResolvedValue(aal1Stub.client);

      const pendingAuth = authorize();
      await vi.waitFor(() => {
        expect(aal1Stub.profileSpy).toHaveBeenCalledTimes(1);
        expect(aal1Stub.rolesSpy).toHaveBeenCalledTimes(1);
        expect(aal1Stub.aalSpy).toHaveBeenCalledTimes(1);
      });

      aal1Stub.resolveDeferred();
      const firstActor = await pendingAuth;
      expect(firstActor.userId).toBe("user-1");

      // Subsequent calls on the same request reuse cached verification yet enforce role/AAL2 independently.
      const sessionUser = await getVerifiedSessionUser();
      expect(sessionUser?.userId).toBe("user-1");

      await expect(authorize({ requiredRole: "chef" })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      await expect(authorize({ requiredRole: "admin" })).rejects.toMatchObject({
        code: "MFA_REQUIRED",
      });

      expect(aal1Stub.getUser).toHaveBeenCalledTimes(1);
      expect(aal1Stub.profileSpy).toHaveBeenCalledTimes(1);
      expect(aal1Stub.rolesSpy).toHaveBeenCalledTimes(1);
      expect(aal1Stub.aalSpy).toHaveBeenCalledTimes(1);

      // bypassCache forces a live re-query cleanly.
      await authorize({ bypassCache: true });
      expect(aal1Stub.getUser).toHaveBeenCalledTimes(2);
    });

    // Separate request context resolves an independent actor without cross-request leakage.
    await requestCacheContext.run(new Map(), async () => {
      createServerSupabaseClientMock.mockResolvedValue(aal2Stub.client);
      const adminActor = await authorize({ requiredRole: "admin", requireAdminAal2: true });
      expect(adminActor.userId).toBe("admin-2");
      expect(adminActor.aal).toBe("aal2");
    });
  });

  it("computes payout settlement states across all approved kitchens in 11 batched queries instead of N+1", async () => {
    const tableCalls: string[] = [];

    const mkChain = <T>(rows: T) => {
      const result = Promise.resolve({ data: rows, error: null });
      const chain = {
        eq: () => chain,
        in: () => chain,
        order: () => chain,
        limit: () => result,
        then: result.then.bind(result),
        catch: result.catch.bind(result),
      };
      return chain;
    };

    const kitchens = [
      { id: "k-1", display_name: "Kitchen One", owner_profile_id: "u-1", commission_bps: 1500 },
      { id: "k-2", display_name: "Kitchen Two", owner_profile_id: "u-2", commission_bps: 1000 },
      { id: "k-3", display_name: "Kitchen Three", owner_profile_id: "u-3", commission_bps: 1200 },
    ];
    const orders = [
      {
        id: "o-1",
        kitchen_id: "k-1",
        order_number: "ORD-1",
        subtotal_paise: 20000,
        packaging_fee_paise: 1000,
        platform_fee_paise: 3000,
        kitchen_net_paise: 17000,
        grand_total_paise: 24000,
        created_at: "2026-12-01T10:00:00Z",
      },
      {
        id: "o-2",
        kitchen_id: "k-2",
        order_number: "ORD-2",
        subtotal_paise: 30000,
        packaging_fee_paise: 0,
        platform_fee_paise: 3000,
        kitchen_net_paise: 27000,
        grand_total_paise: 33000,
        created_at: "2026-12-02T10:00:00Z",
      },
    ];
    const subs = [
      {
        id: "s-1",
        kitchen_id: "k-3",
        subscription_number: "SUB-1",
        total_paise: 100000,
        start_date: "2026-12-02",
        status: "active",
      },
    ];

    const svcMock = {
      from: vi.fn((table: string) => {
        tableCalls.push(table);
        if (table === "kitchens") return { select: () => mkChain(kitchens) };
        if (table === "orders") return { select: () => mkChain(orders) };
        if (table === "tiffin_subscriptions") return { select: () => mkChain(subs) };
        if (table === "kitchen_payouts") return { select: () => mkChain([]) };
        if (table === "kitchen_payout_adjustments") return { select: () => mkChain([]) };
        if (table === "payments") {
          return {
            select: (cols: string) =>
              mkChain(
                cols === "order_id"
                  ? [{ order_id: "o-1" }, { order_id: "o-2" }]
                  : [{ subscription_id: "s-1" }]
              ),
          };
        }
        if (table === "kitchen_payout_orders") return { select: () => mkChain([]) };
        if (table === "kitchen_payout_subscriptions") return { select: () => mkChain([]) };
        if (table === "refunds") return { select: () => mkChain([]) };
        throw new Error(`Unexpected table: ${table}`);
      }),
    } as unknown as TypedSupabaseClient; // Safe: unit-test stub implements PostgREST query chains.

    const overview = await listAllKitchenPayoutStatesRepo(svcMock);
    expect(tableCalls).toHaveLength(11);
    expect(overview.states.map((s) => [s.kitchenId, s.summary.netPayablePaise])).toEqual([
      ["k-1", 18000],
      ["k-2", 27000],
      ["k-3", 88000],
    ]);
  });

  it("batches auth admin email lookups via paginated listUsers for large queues and targeted getUserById for tiny queues", async () => {
    const getUserByIdMock = vi.fn().mockImplementation(async (uid: string) => ({
      data: { user: { id: uid, email: `${uid}@example.com` } },
      error: null,
    }));
    const listUsersMock = vi.fn().mockResolvedValue({
      data: {
        users: [
          { id: "u-1", email: "u-1@batch.test" },
          { id: "u-2", email: "u-2@batch.test" },
          { id: "u-3", email: "u-3@batch.test" },
          { id: "u-4", email: "u-4@batch.test" },
          { id: "u-5", email: "u-5@batch.test" },
          { id: "u-6", email: "u-6@batch.test" },
        ],
      },
      error: null,
    });
    const svc = {
      auth: { admin: { listUsers: listUsersMock, getUserById: getUserByIdMock } },
    } as unknown as TypedSupabaseClient; // Safe: unit-test stub implements Auth admin APIs used here.

    const smallMap = await lookupAuthUserEmailsByIdsRepo(["a-1", "a-2", "a-1"], svc);
    expect(smallMap.get("a-1")).toBe("a-1@example.com");
    expect(getUserByIdMock).toHaveBeenCalledTimes(2);
    expect(listUsersMock).not.toHaveBeenCalled();

    vi.clearAllMocks();
    const batchMap = await lookupAuthUserEmailsByIdsRepo(
      ["u-1", "u-2", "u-3", "u-4", "u-5", "u-6", "u-7"],
      svc
    );
    expect(listUsersMock).toHaveBeenCalledTimes(1);
    // Only missing UID u-7 falls back to targeted lookup.
    expect(getUserByIdMock).toHaveBeenCalledTimes(1);
    expect(getUserByIdMock).toHaveBeenCalledWith("u-7");
    expect(batchMap.get("u-3")).toBe("u-3@batch.test");
    expect(batchMap.get("u-7")).toBe("u-7@example.com");
  });

  it("routes getPublicManualUpiInstructions() through getCachedPublicRuntimeConfigRows without opening an SSR cookie client", async () => {
    const publicDb = {
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            order: async () => ({
              data: [
                {
                  key: "upi.merchantVpa",
                  value: "merchant@upi",
                  is_public: true,
                  updated_at: "2026-12-01T00:00:00Z",
                  updated_by: null,
                },
                {
                  key: "upi.payeeName",
                  value: "Home Kitchen Co",
                  is_public: true,
                  updated_at: "2026-12-01T00:00:00Z",
                  updated_by: null,
                },
              ],
              error: null,
            }),
          }),
        }),
      })),
    } as unknown as TypedSupabaseClient; // Safe: unit-test stub implements public runtime_configs read chain.

    createPublicSupabaseClientMock.mockReturnValue(publicDb);

    await requestCacheContext.run(new Map(), async () => {
      const first = await getPublicManualUpiInstructions();
      const second = await getPublicManualUpiInstructions();
      expect(first).toEqual({
        merchantVpa: "merchant@upi",
        merchantPayeeName: "Home Kitchen Co",
      });
      expect(second).toEqual(first);
    });

    expect(createServerSupabaseClientMock).not.toHaveBeenCalled();
    expect(createPublicSupabaseClientMock).toHaveBeenCalledTimes(1);
  });
});
